import { NextResponse } from "next/server";
import { getPrisma } from "@/lib/prisma";
import { AppError, handleApiError } from "@/server/errors";
import { issuePasswordOtp } from "@/server/password-otp";
import { requireAuthenticatedUser } from "@/server/rbac";

export async function POST(request: Request) {
  try {
    const authUser = await requireAuthenticatedUser();
    const prisma = getPrisma();
    const existing = await prisma.user.findUnique({
      where: { id: authUser.id },
      select: { id: true, email: true },
    });

    if (!existing) {
      throw new AppError(401, "Your session has expired. Please sign in again.");
    }

    const result = await issuePasswordOtp({
      email: existing.email,
      purpose: "SET_PASSWORD",
      userId: existing.id,
      request,
    });

    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
