import { getSafeSession } from "@/auth";
import type { Prisma } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/prisma";
import {
  hasScopedPermission,
  isDepartmentWideRole,
  isPlatformOwnerEmail,
  isSectionRestrictedStudentRole,
  mergeDepartmentPermissions,
  PERMISSION_KEYS,
  resolveEffectiveMemberScope,
  type DepartmentRoleGrant,
  type MembershipAuthority,
  type PermissionKey,
  type ScopeHierarchy,
  type ScopeLevel,
} from "@/lib/rbac";
import { AppError } from "@/server/errors";

export interface ResolvedMemberContext {
  userId: string;
  email: string;
  name: string;
  username: string | null;
  membershipId: string;
  organizationId: string;
  roleId: string;
  roleName: string;
  sectionId: string | null;
  sectionDepartmentId: string | null;
  authority: MembershipAuthority;
}

export async function requireAuthenticatedUser() {
  const session = await getSafeSession();
  if (!session?.user?.id || !session.user.email) {
    throw new AppError(401, "Authentication required.");
  }
  return {
    id: session.user.id,
    email: session.user.email,
    name: session.user.name ?? "",
    username: session.user.username ?? null,
    onboardingCompleted: session.user.onboardingCompleted,
  };
}

export async function requireOrgMember(
  userId: string,
  organizationId: string
): Promise<ResolvedMemberContext> {
  const prisma = getPrisma();
  const membership = await prisma.membership.findUnique({
    where: {
      userId_organizationId: {
        userId,
        organizationId,
      },
    },
    include: {
      user: { select: { email: true, name: true, username: true } },
      role: {
        include: {
          permissions: { select: { permissionKey: true } },
        },
      },
      section: {
        select: {
          year: {
            select: {
              batch: {
                select: { departmentId: true },
              },
            },
          },
        },
      },
      memberSections: { select: { sectionId: true } },
      memberDepartments: {
        select: {
          departmentId: true,
          role: {
            select: {
              id: true,
              name: true,
              permissions: { select: { permissionKey: true } },
            },
          },
        },
      },
    },
  });

  if (!membership || membership.status !== "ACTIVE") {
    throw new AppError(403, "You are not an active member of this organization.");
  }

  const ownerLocked = isPlatformOwnerEmail(membership.user.email);
  const rolePermissions = ownerLocked
    ? [...PERMISSION_KEYS]
    : membership.role.permissions.map((p) => p.permissionKey);
  const effectiveRoleName = ownerLocked ? "Owner" : membership.role.name;
  const studentRestricted = isSectionRestrictedStudentRole(effectiveRoleName);
  const extraDepartmentIds =
    ownerLocked || studentRestricted
      ? []
      : membership.memberDepartments.map((md) => md.departmentId);
  const departmentGrants: DepartmentRoleGrant[] =
    ownerLocked || studentRestricted
      ? []
      : membership.memberDepartments.map((md) => {
          const deptRole = md.role ?? membership.role;
          return {
            departmentId: md.departmentId,
            roleId: deptRole.id,
            roleName: deptRole.name,
            permissions: deptRole.permissions.map((p) => p.permissionKey),
          };
        });
  const hasDepartmentWideGrant = departmentGrants.some((g) =>
    isDepartmentWideRole(g.roleName)
  );
  const unionPermissions =
    ownerLocked || studentRestricted
      ? rolePermissions
      : mergeDepartmentPermissions(rolePermissions, departmentGrants);
  const sectionDepartmentId = ownerLocked
    ? null
    : (membership.section?.year.batch.departmentId ?? null);
  const effective = resolveEffectiveMemberScope({
    email: membership.user.email,
    roleName: effectiveRoleName,
    permissions: unionPermissions,
    scopeType: membership.scopeType,
    scopeId: membership.scopeId,
    sectionId: membership.sectionId,
    sectionDepartmentId,
    extraDepartmentIds,
    hasDepartmentWideGrant,
    organizationId,
  });

  return {
    userId,
    email: membership.user.email,
    name: membership.user.name,
    username: membership.user.username,
    membershipId: membership.id,
    organizationId,
    roleId: membership.role.id,
    roleName: effectiveRoleName,
    sectionId: ownerLocked ? null : membership.sectionId,
    sectionDepartmentId,
    authority: {
      organizationId,
      scopeType: effective.scopeType,
      scopeId: effective.scopeId,
      extraDepartmentIds: effective.scopeType === "DEPARTMENT" ? extraDepartmentIds : [],
      extraSectionIds: ownerLocked
        ? []
        : membership.memberSections.map((ms) => ms.sectionId),
      permissions: unionPermissions,
      departmentGrants:
        effective.scopeType === "DEPARTMENT" ? departmentGrants : [],
    },
  };
}

export const CONTENT_SECTION_HIERARCHY_SELECT = {
  select: {
    yearId: true,
    year: {
      select: {
        batchId: true,
        batch: {
          select: {
            departmentId: true,
            department: {
              select: {
                regulationId: true,
              },
            },
          },
        },
      },
    },
  },
} as const;

