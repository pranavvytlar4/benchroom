import { NextResponse } from "next/server";
import { z } from "zod";
import { getPrisma } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/rate-limit";
import { hashPassword, verifyPassword } from "@/lib/tokens";
import { otpCodeSchema, passwordSchema } from "@/lib/validators";
import { AppError, handleApiError } from "@/server/errors";
import { verifyAndConsumePasswordOtp } from "@/server/password-otp";
import { requireAuthenticatedUser } from "@/server/rbac";

const setOrUpdatePasswordSchema = z.object({
  currentPassword: z.string().optional().default(""),
  otp: otpCodeSchema,
  newPassword: passwordSchema,
  confirmPassword: z.string(),
});

export async function POST(request: Request) {
  try {
    const authUser = await requireAuthenticatedUser();

    const rate = checkRateLimit(
      `profile:password:${authUser.id}`,
      12,
      15 * 60 * 1000
    );
    if (!rate.allowed) {
      throw new AppError(
        429,
        `Too many password update attempts. Please retry in ${rate.retryAfterSeconds}s.`
      );
    }

    const body = setOrUpdatePasswordSchema.parse(await request.json());
    if (body.newPassword !== body.confirmPassword) {
      throw new AppError(400, "New password and confirm password do not match.");
    }

    const prisma = getPrisma();
    const existing = await prisma.user.findUnique({
      where: { id: authUser.id },
      select: { id: true, email: true, passwordHash: true },
    });
    if (!existing) {
      throw new AppError(401, "Your session has expired. Please sign in again.");
    }

    if (existing.passwordHash) {
      if (!body.currentPassword) {
        throw new AppError(
          400,
          "Enter your current password to update your password, or use Forgot current password to reset via email OTP."
        );
      }
      if (!verifyPassword(body.currentPassword, existing.passwordHash)) {
        throw new AppError(400, "Current password is incorrect.");
      }
    }

    await verifyAndConsumePasswordOtp({
      email: existing.email,
      purpose: "SET_PASSWORD",
      code: body.otp,
      userId: existing.id,
    });

    const updated = await prisma.user.update({
      where: { id: existing.id },
      data: {
        passwordHash: hashPassword(body.newPassword),
        passwordUpdatedAt: new Date(),
      },
      select: {
        id: true,
        passwordUpdatedAt: true,
      },
    });

    return NextResponse.json({
      ok: true,
      hasPassword: true,
      passwordUpdatedAt: updated.passwordUpdatedAt,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
