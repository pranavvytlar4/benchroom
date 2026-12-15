import { NextResponse } from "next/server";
import { z } from "zod";
import { getPrisma } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/rate-limit";
import { hashPassword } from "@/lib/tokens";
import {
  normalizeEmailInput,
  otpCodeSchema,
  passwordSchema,
} from "@/lib/validators";
import { AppError, handleApiError } from "@/server/errors";
import {
  getRequestClientIp,
  verifyAndConsumePasswordOtp,
} from "@/server/password-otp";

const forgotPasswordSchema = z.object({
  email: z.string().trim().email("Enter a valid email address.").max(180),
  otp: otpCodeSchema,
  newPassword: passwordSchema,
  confirmPassword: z.string(),
});

export async function POST(request: Request) {
  try {
    const body = forgotPasswordSchema.parse(await request.json());
    const email = normalizeEmailInput(body.email);

    if (body.newPassword !== body.confirmPassword) {
      throw new AppError(400, "New password and confirm password do not match.");
    }

    const rate = checkRateLimit(
      `auth:forgot:${getRequestClientIp(request)}:${email}`,
      12,
      15 * 60 * 1000
    );
    if (!rate.allowed) {
      throw new AppError(
        429,
        `Too many password reset attempts. Please retry in ${rate.retryAfterSeconds}s.`
      );
    }

    const prisma = getPrisma();
    const existing = await prisma.user.findUnique({
      where: { email },
      select: { id: true, email: true },
    });

    if (!existing) {
      throw new AppError(
        400,
        "Verification code is invalid or expired. Please request a new code."
      );
    }

    await verifyAndConsumePasswordOtp({
      email: existing.email,
      purpose: "RESET_PASSWORD",
      code: body.otp,
      userId: existing.id,
    });

    await prisma.user.update({
      where: { id: existing.id },
      data: {
        passwordHash: hashPassword(body.newPassword),
        passwordUpdatedAt: new Date(),
      },
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
