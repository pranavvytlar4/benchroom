import { NextResponse } from "next/server";
import { z } from "zod";
import {
  isPlatformOwnerEmail,
  isPlatformOwnerOnlyRecord,
  PERMISSION_KEYS,
  sortRolesByPosition,
} from "@/lib/rbac";
import { getPrisma } from "@/lib/prisma";
import { AppError, handleApiError } from "@/server/errors";
import {
  requireAuthenticatedUser,
  requireOrgMember,
  requireScopedPermission,
  writeAuditLog,
} from "@/server/rbac";

const roleSchema = z.object({
  name: z.string().trim().min(2).max(50),
  description: z.string().trim().max(200).optional().default(""),
  scopeType: z.enum(["ORG", "REGULATION", "DEPARTMENT", "BATCH", "YEAR", "SECTION"]),
  permissions: z.array(z.enum(PERMISSION_KEYS)).min(1),
});

const reorderRolesSchema = z.object({
  orderedRoleIds: z.array(z.string().min(1)).min(1),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ orgId: string }> }
) {
  try {
    const { orgId } = await context.params;
    const user = await requireAuthenticatedUser();
    await requireOrgMember(user.id, orgId);

    const prisma = getPrisma();
    const roles = await prisma.role.findMany({
      where: { organizationId: orgId },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      include: {
        permissions: { select: { permissionKey: true } },
        _count: { select: { memberships: true } },
      },
    });

    const viewerIsOwner = isPlatformOwnerEmail(user.email);
    const visibleRoles = sortRolesByPosition(
      viewerIsOwner
        ? roles
        : roles.filter((r) => !isPlatformOwnerOnlyRecord({ roleName: r.name }))
    );

    return NextResponse.json({
      roles: visibleRoles.map((r) => ({
        id: r.id,
        name: r.name,
        description: r.description,
        scopeType: r.scopeType,
        sortOrder: r.sortOrder,
        isDefault: r.isDefault,
        memberCount: r._count.memberships,
        permissions: r.permissions.map((p) => p.permissionKey),
      })),
      availablePermissions: PERMISSION_KEYS,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ orgId: string }> }
) {
  try {
    const { orgId } = await context.params;
    const user = await requireAuthenticatedUser();
    await requireScopedPermission(user.id, orgId, "MANAGE_ROLES", {
      organizationId: orgId,
    });

    const body = roleSchema.parse(await request.json());
    if (body.name.trim().toLowerCase() === "owner") {
      throw new AppError(403, "Owner is a reserved role.");
    }
    const prisma = getPrisma();

    const exists = await prisma.role.findUnique({
      where: { organizationId_name: { organizationId: orgId, name: body.name } },
    });
    if (exists) {
      throw new AppError(409, `Role "${body.name}" already exists.`);
    }

    const maxSort = await prisma.role.aggregate({
      where: { organizationId: orgId },
      _max: { sortOrder: true },
    });
    const nextSortOrder = Math.max(11, (maxSort._max.sortOrder ?? 10) + 1);

    const created = await prisma.role.create({
      data: {
        organizationId: orgId,
        name: body.name,
        description: body.description || null,
        scopeType: body.scopeType,
        sortOrder: nextSortOrder,
        isDefault: false,
        permissions: {
          createMany: {
            data: [...new Set(body.permissions)].map((permissionKey) => ({
              permissionKey,
            })),
          },
        },
      },
      include: {
        permissions: { select: { permissionKey: true } },
      },
    });

    await writeAuditLog({
      organizationId: orgId,
      actorUserId: user.id,
      action: "ROLE_CREATED",
      targetType: "Role",
      targetId: created.id,
      metadata: {
        name: created.name,
        scopeType: created.scopeType,
        permissions: body.permissions,
      },
    });

    return NextResponse.json(
      {
        role: {
          ...created,
          permissions: created.permissions.map((p) => p.permissionKey),
        },
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ orgId: string }> }
) {
  try {
    const { orgId } = await context.params;
    const user = await requireAuthenticatedUser();
    await requireScopedPermission(user.id, orgId, "MANAGE_ROLES", {
      organizationId: orgId,
    });

    const body = reorderRolesSchema.parse(await request.json());
    const prisma = getPrisma();
    const existingRoles = sortRolesByPosition(
      await prisma.role.findMany({
        where: { organizationId: orgId },
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
        include: {
          permissions: { select: { permissionKey: true } },
          _count: { select: { memberships: true } },
        },
      })
    );

    const byId = new Map(existingRoles.map((r) => [r.id, r]));
    const ownerRole = existingRoles.find((r) => r.name === "Owner");
    const nonOwnerIds: string[] = [];
    const seen = new Set<string>();

    for (const id of body.orderedRoleIds) {
      const matched = byId.get(id);
      if (!matched) {
        throw new AppError(404, "One or more roles were not found.");
      }
      if (matched.name === "Owner" || seen.has(id)) {
        continue;
      }
      seen.add(id);
      nonOwnerIds.push(id);
    }

    for (const r of existingRoles) {
      if (r.name !== "Owner" && !seen.has(r.id)) {
        seen.add(r.id);
        nonOwnerIds.push(r.id);
      }
    }

    await prisma.$transaction(async (tx) => {
      if (ownerRole) {
        await tx.role.update({
          where: { id: ownerRole.id },
          data: { sortOrder: 0 },
        });
      }
      for (let idx = 0; idx < nonOwnerIds.length; idx += 1) {
        await tx.role.update({
          where: { id: nonOwnerIds[idx] },
          data: { sortOrder: idx + 1 },
        });
      }
    });

    await writeAuditLog({
      organizationId: orgId,
      actorUserId: user.id,
      action: "ROLES_REORDERED",
      targetType: "Organization",
      targetId: orgId,
      metadata: { orderedRoleIds: nonOwnerIds },
    });

    const updatedRoles = sortRolesByPosition(
      await prisma.role.findMany({
        where: { organizationId: orgId },
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
        include: {
          permissions: { select: { permissionKey: true } },
          _count: { select: { memberships: true } },
        },
      })
    );

    const viewerIsOwner = isPlatformOwnerEmail(user.email);
    const visibleRoles = viewerIsOwner
      ? updatedRoles
      : updatedRoles.filter(
          (r) => !isPlatformOwnerOnlyRecord({ roleName: r.name })
        );

    return NextResponse.json({
      roles: visibleRoles.map((r) => ({
        id: r.id,
        name: r.name,
        description: r.description,
        scopeType: r.scopeType,
        sortOrder: r.sortOrder,
        isDefault: r.isDefault,
        memberCount: r._count.memberships,
        permissions: r.permissions.map((p) => p.permissionKey),
      })),
    });
  } catch (err) {
    return handleApiError(err);
  }
}
