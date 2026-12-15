import { NextResponse } from "next/server";
import { z } from "zod";
import { getPrisma } from "@/lib/prisma";
import {
  isDepartmentWideRole,
  isOrgGovernanceRole,
  isPlatformOwnerEmail,
  isSectionRestrictedStudentRole,
  OWNER_EMAIL,
  pickPrimaryDepartmentRole,
} from "@/lib/rbac";
import { AppError, handleApiError } from "@/server/errors";
import {
  requireAuthenticatedUser,
  requireScopedPermission,
  resolveNodeHierarchy,
  writeAuditLog,
} from "@/server/rbac";

const updateMemberSchema = z.object({
  roleId: z.string().min(1).optional(),
  scopeType: z
    .enum(["ORG", "REGULATION", "DEPARTMENT", "BATCH", "YEAR", "SECTION"])
    .optional(),
  scopeId: z.string().nullable().optional(),
  sectionId: z.string().nullable().optional(),
  extraDepartmentIds: z.array(z.string().min(1)).optional(),
  extraSectionIds: z.array(z.string().min(1)).optional(),
  departmentRoles: z
    .array(
      z.object({
        departmentId: z.string().min(1),
        roleId: z.string().min(1),
      })
    )
    .optional(),
  status: z.enum(["ACTIVE", "SUSPENDED"]).optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ orgId: string; memberId: string }> }
) {
  try {
    const { orgId, memberId } = await context.params;
    const user = await requireAuthenticatedUser();
    const prisma = getPrisma();

    const target = await prisma.membership.findFirst({
      where: { id: memberId, organizationId: orgId },
      include: {
        role: {
          select: {
            id: true,
            name: true,
            sortOrder: true,
            scopeType: true,
            permissions: { select: { permissionKey: true } },
          },
        },
        user: { select: { email: true } },
        section: {
          select: {
            year: {
              select: {
                batch: { select: { departmentId: true } },
              },
            },
          },
        },
        memberDepartments: {
          select: {
            departmentId: true,
            roleId: true,
            role: {
              select: {
                id: true,
                name: true,
                sortOrder: true,
              },
            },
          },
        },
      },
    });
    if (!target) throw new AppError(404, "Member not found.");

    if (target.role.name === "Owner" || isPlatformOwnerEmail(target.user.email)) {
      throw new AppError(
        403,
        `The Owner account (${OWNER_EMAIL}) is permanently locked with ORG scope and cannot be modified, demoted, or suspended.`
      );
    }

    const body = updateMemberSchema.parse(await request.json());

    const existingDeptRoleMap = new Map<
      string,
      { id: string; name: string; sortOrder: number }
    >();
    if (target.scopeType === "DEPARTMENT") {
      if (target.scopeId) {
        existingDeptRoleMap.set(target.scopeId, {
          id: target.role.id,
          name: target.role.name,
          sortOrder: target.role.sortOrder,
        });
      }
      for (const md of target.memberDepartments) {
        existingDeptRoleMap.set(
          md.departmentId,
          md.role ?? {
            id: target.role.id,
            name: target.role.name,
            sortOrder: target.role.sortOrder,
          }
        );
      }
    }

    const targetIsOrgGov = isOrgGovernanceRole(
      target.role.name,
      target.role.permissions.map((p) => p.permissionKey)
    );
    const isDeptOnlyUpdate =
      !targetIsOrgGov &&
      target.scopeType !== "ORG" &&
      body.roleId === undefined &&
      body.scopeType === undefined &&
      body.scopeId === undefined &&
      body.sectionId === undefined &&
      body.extraSectionIds === undefined &&
      body.status === undefined &&
      (body.departmentRoles !== undefined ||
        body.extraDepartmentIds !== undefined);

    const hierarchy = await resolveNodeHierarchy(
      orgId,
      target.scopeType,
      target.scopeId
    );
    let actorCtx: Awaited<ReturnType<typeof requireScopedPermission>> | null =
      null;
    if (!isDeptOnlyUpdate) {
      actorCtx = await requireScopedPermission(
        user.id,
        orgId,
        "MANAGE_MEMBERS",
        hierarchy
      );
    }

    let nextPrimaryRoleObj: { id: string; name: string; sortOrder: number } = {
      id: target.role.id,
      name: target.role.name,
      sortOrder: target.role.sortOrder,
    };
    let nextRolePermissions = target.role.permissions.map(
      (p) => p.permissionKey
    );
    if (body.roleId) {
      const roleExists = await prisma.role.findFirst({
        where: { id: body.roleId, organizationId: orgId },
        include: { permissions: { select: { permissionKey: true } } },
      });
      if (!roleExists) throw new AppError(404, "Selected role not found.");
      if (
        roleExists.name === "Owner" &&
        !isPlatformOwnerEmail(target.user.email)
      ) {
        throw new AppError(
          403,
          `The Owner role is reserved exclusively for ${OWNER_EMAIL}.`
        );
      }
      if (
        roleExists.scopeType === "ORG" &&
        actorCtx?.authority.scopeType !== "ORG" &&
        body.roleId !== target.roleId
      ) {
        throw new AppError(
          403,
          "Only organization-scoped admins can assign organization-level roles."
        );
      }
      nextPrimaryRoleObj = {
        id: roleExists.id,
        name: roleExists.name,
        sortOrder: roleExists.sortOrder,
      };
      nextRolePermissions = roleExists.permissions.map((p) => p.permissionKey);
    }

    const nextIsStudent = isSectionRestrictedStudentRole(nextPrimaryRoleObj.name);
    const nextIsOrgGov = isOrgGovernanceRole(
      nextPrimaryRoleObj.name,
      nextRolePermissions
    );
    const nextSectionId =
      body.sectionId !== undefined ? body.sectionId : target.sectionId;

    if (nextSectionId) {
      const sectionHierarchy = await resolveNodeHierarchy(
        orgId,
        "SECTION",
        nextSectionId
      );
      if (!sectionHierarchy.sectionId) {
        throw new AppError(404, "Selected section not found in this organization.");
      }
    }

    let requestedDeptRoleMap:
      | Map<string, { id: string; name: string; sortOrder: number }>
      | undefined;

    if (body.departmentRoles !== undefined) {
      if (
        nextIsStudent ||
        nextIsOrgGov ||
        (body.scopeType && body.scopeType !== "DEPARTMENT")
      ) {
        throw new AppError(
          400,
          "Per-department roles can only be assigned when scoped to Departments."
        );
      }
      if (body.departmentRoles.length === 0) {
        throw new AppError(
          400,
          "Select at least one Department when using Department scope."
        );
      }

      const uniqueRoleIds = Array.from(
        new Set(body.departmentRoles.map((entry) => entry.roleId))
      );
      const deptRolesRows = await prisma.role.findMany({
        where: { id: { in: uniqueRoleIds }, organizationId: orgId },
        include: { permissions: { select: { permissionKey: true } } },
      });
      const deptRolesById = new Map(deptRolesRows.map((r) => [r.id, r]));

      requestedDeptRoleMap = new Map();
      for (const entry of body.departmentRoles) {
        const roleRow = deptRolesById.get(entry.roleId);
        if (!roleRow) {
          throw new AppError(404, "Selected department role not found.");
        }
        const perms = roleRow.permissions.map((p) => p.permissionKey);
        if (
          roleRow.name === "Owner" ||
          roleRow.scopeType === "ORG" ||
          isOrgGovernanceRole(roleRow.name, perms)
        ) {
          throw new AppError(
            400,
            `${roleRow.name} is an organization-level role and cannot be assigned per department.`
          );
        }
        if (isSectionRestrictedStudentRole(roleRow.name)) {
          throw new AppError(
            400,
            `${roleRow.name} is section-restricted and cannot be assigned as a department role.`
          );
        }
        requestedDeptRoleMap.set(entry.departmentId, {
          id: roleRow.id,
          name: roleRow.name,
          sortOrder: roleRow.sortOrder,
        });
      }
    }

    if (nextIsStudent) {
      if (body.scopeType && body.scopeType !== "SECTION") {
        throw new AppError(
          400,
          "Student and CR memberships must remain scoped to a specific Section."
        );
      }
      if (body.extraDepartmentIds && body.extraDepartmentIds.length > 0) {
        throw new AppError(
          400,
          "Student and CR memberships cannot be assigned department-wide scopes."
        );
      }
      const nextExtraCount = body.extraSectionIds?.length ?? 0;
      if (!nextSectionId && nextExtraCount === 0) {
        throw new AppError(
          400,
          "Student and CR memberships must be assigned to at least one Section."
        );
      }
    } else if (body.scopeType === "ORG" || body.scopeType === "REGULATION") {
      if (!nextIsOrgGov) {
        throw new AppError(
          400,
          `${nextPrimaryRoleObj.name} must be assigned to Department(s) or Section(s), not Whole Organization.`
        );
      }
      await requireScopedPermission(user.id, orgId, "MANAGE_MEMBERS", {
        organizationId: orgId,
      });
    } else if (requestedDeptRoleMap) {
      const requestedDeptIds = Array.from(requestedDeptRoleMap.keys());
      const changedDeptIds = new Set<string>();
      for (const [deptId, nextDeptRole] of requestedDeptRoleMap.entries()) {
        const prevDeptRole = existingDeptRoleMap.get(deptId);
        if (!prevDeptRole || prevDeptRole.id !== nextDeptRole.id) {
          changedDeptIds.add(deptId);
        }
      }
      for (const existingDeptId of existingDeptRoleMap.keys()) {
        if (!requestedDeptRoleMap.has(existingDeptId)) {
          changedDeptIds.add(existingDeptId);
        }
      }

      for (const deptId of requestedDeptIds) {
        const deptHierarchy = await resolveNodeHierarchy(
          orgId,
          "DEPARTMENT",
          deptId
        );
        if (!deptHierarchy.departmentId) {
          throw new AppError(404, "Selected department not found.");
        }
        if (changedDeptIds.has(deptId)) {
          const ctx = await requireScopedPermission(
            user.id,
            orgId,
            "MANAGE_MEMBERS",
            deptHierarchy
          );
          actorCtx ??= ctx;
        }
      }
      for (const removedDeptId of changedDeptIds) {
        if (requestedDeptRoleMap.has(removedDeptId)) continue;
        const removedHierarchy = await resolveNodeHierarchy(
          orgId,
          "DEPARTMENT",
          removedDeptId
        );
        if (removedHierarchy.departmentId) {
          const ctx = await requireScopedPermission(
            user.id,
            orgId,
            "MANAGE_MEMBERS",
            removedHierarchy
          );
          actorCtx ??= ctx;
        }
      }
      if (!actorCtx) {
        actorCtx = await requireScopedPermission(
          user.id,
          orgId,
          "MANAGE_MEMBERS",
          hierarchy
        );
      }
    } else if (
      body.scopeType === "DEPARTMENT" ||
      body.extraDepartmentIds !== undefined
    ) {
      const requestedDeptIds = Array.from(
        new Set(
          [
            body.scopeType === "DEPARTMENT" ? body.scopeId : undefined,
            ...(body.extraDepartmentIds ?? []),
          ]
            .map((v) => v?.trim() ?? "")
            .filter(Boolean)
        )
      );
      if (requestedDeptIds.length === 0) {
        throw new AppError(
          400,
          "Select at least one Department when using Department scope."
        );
      }
      const changedDeptIds = new Set<string>();
      for (const deptId of requestedDeptIds) {
        if (!existingDeptRoleMap.has(deptId)) changedDeptIds.add(deptId);
      }
      for (const deptId of existingDeptRoleMap.keys()) {
        if (!requestedDeptIds.includes(deptId)) changedDeptIds.add(deptId);
      }

      for (const deptId of requestedDeptIds) {
        const deptHierarchy = await resolveNodeHierarchy(
          orgId,
          "DEPARTMENT",
          deptId
        );
        if (!deptHierarchy.departmentId) {
          throw new AppError(404, "Selected department not found.");
        }
        if (!isDeptOnlyUpdate || changedDeptIds.has(deptId)) {
          const ctx = await requireScopedPermission(
            user.id,
            orgId,
            "MANAGE_MEMBERS",
            deptHierarchy
          );
          actorCtx ??= ctx;
        }
      }
      for (const removedDeptId of changedDeptIds) {
        if (requestedDeptIds.includes(removedDeptId)) continue;
        const removedHierarchy = await resolveNodeHierarchy(
          orgId,
          "DEPARTMENT",
          removedDeptId
        );
        if (removedHierarchy.departmentId) {
          const ctx = await requireScopedPermission(
            user.id,
            orgId,
            "MANAGE_MEMBERS",
            removedHierarchy
          );
          actorCtx ??= ctx;
        }
      }
      if (!actorCtx) {
        actorCtx = await requireScopedPermission(
          user.id,
          orgId,
          "MANAGE_MEMBERS",
          hierarchy
        );
      }
    } else if (body.scopeType && body.scopeId) {
      const requestedHierarchy = await resolveNodeHierarchy(
        orgId,
        body.scopeType,
        body.scopeId
      );
      await requireScopedPermission(
        user.id,
        orgId,
        "MANAGE_MEMBERS",
        requestedHierarchy
      );
    }

    const autoPromoteDeptIds =
      !nextIsStudent &&
      isDepartmentWideRole(nextPrimaryRoleObj.name) &&
      body.scopeType === undefined &&
      body.extraDepartmentIds === undefined &&
      body.departmentRoles === undefined
        ? (() => {
            const candidate =
              (target.scopeType === "DEPARTMENT" ? target.scopeId : null) ??
              target.memberDepartments[0]?.departmentId ??
              target.section?.year.batch.departmentId ??
              null;
            if (!candidate) return undefined;
            if (
              target.scopeType !== "DEPARTMENT" ||
              !target.scopeId ||
              target.sectionId ||
              !target.memberDepartments.some(
                (md) => md.departmentId === candidate
              )
            ) {
              return Array.from(
                new Set([
                  candidate,
                  ...target.memberDepartments.map((md) => md.departmentId),
                ])
              );
            }
            return undefined;
          })()
        : undefined;

    const effectiveDeptIds = requestedDeptRoleMap
      ? Array.from(requestedDeptRoleMap.keys())
      : (autoPromoteDeptIds ??
        (!nextIsStudent &&
        (body.scopeType === "DEPARTMENT" || body.extraDepartmentIds !== undefined)
          ? Array.from(
              new Set(
                [
                  body.scopeType === "DEPARTMENT" ? body.scopeId : undefined,
                  ...(body.extraDepartmentIds ?? []),
                ]
                  .filter((v): v is string => Boolean(v && v.trim()))
              )
            )
          : undefined));

    const nextScopeType = nextIsStudent
      ? "SECTION"
      : effectiveDeptIds
        ? "DEPARTMENT"
        : body.scopeType;
    const preservedPrimaryDeptId =
      effectiveDeptIds &&
      target.scopeId &&
      effectiveDeptIds.includes(target.scopeId)
        ? target.scopeId
        : undefined;
    const nextScopeId = nextIsStudent
      ? (nextSectionId ?? body.extraSectionIds?.[0] ?? null)
      : effectiveDeptIds
        ? (preservedPrimaryDeptId ?? effectiveDeptIds[0] ?? null)
        : body.scopeType === "ORG"
          ? orgId
          : body.scopeId;
    const clearSectionsForBroadScope =
      !nextIsStudent && nextScopeType && nextScopeType !== "SECTION";
    const clearDepartmentsForOtherScope =
      nextIsStudent ||
      nextIsOrgGov ||
      (nextScopeType !== undefined && nextScopeType !== "DEPARTMENT");

    let finalDeptRoleMap: Map<
      string,
      { id: string; name: string; sortOrder: number }
    > | null = null;
    if (!clearDepartmentsForOtherScope) {
      if (requestedDeptRoleMap) {
        finalDeptRoleMap = requestedDeptRoleMap;
      } else if (effectiveDeptIds !== undefined) {
        finalDeptRoleMap = new Map();
        for (const deptId of effectiveDeptIds) {
          const roleForDept =
            body.roleId && body.roleId !== target.roleId
              ? nextPrimaryRoleObj
              : (existingDeptRoleMap.get(deptId) ?? nextPrimaryRoleObj);
          finalDeptRoleMap.set(deptId, roleForDept);
        }
      } else if (
        body.roleId &&
        body.roleId !== target.roleId &&
        target.scopeType === "DEPARTMENT"
      ) {
        const existingIds = Array.from(existingDeptRoleMap.keys());
        if (existingIds.length > 0) {
          finalDeptRoleMap = new Map();
          for (const deptId of existingIds) {
            finalDeptRoleMap.set(deptId, nextPrimaryRoleObj);
          }
        }
      }
    }

    const resolvedPrimaryDeptRole = finalDeptRoleMap
      ? pickPrimaryDepartmentRole(
          Array.from(finalDeptRoleMap.values()),
          nextPrimaryRoleObj
        )
      : null;
    const nextMembershipRoleId = resolvedPrimaryDeptRole
      ? resolvedPrimaryDeptRole.id
      : body.roleId;

    const updated = await prisma.$transaction(async (tx) => {
      const row = await tx.membership.update({
        where: { id: target.id },
        data: {
          ...(nextMembershipRoleId ? { roleId: nextMembershipRoleId } : {}),
          ...(nextScopeType ? { scopeType: nextScopeType } : {}),
          ...(nextScopeId !== undefined ? { scopeId: nextScopeId } : {}),
          ...(clearSectionsForBroadScope
            ? { sectionId: null }
            : body.sectionId !== undefined
              ? { sectionId: body.sectionId }
              : {}),
          ...(body.status ? { status: body.status } : {}),
        },
      });

      if (clearSectionsForBroadScope) {
        await tx.memberSection.deleteMany({
          where: { membershipId: target.id },
        });
      } else if (body.extraSectionIds !== undefined) {
        await tx.memberSection.deleteMany({
          where: { membershipId: target.id },
        });
        if (body.extraSectionIds.length > 0) {
          await tx.memberSection.createMany({
            data: [...new Set(body.extraSectionIds)].map((sectionId) => ({
              membershipId: target.id,
              sectionId,
            })),
            skipDuplicates: true,
          });
        }
      }

      if (clearDepartmentsForOtherScope) {
        await tx.memberDepartment.deleteMany({
          where: { membershipId: target.id },
        });
      } else if (finalDeptRoleMap !== null) {
        const keepDeptIds = Array.from(finalDeptRoleMap.keys());
        await tx.memberDepartment.deleteMany({
          where: {
            membershipId: target.id,
            ...(keepDeptIds.length > 0
              ? { departmentId: { notIn: keepDeptIds } }
              : {}),
          },
        });
        for (const [departmentId, deptRole] of finalDeptRoleMap.entries()) {
          await tx.memberDepartment.upsert({
            where: {
              membershipId_departmentId: {
                membershipId: target.id,
                departmentId,
              },
            },
            update: { roleId: deptRole.id },
            create: {
              membershipId: target.id,
              departmentId,
              roleId: deptRole.id,
            },
          });
        }
      }

      return row;
    });

    await writeAuditLog({
      organizationId: orgId,
      actorUserId: user.id,
      action: "MEMBER_UPDATED",
      targetType: "Membership",
      targetId: target.id,
      metadata: body,
    });

    const responseDeptRoleMap = clearDepartmentsForOtherScope
      ? new Map<string, { id: string; name: string; sortOrder: number }>()
      : (finalDeptRoleMap ?? existingDeptRoleMap);

    return NextResponse.json({
      member: updated,
      departmentIds: Array.from(responseDeptRoleMap.keys()),
      departmentRoles: Array.from(responseDeptRoleMap.entries()).map(
        ([departmentId, deptRole]) => ({
          departmentId,
          roleId: deptRole.id,
          roleName: deptRole.name,
        })
      ),
    });
  } catch (err) {
    return handleApiError(err);
  }
}
