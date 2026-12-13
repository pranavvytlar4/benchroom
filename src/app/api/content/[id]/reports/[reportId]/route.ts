import { NextResponse } from "next/server";
import { z } from "zod";
import { canReportSubmissionRecord } from "@/lib/rbac";
import { getPrisma } from "@/lib/prisma";
import { AppError, handleApiError } from "@/server/errors";
import { createNotifications } from "@/server/notifications";
import {
  requireAuthenticatedUser,
  requireOrgMember,
  writeAuditLog,
} from "@/server/rbac";

const updateReportSchema = z.object({
  status: z.enum(["OPEN", "RESOLVED"]),
  resolutionNote: z.string().trim().max(1000).optional().default(""),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string; reportId: string }> }
) {
  try {
    const { id, reportId } = await context.params;
    const user = await requireAuthenticatedUser();
    const body = updateReportSchema.parse(await request.json());
    const prisma = getPrisma();

    const report = await prisma.submissionReport.findFirst({
      where: { id: reportId, contentItemId: id },
      include: {
        contentItem: true,
      },
    });
    if (!report || !report.contentItem || report.contentItem.archivedAt) {
      throw new AppError(404, "PPT report not found.");
    }

    const item = report.contentItem;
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
        "Only faculty, coordinators, HOD, or Admin within scope can update report status."
      );
    }

    const updated = await prisma.submissionReport.update({
      where: { id: report.id },
      data: {
        status: body.status,
        resolutionNote: body.resolutionNote || null,
        resolvedById: body.status === "RESOLVED" ? user.id : null,
        resolvedAt: body.status === "RESOLVED" ? new Date() : null,
      },
      include: {
        reporter: { select: { id: true, name: true, username: true } },
        resolvedBy: { select: { id: true, name: true, username: true } },
      },
    });

    if (item.uploaderId !== user.id && body.status === "RESOLVED") {
      await createNotifications({
        organizationId: item.organizationId,
        userIds: [item.uploaderId],
        type: "SUBMISSION_REPORTED",
        title: `PPT report resolved: ${item.title}`,
        body:
          body.resolutionNote ||
          `${user.name || user.username} marked your PPT report as resolved.`,
        linkUrl: `/ppt/${item.id}`,
      });
    }

    await writeAuditLog({
      organizationId: item.organizationId,
      actorUserId: user.id,
      action:
        body.status === "RESOLVED"
          ? "PPT_REPORT_RESOLVED"
          : "PPT_REPORT_REOPENED",
      targetType: "PPT",
      targetId: item.id,
      metadata: { reportId: report.id },
    });

    return NextResponse.json({ report: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
