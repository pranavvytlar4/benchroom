import { NextResponse } from "next/server";
import { getPrisma } from "@/lib/prisma";
import { isPlatformOwnerEmail, OWNER_EMAIL } from "@/lib/rbac";
import { handleApiError } from "@/server/errors";
import {
  requireAuthenticatedUser,
  requireScopedPermission,
} from "@/server/rbac";

export async function GET(
  _request: Request,
  context: { params: Promise<{ orgId: string }> }
) {
  try {
    const { orgId } = await context.params;
    const user = await requireAuthenticatedUser();
    await requireScopedPermission(user.id, orgId, "MANAGE_ROLES", {
      organizationId: orgId,
    });

    const viewerIsOwner = isPlatformOwnerEmail(user.email);
    const prisma = getPrisma();
    const logs = await prisma.auditLog.findMany({
      where: {
        organizationId: orgId,
        ...(!viewerIsOwner
          ? { actor: { email: { not: OWNER_EMAIL, mode: "insensitive" } } }
          : {}),
      },
      orderBy: { createdAt: "desc" },
      take: 100,
      include: {
        actor: {
          select: { id: true, name: true, username: true, email: true },
        },
      },
    });

    return NextResponse.json({ auditLogs: logs });
  } catch (err) {
    return handleApiError(err);
  }
}
