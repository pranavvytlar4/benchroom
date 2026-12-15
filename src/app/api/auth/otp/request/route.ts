import { NextResponse } from "next/server";
import { z } from "zod";
import { getPrisma } from "@/lib/prisma";
import { isPlatformOwnerEmail } from "@/lib/rbac";
import {
  isEmailAllowedForOrg,
  normalizeAllowedEmailDomains,
  normalizeEmailInput,
} from "@/lib/validators";
import { AppError, handleApiError } from "@/server/errors";
import {
  getUnmatchedResetResponse,
  issuePasswordOtp,
} from "@/server/password-otp";

const requestOtpSchema = z.object({
  email: z.string().trim().email("Enter a valid email address.").max(180),
  purpose: z.enum(["REGISTER", "RESET_PASSWORD"]),
});

export async function POST(request: Request) {
  try {
    const body = requestOtpSchema.parse(await request.json());
    const email = normalizeEmailInput(body.email);
    const prisma = getPrisma();

    if (body.purpose === "REGISTER") {
      if (isPlatformOwnerEmail(email)) {
        throw new AppError(
          403,
          "Platform owner must sign in with Google first and set a backup password in Profile Settings."
        );
      }

      const existing = await prisma.user.findUnique({
        where: { email },
        select: { id: true, passwordHash: true },
      });
      if (existing) {
        if (existing.passwordHash) {
          throw new AppError(
            409,
            "An account with this email already exists. Use Sign In or Forgot Password."
          );
        }
        throw new AppError(
          409,
          "This email already exists via Google sign-in. Sign in with Google or use Forgot Password to set a password."
        );
      }

      const pendingCandidates = await prisma.emailInvite.findMany({
        where: {
          email: { equals: email, mode: "insensitive" },
          status: { in: ["PENDING", "FAILED"] },
          expiresAt: { gt: new Date() },
        },
        select: {
          id: true,
          organization: { select: { name: true, settings: true } },
        },
        orderBy: { createdAt: "desc" },
      });
      const pendingInvite = pendingCandidates.find((inv) => {
        const s = (inv.organization.settings ?? {}) as {
          allowedEmailDomains?: string[] | string;
        };
        return isEmailAllowedForOrg(
          email,
          normalizeAllowedEmailDomains(s.allowedEmailDomains)
        );
      });
      if (pendingInvite) {
        throw new AppError(
          409,
          `Your email already has a pending invitation from ${pendingInvite.organization.name}. Open the invite link from your faculty (or sign in with Google) to set your password and join.`
        );
      }

      const result = await issuePasswordOtp({
        email,
        purpose: "REGISTER",
        request,
      });
      return NextResponse.json(result);
    }

    const existing = await prisma.user.findUnique({
      where: { email },
      select: { id: true, email: true },
    });

    if (!existing) {
      return NextResponse.json(getUnmatchedResetResponse(email));
    }

    const result = await issuePasswordOtp({
      email: existing.email,
      purpose: "RESET_PASSWORD",
      userId: existing.id,
      request,
    });

    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
