import { NextResponse } from "next/server";
import { hasScopedPermission } from "@/lib/rbac";
import {
  canAccessScopedResource,
  scopeProfileFromMemberCtx,
} from "@/lib/scope-filters";
import { getPrisma } from "@/lib/prisma";
import { AppError, handleApiError } from "@/server/errors";
import {
  requireAuthenticatedUser,
  requireOrgMember,
  writeAuditLog,
} from "@/server/rbac";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const user = await requireAuthenticatedUser();
    const prisma = getPrisma();

    const schedule = await prisma.schedule.findFirst({
      where: { id, archivedAt: null },
      include: {
        createdBy: { select: { id: true, name: true, username: true } },
        subject: { select: { id: true, name: true, code: true } },
        section: {
          select: {
            id: true,
            name: true,
            year: {
              select: {
                label: true,
                batch: {
                  select: {
                    name: true,
                    department: { select: { code: true, name: true } },
                  },
                },
              },
            },
          },
        },
        projects: {
          where: { archivedAt: null },
          select: { id: true, title: true, status: true },
        },
      },
    });
    if (!schedule) throw new AppError(404, "Schedule not found.");

    const memberCtx = await requireOrgMember(user.id, schedule.organizationId);
    const scope = scopeProfileFromMemberCtx(memberCtx);
    if (
      !canAccessScopedResource(scope, {
        organizationId: schedule.organizationId,
        regulationId: schedule.regulationId,
        departmentId: schedule.departmentId,
        batchId: schedule.batchId,
        yearId: schedule.yearId,
        sectionId: schedule.sectionId,
      })
    ) {
      throw new AppError(403, "This schedule belongs to another section.");
    }
    return NextResponse.json({ schedule });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const user = await requireAuthenticatedUser();
    const prisma = getPrisma();

    const schedule = await prisma.schedule.findFirst({
      where: { id, archivedAt: null },
    });
    if (!schedule) throw new AppError(404, "Schedule not found.");

    const memberCtx = await requireOrgMember(user.id, schedule.organizationId);
    const canDelete =
      schedule.createdById === user.id ||
      hasScopedPermission(memberCtx.authority, "DELETE_OTHERS_CONTENT", {
        organizationId: schedule.organizationId,
        regulationId: schedule.regulationId,
        departmentId: schedule.departmentId,
        batchId: schedule.batchId,
        yearId: schedule.yearId,
        sectionId: schedule.sectionId,
      });

    if (!canDelete) {
      throw new AppError(403, "You do not have permission to delete this schedule.");
    }

    await prisma.schedule.update({
      where: { id: schedule.id },
      data: { archivedAt: new Date() },
    });

    await writeAuditLog({
      organizationId: schedule.organizationId,
      actorUserId: user.id,
      action: "SCHEDULE_ARCHIVED",
      targetType: "Schedule",
      targetId: schedule.id,
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
