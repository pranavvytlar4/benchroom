import { NextResponse } from "next/server";
import { z } from "zod";
import { getPrisma } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/rate-limit";
import { isPlatformOwnerEmail } from "@/lib/rbac";
import { hashPassword } from "@/lib/tokens";
import {
  isEmailAllowedForOrg,
  normalizeAllowedEmailDomains,
  normalizeDisplayName,
  normalizeEmailInput,
  otpCodeSchema,
  passwordSchema,
} from "@/lib/validators";
import { AppError, handleApiError } from "@/server/errors";
import { verifyAndConsumePasswordOtp } from "@/server/password-otp";

const registerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters.")
    .max(80),
  email: z.string().trim().email("Enter a valid email address.").max(180),
  otp: otpCodeSchema,
  password: passwordSchema,
  confirmPassword: z.string(),
});

export async function POST(request: Request) {
  try {
    const rawBody = await request.json();
    const body = registerSchema.parse(rawBody);
    const email = normalizeEmailInput(body.email);

    if (body.password !== body.confirmPassword) {
      throw new AppError(400, "Password and confirm password do not match.");
    }

    const rate = checkRateLimit(
      `auth:register:${email}`,
      10,
      15 * 60 * 1000
    );
    if (!rate.allowed) {
      throw new AppError(
        429,
        `Too many signup attempts. Please retry in ${rate.retryAfterSeconds}s.`
      );
    }

    if (isPlatformOwnerEmail(email)) {
      throw new AppError(
        403,
        "Platform owner must sign in with Google first and set a backup password in Profile Settings."
      );
    }

    const prisma = getPrisma();
    const existing = await prisma.user.findUnique({
      where: { email },
      select: { id: true, passwordHash: true, googleId: true },
    });

    if (existing) {
      if (existing.passwordHash) {
        throw new AppError(
          409,
          "An account with this email already exists. Sign in with your email and password."
        );
      }
      throw new AppError(
        409,
        "This email is already linked to a Google sign-in without a password yet. Use Forgot Password or Google login to set your password."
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
        `Your email already has a pending invitation from ${pendingInvite.organization.name}. Open the invite link from your faculty (or sign in with Google once) to set your password and join.`
      );
    }

    await verifyAndConsumePasswordOtp({
      email,
      purpose: "REGISTER",
      code: body.otp,
    });

    const displayName =
      normalizeDisplayName(body.name) || body.name.trim() || email.split("@")[0];

    const created = await prisma.user.create({
      data: {
        email,
        name: displayName,
        passwordHash: hashPassword(body.password),
        passwordUpdatedAt: new Date(),
        onboardingCompleted: false,
      },
      select: {
        id: true,
        email: true,
        name: true,
      },
    });

    return NextResponse.json(
      {
        ok: true,
        user: created,
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
