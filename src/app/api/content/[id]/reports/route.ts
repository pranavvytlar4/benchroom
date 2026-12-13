import { NextResponse } from "next/server";
import { z } from "zod";
import { canReportSubmissionRecord, isFacultyOrStaffRole } from "@/lib/rbac";
import {
  canMemberAccessContentItem,
  scopeProfileFromMemberCtx,
} from "@/lib/scope-filters";
import { getPrisma } from "@/lib/prisma";
import { AppError, handleApiError } from "@/server/errors";
import { createNotifications } from "@/server/notifications";
import {
  requireAuthenticatedUser,
  requireOrgMember,
  writeAuditLog,
} from "@/server/rbac";

const createReportSchema = z.object({
  reason: z.string().trim().min(2).max(120),
  details: z.string().trim().min(3).max(2000),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const user = await requireAuthenticatedUser();
    const prisma = getPrisma();

    const item = await prisma.contentItem.findFirst({
      where: { id, archivedAt: null },
    });
    if (!item) throw new AppError(404, "Content item not found.");

    const memberCtx = await requireOrgMember(user.id, item.organizationId);
    const scope = scopeProfileFromMemberCtx(memberCtx);
    const isFaculty = isFacultyOrStaffRole(
      memberCtx.roleName,
      memberCtx.authority.permissions
    );
    if (
      !canMemberAccessContentItem({
        scope,
        target: {
          organizationId: item.organizationId,
          regulationId: item.regulationId,
          departmentId: item.departmentId,
          batchId: item.batchId,
          yearId: item.yearId,
          sectionId: item.sectionId,
        },
        userId: user.id,
        uploaderId: item.uploaderId,
        isFacultyOrStaff: isFaculty,
      })
    ) {
      throw new AppError(403, "This content belongs to another section.");
    }

    const reports = await prisma.submissionReport.findMany({
      where: { contentItemId: item.id },
      orderBy: { createdAt: "desc" },
      include: {
        reporter: { select: { id: true, name: true, username: true } },
        resolvedBy: { select: { id: true, name: true, username: true } },
      },
    });

    return NextResponse.json({ reports });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const user = await requireAuthenticatedUser();
    const body = createReportSchema.parse(await request.json());
    const prisma = getPrisma();

    const item = await prisma.contentItem.findFirst({
      where: { id, archivedAt: null },
    });
    if (!item) throw new AppError(404, "PPT not found.");
    if (item.type !== "PPT") {
      throw new AppError(400, "Reports can only be submitted on PPT items.");
    }

    const memberCtx = await requireOrgMember(user.id, item.organizationId);
    const targetHierarchy = {
      organizationId: item.organizationId,
      regulationId: item.regulationId,
      departmentId: item.departmentId,
      batchId: item.batchId,
      yearId: item.yearId,
      sectionId: item.sectionId,
    };

    if (
      !canReportSubmissionRecord({
        roleName: memberCtx.roleName,
        authority: memberCtx.authority,
        target: targetHierarchy,
      })
    ) {
      throw new AppError(
        403,
        "Only faculty, coordinators, HOD, or Admin within scope can report a PPT."
      );
    }

    const report = await prisma.submissionReport.create({
      data: {
        organizationId: item.organizationId,
        targetType: "PPT",
        contentItemId: item.id,
        reporterId: user.id,
        reason: body.reason,
        details: body.details,
        status: "OPEN",
      },
      include: {
        reporter: { select: { id: true, name: true, username: true } },
        resolvedBy: { select: { id: true, name: true, username: true } },
      },
    });

    if (item.uploaderId !== user.id) {
      await createNotifications({
        organizationId: item.organizationId,
        userIds: [item.uploaderId],
        type: "SUBMISSION_REPORTED",
        title: `Faculty reported PPT: ${item.title}`,
        body: `${user.name || user.username} reported "${body.reason}": ${body.details.slice(0, 120)}`,
        linkUrl: `/ppt/${item.id}`,
      });
    }

    await writeAuditLog({
      organizationId: item.organizationId,
      actorUserId: user.id,
      action: "PPT_REPORTED",
      targetType: "PPT",
      targetId: item.id,
      metadata: { reportId: report.id, reason: body.reason },
    });

    return NextResponse.json({ report }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
