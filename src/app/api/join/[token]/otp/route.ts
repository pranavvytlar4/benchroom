import { NextResponse } from "next/server";
import { z } from "zod";
import { getSafeSession } from "@/auth";
import { getPrisma } from "@/lib/prisma";
import { isPlatformOwnerEmail } from "@/lib/rbac";
import { isEmailAllowedForOrg, normalizeEmailInput } from "@/lib/validators";
import { parseOrgSettings } from "@/server/active-context";
import { AppError, handleApiError } from "@/server/errors";
import { assertInviteIsUsable, findInviteByToken } from "@/server/invites";
import { issuePasswordOtp } from "@/server/password-otp";

const joinOtpSchema = z.object({
  email: z.string().trim().email("Enter a valid email address.").max(180).optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    const found = await findInviteByToken(token);
    if (!found) {
      throw new AppError(404, "Invite link is invalid.");
    }
    assertInviteIsUsable(found);

    const body = joinOtpSchema.parse(await request.json().catch(() => ({})));
    const session = await getSafeSession();
    const prisma = getPrisma();

    const org = found.invite.organization;
    const settings = parseOrgSettings(org.settings);

    let targetEmail: string;
    let existingUserId: string | null = null;

    if (session?.user?.id) {
      const dbUser = await prisma.user.findUnique({
        where: { id: session.user.id },
        select: { id: true, email: true, passwordHash: true },
      });
      if (!dbUser) {
        throw new AppError(401, "Your session expired. Refresh and sign in again.");
      }
      if (dbUser.passwordHash) {
        throw new AppError(
          400,
          "Your account already has a password configured. Manage it from Profile Settings."
        );
      }
      targetEmail = normalizeEmailInput(dbUser.email);
      existingUserId = dbUser.id;
    } else {
      const rawEmail =
        found.kind === "email" ? found.invite.email : body.email ?? "";
      targetEmail = normalizeEmailInput(rawEmail);
      if (!targetEmail) {
        throw new AppError(400, "Enter your email address first to send OTP.");
      }
      if (
        found.kind === "email" &&
        body.email &&
        normalizeEmailInput(body.email) !== targetEmail
      ) {
        throw new AppError(
          403,
          `This invitation was sent specifically to ${found.invite.email}.`
        );
      }
      if (isPlatformOwnerEmail(targetEmail) || found.invite.role.name === "Owner") {
        throw new AppError(403, "Platform owner accounts must sign in with Google.");
      }

      const existing = await prisma.user.findUnique({
        where: { email: targetEmail },
        select: { id: true, passwordHash: true },
      });
      if (existing) {
        if (!existing.passwordHash) {
          throw new AppError(
            409,
            "An account for this email already exists via Google. Click 'Continue with Google' above, or use Forgot Password on the login page.",
            "SIGN_IN_WITH_GOOGLE_REQUIRED"
          );
        }
        throw new AppError(
          409,
          "An account already exists for this email. Switch to 'Use Existing Password' to join."
        );
      }
    }

    const isOwner = isPlatformOwnerEmail(targetEmail);
    if (!isOwner && !isEmailAllowedForOrg(targetEmail, settings.allowedEmailDomains)) {
      throw new AppError(
        403,
        `Only ${settings.allowedEmailDomains.join(", ")} email accounts can join ${org.name}.`
      );
    }

    const result = await issuePasswordOtp({
      email: targetEmail,
      purpose: "JOIN_INVITE",
      userId: existingUserId,
      request,
    });

    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
