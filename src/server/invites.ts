import { getPrisma } from "@/lib/prisma";
import { AppError } from "@/server/errors";

export async function findInviteByToken(token: string) {
  const prisma = getPrisma();
  const link = await prisma.inviteLink.findUnique({
    where: { token },
    include: {
      organization: {
        select: {
          id: true,
          name: true,
          slug: true,
          logoUrl: true,
          bannerUrl: true,
          settings: true,
        },
      },
      role: { select: { id: true, name: true, scopeType: true, sortOrder: true } },
    },
  });
  if (link) {
    return { kind: "link" as const, invite: link };
  }

  const emailInvite = await prisma.emailInvite.findUnique({
    where: { token },
    include: {
      organization: {
        select: {
          id: true,
          name: true,
          slug: true,
          logoUrl: true,
          bannerUrl: true,
          settings: true,
        },
      },
      role: { select: { id: true, name: true, scopeType: true, sortOrder: true } },
    },
  });
  if (emailInvite) {
    return { kind: "email" as const, invite: emailInvite };
  }

  return null;
}

export type FoundInvite = NonNullable<
  Awaited<ReturnType<typeof findInviteByToken>>
>;

export function assertInviteIsUsable(found: FoundInvite, now = new Date()): void {
  if (found.kind === "link") {
    const inv = found.invite;
    if (!inv.active) {
      throw new AppError(403, "This invite link is disabled.");
    }
    if (inv.expiresAt && inv.expiresAt < now) {
      throw new AppError(410, "This invite link has expired.");
    }
    if (inv.maxUses !== null && inv.usedCount >= inv.maxUses) {
      throw new AppError(410, "This invite link has reached its usage limit.");
    }
    return;
  }

  const emailInv = found.invite;
  if (emailInv.status !== "PENDING" && emailInv.status !== "FAILED") {
    throw new AppError(400, "This email invitation is no longer active.");
  }
  if (emailInv.expiresAt < now) {
    throw new AppError(410, "This email invitation has expired.");
  }
}
