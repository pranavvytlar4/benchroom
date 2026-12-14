import { NextResponse } from "next/server";
import { z } from "zod";
import {
  isPlatformOwnerEmail,
  isPlatformOwnerOnlyRecord,
  PERMISSION_KEYS,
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
      orderBy: [{ isDefault: "desc" }, { name: "asc" }],
      include: {
        permissions: { select: { permissionKey: true } },
        _count: { select: { memberships: true } },
      },
    });

    const viewerIsOwner = isPlatformOwnerEmail(user.email);
    const visibleRoles = viewerIsOwner
      ? roles
      : roles.filter((r) => !isPlatformOwnerOnlyRecord({ roleName: r.name }));

    return NextResponse.json({
      roles: visibleRoles.map((r) => ({
        id: r.id,
        name: r.name,
        description: r.description,
        scopeType: r.scopeType,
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

    const created = await prisma.role.create({
      data: {
        organizationId: orgId,
        name: body.name,
        description: body.description || null,
        scopeType: body.scopeType,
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
