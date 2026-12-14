import { NextResponse } from "next/server";
import { z } from "zod";
import { OWNER_EMAIL, PERMISSION_KEYS } from "@/lib/rbac";
import { getPrisma } from "@/lib/prisma";
import { AppError, handleApiError } from "@/server/errors";
import {
  requireAuthenticatedUser,
  requireScopedPermission,
  writeAuditLog,
} from "@/server/rbac";

const updateRoleSchema = z.object({
  name: z.string().trim().min(2).max(50).optional(),
  description: z.string().trim().max(200).optional(),
  scopeType: z
    .enum(["ORG", "REGULATION", "YEAR", "DEPARTMENT", "SECTION"])
    .optional(),
  permissions: z.array(z.enum(PERMISSION_KEYS)).optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ orgId: string; roleId: string }> }
) {
  try {
    const { orgId, roleId } = await context.params;
    const user = await requireAuthenticatedUser();
    await requireScopedPermission(user.id, orgId, "MANAGE_ROLES", {
      organizationId: orgId,
    });

    const body = updateRoleSchema.parse(await request.json());
    const prisma = getPrisma();

    const role = await prisma.role.findFirst({
      where: { id: roleId, organizationId: orgId },
    });
    if (!role) {
      throw new AppError(404, "Role not found.");
    }

    if (role.name === "Owner") {
      throw new AppError(
        403,
        `The Owner role is permanently locked for ${OWNER_EMAIL} with full ORG permissions and cannot be modified.`
      );
    }

    if (body.name && body.name.trim().toLowerCase() === "owner") {
      throw new AppError(
        403,
        `The Owner role name is permanently reserved for ${OWNER_EMAIL}.`
      );
    }

    if (
      role.name === "Admin" &&
      body.permissions &&
      !body.permissions.includes("MANAGE_ROLES")
    ) {
      throw new AppError(
        400,
        "Admin must retain MANAGE_ROLES permission."
      );
    }

    const updated = await prisma.$transaction(async (tx) => {
      const row = await tx.role.update({
        where: { id: role.id },
        data: {
          ...(body.name && !role.isDefault ? { name: body.name } : {}),
          ...(body.description !== undefined
            ? { description: body.description || null }
            : {}),
          ...(body.scopeType ? { scopeType: body.scopeType } : {}),
        },
      });

      if (body.permissions) {
        await tx.rolePermission.deleteMany({ where: { roleId: role.id } });
        if (body.permissions.length > 0) {
          await tx.rolePermission.createMany({
            data: [...new Set(body.permissions)].map((permissionKey) => ({
              roleId: role.id,
              permissionKey,
            })),
          });
        }
      }

      return tx.role.findUniqueOrThrow({
        where: { id: row.id },
        include: { permissions: { select: { permissionKey: true } } },
      });
    });

    await writeAuditLog({
      organizationId: orgId,
      actorUserId: user.id,
      action: "ROLE_UPDATED",
      targetType: "Role",
      targetId: role.id,
      metadata: body,
    });

    return NextResponse.json({
      role: {
        ...updated,
        permissions: updated.permissions.map((p) => p.permissionKey),
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ orgId: string; roleId: string }> }
) {
  try {
    const { orgId, roleId } = await context.params;
    const user = await requireAuthenticatedUser();
    await requireScopedPermission(user.id, orgId, "MANAGE_ROLES", {
      organizationId: orgId,
    });

    const prisma = getPrisma();
    const role = await prisma.role.findFirst({
      where: { id: roleId, organizationId: orgId },
      include: { _count: { select: { memberships: true } } },
    });

    if (!role) throw new AppError(404, "Role not found.");
    if (role.isDefault || role.name === "Owner") {
      throw new AppError(400, "Default and Owner roles cannot be deleted.");
    }
    if (role._count.memberships > 0) {
      throw new AppError(
        409,
        "Reassign members from this role before deleting it."
      );
    }

    await prisma.role.delete({ where: { id: role.id } });
    await writeAuditLog({
      organizationId: orgId,
      actorUserId: user.id,
      action: "ROLE_DELETED",
      targetType: "Role",
      targetId: role.id,
      metadata: { name: role.name },
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
