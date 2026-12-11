import { NextResponse } from "next/server";
import { getSafeSession } from "@/auth";
import { getPrisma } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/rate-limit";
import { verifySharePassword } from "@/lib/tokens";
import { AppError, handleApiError } from "@/server/errors";
import {
  findShareLinkWithSummary,
  serializeSharedItemPayload,
} from "@/server/share";

async function resolveShareAccess(token: string, password?: string) {
  const link = await findShareLinkWithSummary(token);
  if (!link) {
    throw new AppError(404, "Shared link not found.");
  }
  if (link.revoked) {
    throw new AppError(410, "This shared link has been revoked.");
  }
  if (link.expiresAt && link.expiresAt < new Date()) {
    throw new AppError(410, "This shared link has expired.");
  }

  const prisma = getPrisma();

  if (link.audience === "ORG_MEMBERS") {
    const session = await getSafeSession();
    if (!session?.user?.id) {
      throw new AppError(
        401,
        "Sign in with Google to view this organization-only link.",
        "AUTH_REQUIRED"
      );
    }
    const member = await prisma.membership.findUnique({
      where: {
        userId_organizationId: {
          userId: session.user.id,
          organizationId: link.organizationId,
        },
      },
      select: { status: true },
    });
    if (!member || member.status !== "ACTIVE") {
      throw new AppError(
        403,
        "Only active members of this organization can open this link."
      );
    }
  }

  if (link.passwordHash) {
    if (!password) {
      throw new AppError(401, "Password required", "PASSWORD_REQUIRED");
    }
    const rate = checkRateLimit(`share-pw:${token}`, 10, 60_000);
    if (!rate.allowed) {
      throw new AppError(
        429,
        `Too many password attempts. Retry in ${rate.retryAfterSeconds}s.`
      );
    }
    if (!verifySharePassword(password, link.passwordHash)) {
      throw new AppError(403, "Incorrect password.", "INVALID_PASSWORD");
    }
  }

  await prisma.shareLink.update({
    where: { id: link.id },
    data: { viewCount: { increment: 1 } },
  });

  const payload = serializeSharedItemPayload({
    ...link,
    viewCount: link.viewCount + 1,
  });
  if (!payload) {
    throw new AppError(404, "Shared target item is no longer available.");
  }
  return payload;
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    const payload = await resolveShareAccess(token);
    return NextResponse.json(payload);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    const body = (await request.json().catch(() => ({}))) as {
      password?: string;
    };
    const payload = await resolveShareAccess(token, body.password);
    return NextResponse.json(payload);
  } catch (err) {
    return handleApiError(err);
  }
}
