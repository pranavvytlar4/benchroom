import { getPrisma } from "@/lib/prisma";
import {
  isPlatformOwnerEmail,
  isSectionRestrictedStudentRole,
} from "@/lib/rbac";
import { normalizeDisplayName } from "@/lib/validators";
import { syncPlatformOwnerInTransaction } from "@/server/organizations";
import type { Prisma } from "@/generated/prisma/client";

type TxClient = Prisma.TransactionClient;

export interface ProvisionResult {
  provisioned: boolean;
  userExists: boolean;
  organizationId?: string;
  sectionId?: string | null;
}

function sanitizeUsernameBase(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 16);

  if (cleaned.length >= 3) {
    return cleaned;
  }
  return `member_${cleaned || "user"}`.slice(0, 16);
}

async function generateUniqueUsername(
  tx: TxClient,
  userId: string,
  name: string,
  email: string
): Promise<string> {
  const emailPrefix = email.split("@")[0] ?? "member";
  const base = sanitizeUsernameBase(name || emailPrefix);

  for (let attempt = 0; attempt < 25; attempt += 1) {
    const suffix = attempt === 0 ? "" : String(attempt + 1);
    const candidate = `${base.slice(0, 20 - suffix.length)}${suffix}`;
    const conflict = await tx.user.findFirst({
      where: {
        username: candidate,
        NOT: { id: userId },
      },
      select: { id: true },
    });
    if (!conflict) {
      return candidate;
    }
  }

  return `u_${userId.slice(-10).toLowerCase()}`;
}

/**
 * Ensures an authenticated user is provisioned ONLY if:
 * 1. They already belong to an organization (active membership), OR
 * 2. Their email matches an active pending EmailInvite (e.g. added to a Section allowlist).
 *
 * Uninvited users signing in with a personal email are NOT auto-enrolled and never
 * receive an automatic workspace; `{ provisioned: false }` keeps them on `/` where
 * they can switch accounts or click Create Organization.
 */
