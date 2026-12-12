import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getPrisma } from "@/lib/prisma";
import { isPlatformOwnerEmail, OWNER_EMAIL } from "@/lib/rbac";
import {
  isEmailAllowedForOrg,
  normalizeRollNumber,
  normalizeUsername,
  USERNAME_REGEX,
} from "@/lib/validators";
import { ACTIVE_ORG_COOKIE, parseOrgSettings } from "@/server/active-context";
import { AppError, handleApiError } from "@/server/errors";
import { requireAuthenticatedUser, writeAuditLog } from "@/server/rbac";

async function setActiveOrgCookie(organizationId: string) {
  const cookieStore = await cookies();
  cookieStore.set(ACTIVE_ORG_COOKIE, organizationId, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}

const acceptInviteSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  username: z.string().trim().regex(USERNAME_REGEX).optional(),
  rollNumber: z.string().trim().max(32).optional().default(""),
  employeeId: z.string().trim().max(32).optional().default(""),
});

async function findInviteByToken(token: string) {
  const prisma = getPrisma();
  const link = await prisma.inviteLink.findUnique({
    where: { token },
    include: {
      organization: { select: { id: true, name: true, slug: true, settings: true } },
      role: { select: { id: true, name: true, scopeType: true } },
    },
  });
  if (link) {
    return { kind: "link" as const, invite: link };
  }

  const emailInvite = await prisma.emailInvite.findUnique({
    where: { token },
    include: {
      organization: { select: { id: true, name: true, slug: true, settings: true } },
      role: { select: { id: true, name: true, scopeType: true } },
    },
  });
  if (emailInvite) {
    return { kind: "email" as const, invite: emailInvite };
  }

  return null;
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    const found = await findInviteByToken(token);
    if (!found) {
      throw new AppError(404, "Invite link is invalid or does not exist.");
    }

    const now = new Date();
    if (found.kind === "link") {
      const inv = found.invite;
      const expired = Boolean(inv.expiresAt && inv.expiresAt < now);
      const exhausted = Boolean(
        inv.maxUses !== null && inv.usedCount >= inv.maxUses
      );
      return NextResponse.json({
        kind: "link",
        valid: inv.active && !expired && !exhausted,
        reason: !inv.active
          ? "This invite link has been disabled."
          : expired
            ? "This invite link has expired."
            : exhausted
              ? "This invite link has reached its maximum uses."
              : null,
        organizationName: inv.organization.name,
        roleName: inv.role.name,
        scopeType: inv.scopeType,
        label: inv.label,
      });
    }

    const emailInv = found.invite;
    const expired = emailInv.expiresAt < now;
    const valid = emailInv.status === "PENDING" && !expired;

    return NextResponse.json({
      kind: "email",
      valid,
      reason:
        emailInv.status === "ACCEPTED"
          ? "This email invitation has already been used."
          : emailInv.status === "CANCELLED"
            ? "This email invitation was cancelled."
            : expired
              ? "This email invitation has expired."
              : null,
      invitedEmailHint: emailInv.email,
      organizationName: emailInv.organization.name,
      roleName: emailInv.role.name,
      scopeType: emailInv.scopeType,
    });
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
    const sessionUser = await requireAuthenticatedUser();
    const found = await findInviteByToken(token);

    if (!found) {
      throw new AppError(404, "Invite link is invalid.");
    }

    const now = new Date();
    const org = found.invite.organization;
    const settings = parseOrgSettings(org.settings);

    if (
      !isEmailAllowedForOrg(sessionUser.email, settings.allowedEmailDomains)
    ) {
      throw new AppError(
        403,
        `Only ${settings.allowedEmailDomains.join(", ")} email accounts can join ${org.name}.`
      );
    }

    if (
      found.invite.role.name === "Owner" &&
      !isPlatformOwnerEmail(sessionUser.email)
    ) {
      throw new AppError(
        403,
        `The Owner role is reserved exclusively for ${OWNER_EMAIL}.`
      );
    }

    if (found.kind === "link") {
      const inv = found.invite;
      if (!inv.active) throw new AppError(403, "This invite link is disabled.");
      if (inv.expiresAt && inv.expiresAt < now) {
        throw new AppError(410, "This invite link has expired.");
      }
      if (inv.maxUses !== null && inv.usedCount >= inv.maxUses) {
        throw new AppError(410, "This invite link has reached its usage limit.");
      }
    } else {
      const emailInv = found.invite;
      if (emailInv.status !== "PENDING") {
        throw new AppError(400, "This email invitation is no longer active.");
      }
      if (emailInv.expiresAt < now) {
        throw new AppError(410, "This email invitation has expired.");
      }
      if (
        emailInv.email.toLowerCase() !== sessionUser.email.toLowerCase()
      ) {
        throw new AppError(
          403,
          `This invitation was sent to ${emailInv.email}. Please sign in with that Google account.`
        );
      }
    }

    const prisma = getPrisma();
    const existingMembership = await prisma.membership.findUnique({
      where: {
        userId_organizationId: {
          userId: sessionUser.id,
          organizationId: org.id,
        },
      },
      select: { status: true },
    });

    if (existingMembership?.status === "ACTIVE") {
      await setActiveOrgCookie(org.id);
      return NextResponse.json({
        ok: true,
        alreadyMember: true,
        organizationId: org.id,
        redirectTo: "/dashboard",
      });
    }

    const body = acceptInviteSchema.parse(await request.json());

    const dbUser = await prisma.user.findUniqueOrThrow({
      where: { id: sessionUser.id },
    });

    const resolvedUsername = dbUser.username
      ? dbUser.username
      : body.username
        ? normalizeUsername(body.username)
        : null;

    if (!resolvedUsername) {
      throw new AppError(
        400,
        "Please choose a username (3-20 characters) to complete joining."
      );
    }

    if (!dbUser.username) {
      const conflict = await prisma.user.findUnique({
        where: { username: resolvedUsername },
      });
      if (conflict && conflict.id !== dbUser.id) {
        throw new AppError(409, "That username is already taken.");
      }
    }

    const isStudentRole = found.invite.role.name.toLowerCase().includes("student") ||
      found.invite.role.name === "CR";
    const normalizedRoll =
      isStudentRole && body.rollNumber
        ? normalizeRollNumber(body.rollNumber)
        : null;

    if (isStudentRole && !normalizedRoll) {
      throw new AppError(400, "Roll number is required for student invites.");
    }

    if (normalizedRoll) {
      const rollTaken = await prisma.membership.findFirst({
        where: {
          organizationId: org.id,
          rollNumber: normalizedRoll,
          NOT: { userId: dbUser.id },
        },
      });
      if (rollTaken) {
        throw new AppError(
          409,
          `Roll number ${normalizedRoll} is already registered in ${org.name}.`
        );
      }
    }

    const sectionId =
      found.invite.scopeType === "SECTION" ? found.invite.scopeId : null;

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: dbUser.id },
        data: {
          ...(body.name ? { name: body.name } : {}),
          username: resolvedUsername,
          onboardingCompleted: true,
        },
      });

      const membership = await tx.membership.upsert({
        where: {
          userId_organizationId: {
            userId: dbUser.id,
            organizationId: org.id,
          },
        },
        update: {
          roleId: found.invite.roleId,
          scopeType: found.invite.scopeType,
          scopeId: found.invite.scopeId ?? org.id,
          sectionId,
          ...(normalizedRoll ? { rollNumber: normalizedRoll } : {}),
          ...(body.employeeId ? { employeeId: body.employeeId } : {}),
          status: "ACTIVE",
        },
        create: {
          userId: dbUser.id,
          organizationId: org.id,
          roleId: found.invite.roleId,
          scopeType: found.invite.scopeType,
          scopeId: found.invite.scopeId ?? org.id,
          sectionId,
          rollNumber: normalizedRoll,
          employeeId: body.employeeId || null,
          status: "ACTIVE",
        },
      });

      if (
        sectionId &&
        found.invite.role.name.toLowerCase().includes("faculty")
      ) {
        await tx.memberSection.upsert({
          where: {
            membershipId_sectionId: {
              membershipId: membership.id,
              sectionId,
            },
          },
          update: {},
          create: {
            membershipId: membership.id,
            sectionId,
          },
        });
      }

      if (found.kind === "link") {
        await tx.inviteLink.update({
          where: { id: found.invite.id },
          data: { usedCount: { increment: 1 } },
        });
      } else {
        await tx.emailInvite.update({
          where: { id: found.invite.id },
          data: { status: "ACCEPTED" },
        });
      }
    });

    await writeAuditLog({
      organizationId: org.id,
      actorUserId: dbUser.id,
      action: "INVITE_ACCEPTED",
      targetType: found.kind === "link" ? "InviteLink" : "EmailInvite",
      targetId: found.invite.id,
      metadata: { roleName: found.invite.role.name },
    });

    await setActiveOrgCookie(org.id);

    return NextResponse.json({
      ok: true,
      organizationId: org.id,
      redirectTo: "/dashboard",
    });
  } catch (err) {
    return handleApiError(err);
  }
}
