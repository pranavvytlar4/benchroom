import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getPrisma } from "@/lib/prisma";
import { resolveOrgBrandingDisplayUrl } from "@/lib/org-branding";
import {
  isPlatformOwnerEmail,
  isSectionRestrictedStudentRole,
  OWNER_EMAIL,
} from "@/lib/rbac";
import {
  isEmailAllowedForOrg,
  normalizeDisplayName,
  normalizeRollNumber,
  normalizeUsername,
  USERNAME_REGEX,
} from "@/lib/validators";
import { ACTIVE_ORG_COOKIE, parseOrgSettings } from "@/server/active-context";
import { AppError, handleApiError } from "@/server/errors";
import { syncPlatformOwnerInTransaction } from "@/server/organizations";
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
      role: { select: { id: true, name: true, scopeType: true } },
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
        organizationLogoUrl: resolveOrgBrandingDisplayUrl(
          inv.organization.id,
          inv.organization.logoUrl,
          "logo"
        ),
        organizationBannerUrl: resolveOrgBrandingDisplayUrl(
          inv.organization.id,
          inv.organization.bannerUrl,
          "banner"
        ),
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
      organizationLogoUrl: resolveOrgBrandingDisplayUrl(
        emailInv.organization.id,
        emailInv.organization.logoUrl,
        "logo"
      ),
      organizationBannerUrl: resolveOrgBrandingDisplayUrl(
        emailInv.organization.id,
        emailInv.organization.bannerUrl,
        "banner"
      ),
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

    const prisma = getPrisma();
    const dbUser = await prisma.user.findUnique({
      where: { id: sessionUser.id },
    });
    if (!dbUser) {
      throw new AppError(
        401,
        "Your previous session expired or was reset. Please refresh the page and sign in with Google again.",
        "SESSION_USER_MISSING"
      );
    }

    const now = new Date();
    const org = found.invite.organization;
    const settings = parseOrgSettings(org.settings);
    const isOwnerEmail = isPlatformOwnerEmail(dbUser.email);

    if (
      !isOwnerEmail &&
      !isEmailAllowedForOrg(dbUser.email, settings.allowedEmailDomains)
    ) {
      throw new AppError(
        403,
        `Only ${settings.allowedEmailDomains.join(", ")} email accounts can join ${org.name}.`
      );
    }

    if (found.invite.role.name === "Owner" && !isOwnerEmail) {
      throw new AppError(
        403,
        `The Owner role is reserved exclusively for ${OWNER_EMAIL}.`
      );
    }

    if (
      found.kind === "email" &&
      found.invite.email.toLowerCase() !== dbUser.email.toLowerCase()
    ) {
      throw new AppError(
        403,
        `This invitation was sent to ${found.invite.email}. Please sign in with that Google account.`
      );
    }

    const existingMembership = await prisma.membership.findUnique({
      where: {
        userId_organizationId: {
          userId: dbUser.id,
          organizationId: org.id,
        },
      },
      select: { status: true },
    });

    if (existingMembership?.status === "ACTIVE") {
      if (isOwnerEmail) {
        await prisma.$transaction(async (tx) => {
          await syncPlatformOwnerInTransaction(tx, dbUser.id);
        });
      }
      await setActiveOrgCookie(org.id);
      return NextResponse.json({
        ok: true,
        alreadyMember: true,
        organizationId: org.id,
        redirectTo: "/dashboard",
      });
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
    }

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      throw new AppError(400, "Invalid JSON payload.");
    }
    const body = acceptInviteSchema.parse(rawBody);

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

    const isStudentRole =
      !isOwnerEmail && isSectionRestrictedStudentRole(found.invite.role.name);
    const normalizedRoll =
      isStudentRole && body.rollNumber
        ? normalizeRollNumber(body.rollNumber)
        : null;

    if (isStudentRole && !normalizedRoll) {
      throw new AppError(400, "Roll number is required for student invites.");
    }

    if (
      isStudentRole &&
      (found.invite.scopeType !== "SECTION" || !found.invite.scopeId)
    ) {
      throw new AppError(
        400,
        "Student and CR invitations must target a specific Section."
      );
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

    let sectionId: string | null = null;
    if (
      !isOwnerEmail &&
      found.invite.scopeType === "SECTION" &&
      found.invite.scopeId
    ) {
      const targetSection = await prisma.section.findFirst({
        where: {
          id: found.invite.scopeId,
          archivedAt: null,
          year: {
            archivedAt: null,
            batch: {
              archivedAt: null,
              department: {
                archivedAt: null,
                regulation: {
                  archivedAt: null,
                  organizationId: org.id,
                },
              },
            },
          },
        },
        select: { id: true },
      });
      if (!targetSection) {
        throw new AppError(
          400,
          "The target section for this invitation no longer exists or was archived."
        );
      }
      sectionId = targetSection.id;
    }

    await prisma.$transaction(async (tx) => {
      if (found.kind === "email") {
        const claimed = await tx.emailInvite.updateMany({
          where: { id: found.invite.id, status: "PENDING" },
          data: { status: "ACCEPTED" },
        });
        if (claimed.count === 0) {
          throw new AppError(400, "This email invitation is no longer active.");
        }
      } else if (found.invite.maxUses !== null) {
        const updatedLink = await tx.inviteLink.updateMany({
          where: {
            id: found.invite.id,
            active: true,
            usedCount: { lt: found.invite.maxUses },
          },
          data: { usedCount: { increment: 1 } },
        });
        if (updatedLink.count === 0) {
          throw new AppError(
            410,
            "This invite link has reached its usage limit."
          );
        }
      } else {
        await tx.inviteLink.update({
          where: { id: found.invite.id },
          data: { usedCount: { increment: 1 } },
        });
      }

      await tx.user.update({
        where: { id: dbUser.id },
        data: {
          ...(body.name
            ? { name: normalizeDisplayName(body.name) || body.name }
            : {}),
          username: resolvedUsername,
          onboardingCompleted: true,
        },
      });

      if (isOwnerEmail) {
        await syncPlatformOwnerInTransaction(tx, dbUser.id);
      } else {
        const membership = await tx.membership.upsert({
          where: {
            userId_organizationId: {
              userId: dbUser.id,
              organizationId: org.id,
            },
          },
          update: {
            roleId: found.invite.roleId,
            scopeType: isStudentRole ? "SECTION" : found.invite.scopeType,
            scopeId: isStudentRole ? sectionId : (found.invite.scopeId ?? org.id),
            sectionId,
            ...(normalizedRoll ? { rollNumber: normalizedRoll } : {}),
            ...(body.employeeId ? { employeeId: body.employeeId } : {}),
            status: "ACTIVE",
          },
          create: {
            userId: dbUser.id,
            organizationId: org.id,
            roleId: found.invite.roleId,
            scopeType: isStudentRole ? "SECTION" : found.invite.scopeType,
            scopeId: isStudentRole ? sectionId : (found.invite.scopeId ?? org.id),
            sectionId,
            rollNumber: normalizedRoll,
            employeeId: body.employeeId || null,
            status: "ACTIVE",
          },
        });

        if (
          sectionId &&
          (isStudentRole ||
            found.invite.role.name.toLowerCase().includes("faculty"))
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
        } else if (!sectionId) {
          await tx.memberSection.deleteMany({
            where: { membershipId: membership.id },
          });
        }

        if (
          !isStudentRole &&
          found.invite.scopeType === "DEPARTMENT" &&
          found.invite.scopeId
        ) {
          const siblingDeptInvites =
            found.kind === "email"
              ? await tx.emailInvite.findMany({
                  where: {
                    organizationId: org.id,
                    email: { equals: dbUser.email, mode: "insensitive" },
                    scopeType: "DEPARTMENT",
                    status: "PENDING",
                    expiresAt: { gt: new Date() },
                  },
                  select: { id: true, scopeId: true },
                })
              : [];
          const deptIds = Array.from(
            new Set(
              [
                found.invite.scopeId,
                ...siblingDeptInvites.map((inv) => inv.scopeId),
              ].filter((v): v is string => Boolean(v))
            )
          );
          if (deptIds.length > 0) {
            await tx.memberDepartment.createMany({
              data: deptIds.map((departmentId) => ({
                membershipId: membership.id,
                departmentId,
              })),
              skipDuplicates: true,
            });
          }
          if (siblingDeptInvites.length > 0) {
            await tx.emailInvite.updateMany({
              where: { id: { in: siblingDeptInvites.map((inv) => inv.id) } },
              data: { status: "ACCEPTED" },
            });
          }
        } else if (
          isStudentRole ||
          found.invite.scopeType === "ORG" ||
          found.invite.scopeType === "SECTION"
        ) {
          await tx.memberDepartment.deleteMany({
            where: { membershipId: membership.id },
          });
        }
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
