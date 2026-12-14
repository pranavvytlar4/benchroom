import { NextResponse } from "next/server";
import { z } from "zod";
import { getPrisma } from "@/lib/prisma";
import {
  isDepartmentWideRole,
  isOrgGovernanceRole,
  isPlatformOwnerEmail,
  isSectionRestrictedStudentRole,
  OWNER_EMAIL,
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
        role: { include: { permissions: { select: { permissionKey: true } } } },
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
        memberDepartments: { select: { departmentId: true } },
      },
    });
    if (!target) throw new AppError(404, "Member not found.");

    if (target.role.name === "Owner" || isPlatformOwnerEmail(target.user.email)) {
      throw new AppError(
        403,
        `The Owner account (${OWNER_EMAIL}) is permanently locked with ORG scope and cannot be modified, demoted, or suspended.`
      );
    }

    const hierarchy = await resolveNodeHierarchy(
      orgId,
      target.scopeType,
      target.scopeId
    );
    const actorCtx = await requireScopedPermission(
      user.id,
      orgId,
      "MANAGE_MEMBERS",
      hierarchy
    );

    const body = updateMemberSchema.parse(await request.json());

    let nextRoleName = target.role.name;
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
        actorCtx.authority.scopeType !== "ORG" &&
        body.roleId !== target.roleId
      ) {
        throw new AppError(
          403,
          "Only organization-scoped admins can assign organization-level roles."
        );
      }
      nextRoleName = roleExists.name;
      nextRolePermissions = roleExists.permissions.map((p) => p.permissionKey);
    }

    const nextIsStudent = isSectionRestrictedStudentRole(nextRoleName);
    const nextIsOrgGov = isOrgGovernanceRole(nextRoleName, nextRolePermissions);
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
          `${nextRoleName} must be assigned to Department(s) or Section(s), not Whole Organization.`
        );
      }
      await requireScopedPermission(user.id, orgId, "MANAGE_MEMBERS", {
        organizationId: orgId,
      });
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
      for (const deptId of requestedDeptIds) {
        const deptHierarchy = await resolveNodeHierarchy(
          orgId,
          "DEPARTMENT",
          deptId
        );
        if (!deptHierarchy.departmentId) {
          throw new AppError(404, "Selected department not found.");
        }
        await requireScopedPermission(
          user.id,
          orgId,
          "MANAGE_MEMBERS",
          deptHierarchy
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
      isDepartmentWideRole(nextRoleName) &&
      body.scopeType === undefined &&
      body.extraDepartmentIds === undefined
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

    const effectiveDeptIds =
      autoPromoteDeptIds ??
      (!nextIsStudent &&
      (body.scopeType === "DEPARTMENT" || body.extraDepartmentIds !== undefined)
        ? Array.from(
            new Set(
              [
                body.scopeId?.trim() ||
                  (body.scopeType === "DEPARTMENT"
                    ? undefined
                    : target.scopeId ?? undefined),
                ...(body.extraDepartmentIds ?? []),
              ].filter((v): v is string => Boolean(v && v.trim()))
            )
          )
        : undefined);

    const nextScopeType = nextIsStudent
      ? "SECTION"
      : effectiveDeptIds
        ? "DEPARTMENT"
        : body.scopeType;
    const nextScopeId = nextIsStudent
      ? (nextSectionId ?? body.extraSectionIds?.[0] ?? null)
      : effectiveDeptIds
        ? (effectiveDeptIds[0] ?? null)
        : body.scopeType === "ORG"
          ? orgId
          : body.scopeId;
    const clearSectionsForBroadScope =
      !nextIsStudent && nextScopeType && nextScopeType !== "SECTION";
    const clearDepartmentsForOtherScope =
      nextIsStudent ||
      (nextScopeType !== undefined && nextScopeType !== "DEPARTMENT");

    const updated = await prisma.$transaction(async (tx) => {
      const row = await tx.membership.update({
        where: { id: target.id },
        data: {
          ...(body.roleId ? { roleId: body.roleId } : {}),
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
      } else if (effectiveDeptIds !== undefined) {
        await tx.memberDepartment.deleteMany({
          where: { membershipId: target.id },
        });
        if (effectiveDeptIds.length > 0) {
          await tx.memberDepartment.createMany({
            data: effectiveDeptIds.map((departmentId) => ({
              membershipId: target.id,
              departmentId,
            })),
            skipDuplicates: true,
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

    return NextResponse.json({
      member: updated,
      departmentIds:
        effectiveDeptIds ??
        target.memberDepartments.map((md) => md.departmentId),
    });
  } catch (err) {
    return handleApiError(err);
  }
}
