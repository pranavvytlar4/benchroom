import type { EmailOtpPurpose } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/rate-limit";
import { generateNumericOtp, hashOtpCode, verifyOtpCode } from "@/lib/tokens";
import { maskEmailAddress, normalizeEmailInput } from "@/lib/validators";
import {
  getActiveEmailProvider,
  sendPasswordOtpEmail,
  type EmailProvider,
} from "@/server/email";
import { AppError } from "@/server/errors";

export const OTP_EXPIRY_MINUTES = 10;
export const OTP_EXPIRY_MS = OTP_EXPIRY_MINUTES * 60 * 1000;
export const OTP_RESEND_COOLDOWN_SECONDS = 45;
export const OTP_MAX_ATTEMPTS = 5;

export function getRequestClientIp(request?: Request): string {
  if (!request) return "unknown";
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0]?.trim() || "unknown";
  }
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

export async function issuePasswordOtp(params: {
  email: string;
  purpose: EmailOtpPurpose;
  userId?: string | null;
  request?: Request;
}): Promise<{
  ok: true;
  maskedEmail: string;
  expiresInMinutes: number;
  cooldownSeconds: number;
  provider: EmailProvider;
  devPreviewOtp?: string;
}> {
  const email = normalizeEmailInput(params.email);
  const ip = getRequestClientIp(params.request);

  const ipRate = checkRateLimit(`otp:ip:${ip}`, 25, 15 * 60 * 1000);
  if (!ipRate.allowed) {
    throw new AppError(
      429,
      `Too many verification requests. Please wait ${ipRate.retryAfterSeconds}s and try again.`
    );
  }

  const emailRate = checkRateLimit(
    `otp:email:${params.purpose}:${email}`,
    6,
    15 * 60 * 1000
  );
  if (!emailRate.allowed) {
    throw new AppError(
      429,
      `Too many codes sent to ${maskEmailAddress(email)}. Retry in ${emailRate.retryAfterSeconds}s.`
    );
  }

  const prisma = getPrisma();
  const now = new Date();
  const cooldownCutoff = new Date(
    now.getTime() - OTP_RESEND_COOLDOWN_SECONDS * 1000
  );

  const recentOtp = await prisma.passwordOtp.findFirst({
    where: {
      email: { equals: email, mode: "insensitive" },
      purpose: params.purpose,
      consumedAt: null,
      createdAt: { gt: cooldownCutoff },
    },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });

  if (recentOtp) {
    const elapsedSec = Math.floor(
      (now.getTime() - recentOtp.createdAt.getTime()) / 1000
    );
    const waitSec = Math.max(1, OTP_RESEND_COOLDOWN_SECONDS - elapsedSec);
    throw new AppError(
      429,
      `Please wait ${waitSec}s before requesting a new verification code.`
    );
  }

  const code = generateNumericOtp(6);
  const codeHash = hashOtpCode(code);
  const expiresAt = new Date(now.getTime() + OTP_EXPIRY_MS);

  const created = await prisma.$transaction(async (tx) => {
    await tx.passwordOtp.updateMany({
      where: {
        email: { equals: email, mode: "insensitive" },
        purpose: params.purpose,
        consumedAt: null,
      },
      data: { consumedAt: now },
    });

    return tx.passwordOtp.create({
      data: {
        email,
        userId: params.userId ?? null,
        purpose: params.purpose,
        codeHash,
        expiresAt,
      },
      select: { id: true },
    });
  });

  const delivery = await sendPasswordOtpEmail({
    to: email,
    code,
    purpose: params.purpose,
    expiresMinutes: OTP_EXPIRY_MINUTES,
  });

  if (!delivery.ok) {
    await prisma.passwordOtp.updateMany({
      where: { id: created.id, consumedAt: null },
      data: { consumedAt: new Date() },
    });
    throw new AppError(
      502,
      delivery.error
        ? `Could not send verification email: ${delivery.error}`
        : "Could not send verification email. Please check email settings."
    );
  }

  const isDevPreview =
    process.env.NODE_ENV !== "production" &&
    delivery.provider === "dev-preview";

  return {
    ok: true,
    maskedEmail: maskEmailAddress(email),
    expiresInMinutes: OTP_EXPIRY_MINUTES,
    cooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS,
    provider: delivery.provider,
    ...(isDevPreview ? { devPreviewOtp: code } : {}),
  };
}

/**
 * Verifies a 6-digit OTP and marks it single-use consumed outside caller rollback scopes
 * so brute-force failed attempt counters always persist in PostgreSQL.
 */
export async function verifyAndConsumePasswordOtp(params: {
  email: string;
  purpose: EmailOtpPurpose;
  code: string;
  userId?: string | null;
}): Promise<void> {
  const email = normalizeEmailInput(params.email);
  const normalizedCode = params.code.replace(/\s+/g, "");
  if (!/^\d{6}$/.test(normalizedCode)) {
    throw new AppError(
      400,
      "Enter the 6-digit verification code sent to your email."
    );
  }

  const prisma = getPrisma();
  const now = new Date();

  const otpRow = await prisma.passwordOtp.findFirst({
    where: {
      email: { equals: email, mode: "insensitive" },
      purpose: params.purpose,
      ...(params.userId ? { userId: params.userId } : {}),
      consumedAt: null,
      expiresAt: { gt: now },
    },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      codeHash: true,
      attemptCount: true,
    },
  });

  if (!otpRow) {
    throw new AppError(
      400,
      "Verification code is invalid or expired. Please request a new code."
    );
  }

  if (otpRow.attemptCount >= OTP_MAX_ATTEMPTS) {
    await prisma.passwordOtp.updateMany({
      where: { id: otpRow.id, consumedAt: null },
      data: { consumedAt: now },
    });
    throw new AppError(
      429,
      "Too many incorrect verification attempts. Please request a new code."
    );
  }

  if (!verifyOtpCode(normalizedCode, otpRow.codeHash)) {
    const nextAttempts = otpRow.attemptCount + 1;
    await prisma.passwordOtp.updateMany({
      where: { id: otpRow.id, consumedAt: null },
      data: {
        attemptCount: { increment: 1 },
        ...(nextAttempts >= OTP_MAX_ATTEMPTS ? { consumedAt: now } : {}),
      },
    });
    const remaining = Math.max(0, OTP_MAX_ATTEMPTS - nextAttempts);
    throw new AppError(
      400,
      remaining > 0
        ? `Incorrect verification code (${remaining} attempt${remaining === 1 ? "" : "s"} remaining).`
        : "Too many incorrect attempts. Please request a new verification code."
    );
  }

  const claimed = await prisma.passwordOtp.updateMany({
    where: {
      id: otpRow.id,
      consumedAt: null,
      expiresAt: { gt: now },
      attemptCount: { lt: OTP_MAX_ATTEMPTS },
    },
    data: { consumedAt: now },
  });

  if (claimed.count === 0) {
    throw new AppError(
      400,
      "Verification code was already used or expired. Please request a new code."
    );
  }
}

export function getUnmatchedResetResponse(email: string) {
  return {
    ok: true as const,
    maskedEmail: maskEmailAddress(normalizeEmailInput(email)),
    expiresInMinutes: OTP_EXPIRY_MINUTES,
    cooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS,
    provider: getActiveEmailProvider(),
  };
}
