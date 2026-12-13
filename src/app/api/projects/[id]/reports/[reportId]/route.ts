import { NextResponse } from "next/server";
import { z } from "zod";
import { canReportSubmissionRecord } from "@/lib/rbac";
import { getPrisma } from "@/lib/prisma";
import { AppError, handleApiError } from "@/server/errors";
import { createNotifications } from "@/server/notifications";
import {
  requireAuthenticatedUser,
  requireOrgMember,
  resolveNodeHierarchy,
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
      where: { id: reportId, projectId: id },
      include: {
        project: {
          include: {
            members: { where: { status: "ACCEPTED" }, select: { userId: true } },
          },
        },
      },
    });
    if (!report || !report.project || report.project.archivedAt) {
      throw new AppError(404, "Project report not found.");
    }

    const project = report.project;
    const memberCtx = await requireOrgMember(user.id, project.organizationId);
    const hierarchy = await resolveNodeHierarchy(
      project.organizationId,
      "SECTION",
      project.sectionId
    );

    if (
      !canReportSubmissionRecord({
        roleName: memberCtx.roleName,
        authority: memberCtx.authority,
        target: hierarchy,
        isAssignedMentor: project.mentorId === user.id,
      })
    ) {
      throw new AppError(
        403,
        "Only faculty, mentors, coordinators, HOD, or Admin can update report status."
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

    if (body.status === "RESOLVED") {
      const openCount = await prisma.submissionReport.count({
        where: { projectId: project.id, status: "OPEN" },
      });
      if (openCount === 0 && project.reviewStatus === "CHANGES_REQUESTED") {
        await prisma.project.update({
          where: { id: project.id },
          data: { reviewStatus: "PENDING" },
        });
      }

      const recipientIds = [
        project.createdById,
        ...project.members.map((m) => m.userId),
      ].filter((uid) => uid !== user.id);

      await createNotifications({
        organizationId: project.organizationId,
        userIds: recipientIds,
        type: "SUBMISSION_REPORTED",
        title: `Project report resolved: ${project.title}`,
        body:
          body.resolutionNote ||
          `${user.name || user.username} marked your project report as resolved.`,
        linkUrl: `/projects/${project.id}`,
      });
    }

    await writeAuditLog({
      organizationId: project.organizationId,
      actorUserId: user.id,
      action:
        body.status === "RESOLVED"
          ? "PROJECT_REPORT_RESOLVED"
          : "PROJECT_REPORT_REOPENED",
      targetType: "Project",
      targetId: project.id,
      metadata: { reportId: report.id },
    });

    return NextResponse.json({ report: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