/**
 * Resolves full hierarchy metadata for a ContentItem, falling back to its linked section's
 * parent year, batch, department, and regulation when denormalized columns are absent.
 */
export function resolveContentTargetHierarchy(item: {
  organizationId: string;
  regulationId: string | null;
  departmentId: string | null;
  batchId: string | null;
  yearId: string | null;
  sectionId: string | null;
  section?: {
    yearId?: string | null;
    year?: {
      batchId?: string | null;
      batch?: {
        departmentId?: string | null;
        department?: {
          id?: string | null;
          regulationId?: string | null;
          regulation?: {
            id?: string | null;
            name?: string | null;
          } | null;
        } | null;
      } | null;
    } | null;
  } | null;
}): ScopeHierarchy {
  const sec = item.section;
  return {
    organizationId: item.organizationId,
    regulationId:
      item.regulationId ??
      sec?.year?.batch?.department?.regulationId ??
      sec?.year?.batch?.department?.regulation?.id ??
      null,
    departmentId:
      item.departmentId ??
      sec?.year?.batch?.departmentId ??
      sec?.year?.batch?.department?.id ??
      null,
    batchId: item.batchId ?? sec?.year?.batchId ?? null,
    yearId: item.yearId ?? sec?.yearId ?? null,
    sectionId: item.sectionId,
  };
}

export async function resolveNodeHierarchy(
  organizationId: string,
  nodeLevel: ScopeLevel,
  nodeId?: string | null
): Promise<ScopeHierarchy> {
  if (nodeLevel === "ORG" || !nodeId) {
    return { organizationId };
  }

  const prisma = getPrisma();

  if (nodeLevel === "REGULATION") {
    const reg = await prisma.regulation.findFirst({
      where: { id: nodeId, organizationId },
      select: { id: true },
    });
    if (!reg) throw new AppError(404, "Regulation not found.");
    return { organizationId, regulationId: reg.id };
  }

  if (nodeLevel === "DEPARTMENT") {
    const dept = await prisma.department.findFirst({
      where: { id: nodeId, regulation: { organizationId } },
      select: { id: true, regulationId: true },
    });
    if (!dept) throw new AppError(404, "Department not found.");
    return {
      organizationId,
      regulationId: dept.regulationId,
      departmentId: dept.id,
    };
  }

  if (nodeLevel === "BATCH") {
    const batch = await prisma.batch.findFirst({
      where: { id: nodeId, department: { regulation: { organizationId } } },
      select: {
        id: true,
        departmentId: true,
        department: { select: { regulationId: true } },
      },
    });
    if (!batch) throw new AppError(404, "Batch not found.");
    return {
      organizationId,
      regulationId: batch.department.regulationId,
      departmentId: batch.departmentId,
      batchId: batch.id,
    };
  }

  if (nodeLevel === "YEAR") {
    const yr = await prisma.year.findFirst({
      where: {
        id: nodeId,
        batch: { department: { regulation: { organizationId } } },
      },
      select: {
        id: true,
        batchId: true,
        batch: {
          select: {
            departmentId: true,
            department: { select: { regulationId: true } },
          },
        },
      },
    });
    if (!yr) throw new AppError(404, "Year not found.");
    return {
      organizationId,
      regulationId: yr.batch.department.regulationId,
      departmentId: yr.batch.departmentId,
      batchId: yr.batchId,
      yearId: yr.id,
    };
  }

  const sec = await prisma.section.findFirst({
    where: {
      id: nodeId,
      year: { batch: { department: { regulation: { organizationId } } } },
    },
    select: {
      id: true,
      yearId: true,
      year: {
        select: {
          batchId: true,
          batch: {
            select: {
              departmentId: true,
              department: { select: { regulationId: true } },
            },
          },
        },
      },
    },
  });
  if (!sec) throw new AppError(404, "Section not found.");
  return {
    organizationId,
    regulationId: sec.year.batch.department.regulationId,
    departmentId: sec.year.batch.departmentId,
    batchId: sec.year.batchId,
    yearId: sec.yearId,
    sectionId: sec.id,
  };
}

export async function requireScopedPermission(
  userId: string,
  organizationId: string,
  permission: PermissionKey,
  target: ScopeHierarchy
): Promise<ResolvedMemberContext> {
  const ctx = await requireOrgMember(userId, organizationId);
  if (!hasScopedPermission(ctx.authority, permission, target)) {
    throw new AppError(
      403,
      `Missing permission "${permission}" for the target scope.`
    );
  }
  return ctx;
}

export async function writeAuditLog(params: {
  organizationId: string;
  actorUserId: string;
  action: string;
  targetType: string;
  targetId: string;
  metadata?: Prisma.InputJsonValue;
}) {
  const prisma = getPrisma();
  await prisma.auditLog.create({
    data: {
      organizationId: params.organizationId,
      actorUserId: params.actorUserId,
      action: params.action,
      targetType: params.targetType,
      targetId: params.targetId,
      metadata: params.metadata ?? {},
    },
  });
}