export async function ensureUserProvisioned(
  userId: string
): Promise<ProvisionResult> {
  const prisma = getPrisma();

  return prisma.$transaction(async (tx) => {
    const user = await tx.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        name: true,
        username: true,
        onboardingCompleted: true,
        memberships: {
          where: { status: "ACTIVE" },
          orderBy: { createdAt: "asc" },
          select: {
            id: true,
            organizationId: true,
            sectionId: true,
          },
        },
      },
    });

    if (!user) {
      return { provisioned: false, userExists: false };
    }

    const cleanedName = normalizeDisplayName(user.name);
    const effectiveName = cleanedName || user.name;
    const needsNameCleanup = Boolean(cleanedName && cleanedName !== user.name);

    const ensuredUsername =
      user.username ||
      (await generateUniqueUsername(tx, user.id, effectiveName, user.email));

    // 0. Platform Owner (vytlapranav@gmail.com) is permanently provisioned as ORG Owner across organizations.
    if (isPlatformOwnerEmail(user.email)) {
      await syncPlatformOwnerInTransaction(tx, user.id);

      const refreshedPrimary = await tx.membership.findFirst({
        where: { userId: user.id, status: "ACTIVE" },
        orderBy: { createdAt: "asc" },
        select: { organizationId: true, sectionId: true },
      });

      if (!user.username || !user.onboardingCompleted || needsNameCleanup) {
        await tx.user.update({
          where: { id: user.id },
          data: {
            ...(needsNameCleanup ? { name: effectiveName } : {}),
            username: ensuredUsername,
            onboardingCompleted: true,
          },
        });
      }

      if (refreshedPrimary) {
        return {
          provisioned: true,
          userExists: true,
          organizationId: refreshedPrimary.organizationId,
          sectionId: refreshedPrimary.sectionId,
        };
      }
    }

    // 1. Existing active membership: make sure profile flags are synced.
    if (user.memberships.length > 0) {
      if (!user.username || !user.onboardingCompleted || needsNameCleanup) {
        await tx.user.update({
          where: { id: user.id },
          data: {
            ...(needsNameCleanup ? { name: effectiveName } : {}),
            username: ensuredUsername,
            onboardingCompleted: true,
          },
        });
      }
      const primary = user.memberships[0];
      return {
        provisioned: true,
        userExists: true,
        organizationId: primary.organizationId,
        sectionId: primary.sectionId,
      };
    }

    // 2. Pending email allowlist / invite matching this user's verified email.
    const now = new Date();
    const pendingInvite = await tx.emailInvite.findFirst({
      where: {
        email: { equals: user.email, mode: "insensitive" },
        status: "PENDING",
        expiresAt: { gt: now },
        ...(isPlatformOwnerEmail(user.email)
          ? {}
          : { role: { name: { not: "Owner" } } }),
      },
      include: {
        role: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    if (pendingInvite) {
      const isStudentRole = isSectionRestrictedStudentRole(
        pendingInvite.role.name
      );
      let validSectionId: string | null = null;
      if (pendingInvite.scopeType === "SECTION" && pendingInvite.scopeId) {
        const sec = await tx.section.findFirst({
          where: {
            id: pendingInvite.scopeId,
            archivedAt: null,
            year: {
              archivedAt: null,
              batch: {
                archivedAt: null,
                department: {
                  archivedAt: null,
                  regulation: {
                    archivedAt: null,
                    organizationId: pendingInvite.organizationId,
                  },
                },
              },
            },
          },
          select: { id: true },
        });
        if (sec) {
          validSectionId = sec.id;
        }
      }

      // If the invite targeted a section that was deleted/archived (or is a student invite without a section), skip auto-join.
      if ((!isStudentRole && pendingInvite.scopeType !== "SECTION") || validSectionId) {
        const effectiveScopeType = isStudentRole
          ? "SECTION"
          : pendingInvite.scopeType;
        const effectiveScopeId = isStudentRole
          ? validSectionId
          : pendingInvite.scopeId;
        const membership = await tx.membership.upsert({
          where: {
            userId_organizationId: {
              userId: user.id,
              organizationId: pendingInvite.organizationId,
            },
          },
          update: {
            roleId: pendingInvite.roleId,
            scopeType: effectiveScopeType,
            scopeId: effectiveScopeId,
            sectionId: validSectionId,
            status: "ACTIVE",
          },
          create: {
            userId: user.id,
            organizationId: pendingInvite.organizationId,
            roleId: pendingInvite.roleId,
            scopeType: effectiveScopeType,
            scopeId: effectiveScopeId,
            sectionId: validSectionId,
            status: "ACTIVE",
          },
        });

        if (validSectionId) {
          await tx.memberSection.upsert({
            where: {
              membershipId_sectionId: {
                membershipId: membership.id,
                sectionId: validSectionId,
              },
            },
            update: {},
            create: {
              membershipId: membership.id,
              sectionId: validSectionId,
            },
          });
        } else {
          await tx.memberSection.deleteMany({
            where: { membershipId: membership.id },
          });
        }

        if (!isStudentRole && effectiveScopeType === "DEPARTMENT") {
          const siblingDeptInvites = await tx.emailInvite.findMany({
            where: {
              organizationId: pendingInvite.organizationId,
              email: { equals: user.email, mode: "insensitive" },
              scopeType: "DEPARTMENT",
              status: "PENDING",
              expiresAt: { gt: now },
            },
            select: { id: true, scopeId: true },
          });
          const candidateDeptIds = Array.from(
            new Set(
              [
                effectiveScopeId,
                ...siblingDeptInvites.map((inv) => inv.scopeId),
              ].filter((v): v is string => Boolean(v))
            )
          );
          if (candidateDeptIds.length > 0) {
            const validDepts = await tx.department.findMany({
              where: {
                id: { in: candidateDeptIds },
                archivedAt: null,
                regulation: {
                  archivedAt: null,
                  organizationId: pendingInvite.organizationId,
                },
              },
              select: { id: true },
            });
            if (validDepts.length > 0) {
              await tx.memberDepartment.createMany({
                data: validDepts.map((d) => ({
                  membershipId: membership.id,
                  departmentId: d.id,
                })),
                skipDuplicates: true,
              });
            }
          }
          if (siblingDeptInvites.length > 0) {
            await tx.emailInvite.updateMany({
              where: { id: { in: siblingDeptInvites.map((inv) => inv.id) } },
              data: { status: "ACCEPTED" },
            });
          }
        }

        await tx.emailInvite.update({
          where: { id: pendingInvite.id },
          data: { status: "ACCEPTED" },
        });

        await tx.user.update({
          where: { id: user.id },
          data: {
            ...(needsNameCleanup ? { name: effectiveName } : {}),
            username: ensuredUsername,
            onboardingCompleted: true,
          },
        });

        await tx.auditLog.create({
          data: {
            organizationId: pendingInvite.organizationId,
            actorUserId: user.id,
            action: "EMAIL_ALLOWLIST_JOINED",
            targetType: validSectionId ? "Section" : "EmailInvite",
            targetId: validSectionId ?? pendingInvite.id,
            metadata: {
              inviteId: pendingInvite.id,
              email: user.email,
              scopeType: pendingInvite.scopeType,
              sectionId: validSectionId,
            },
          },
        });

        return {
          provisioned: true,
          userExists: true,
          organizationId: pendingInvite.organizationId,
          sectionId: validSectionId,
        };
      }
    }

    // 3. Uninvited user (even on an empty database): remain outside workspaces until invited or they create one.
    if (!user.username || needsNameCleanup) {
      await tx.user.update({
        where: { id: user.id },
        data: {
          ...(needsNameCleanup ? { name: effectiveName } : {}),
          username: ensuredUsername,
        },
      });
    }

    return { provisioned: false, userExists: true };
  });
}
