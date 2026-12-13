import { NextResponse } from "next/server";
import { z } from "zod";
import { canReportSubmissionRecord, isFacultyOrStaffRole } from "@/lib/rbac";
import {
  canMemberAccessProjectRecord,
  scopeProfileFromMemberCtx,
} from "@/lib/scope-filters";
import { getPrisma } from "@/lib/prisma";
import { AppError, handleApiError } from "@/server/errors";
import { createNotifications } from "@/server/notifications";
import {
  requireAuthenticatedUser,
  requireOrgMember,
  resolveNodeHierarchy,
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

    const project = await prisma.project.findFirst({
      where: { id, archivedAt: null },
      include: {
        section: {
          include: {
            year: {
              include: {
                batch: {
                  include: {
                    department: { include: { regulation: true } },
                  },
                },
              },
            },
          },
        },
        members: { select: { userId: true } },
      },
    });
    if (!project) throw new AppError(404, "Project not found.");

    const memberCtx = await requireOrgMember(user.id, project.organizationId);
    const scope = scopeProfileFromMemberCtx(memberCtx);
    const isTeamMember =
      project.createdById === user.id ||
      project.members.some((m) => m.userId === user.id);
    const isStaff =
      project.mentorId === user.id ||
      isFacultyOrStaffRole(memberCtx.roleName, memberCtx.authority.permissions);

    if (
      !canMemberAccessProjectRecord({
        scope,
        target: {
          organizationId: project.organizationId,
          regulationId: project.section.year.batch.department.regulation.id,
          departmentId: project.section.year.batch.department.id,
          batchId: project.section.year.batch.id,
          yearId: project.section.year.id,
          sectionId: project.sectionId,
        },
        isTeamMember,
        isFacultyOrMentor: isStaff,
      })
    ) {
      throw new AppError(403, "This project belongs to another section.");
    }

    if (project.visibility === "TEAM_ONLY" && !isTeamMember && !isStaff) {
      throw new AppError(403, "This project is visible only to its team members.");
    }

    const reports = await prisma.submissionReport.findMany({
      where: { projectId: project.id },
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

    const project = await prisma.project.findFirst({
      where: { id, archivedAt: null },
      include: {
        members: { where: { status: "ACCEPTED" }, select: { userId: true } },
      },
    });
    if (!project) throw new AppError(404, "Project not found.");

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
        "Only faculty, mentors, coordinators, HOD, or Admin can report a project."
      );
    }

    const report = await prisma.$transaction(async (tx) => {
      const created = await tx.submissionReport.create({
        data: {
          organizationId: project.organizationId,
          targetType: "PROJECT",
          projectId: project.id,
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

      await tx.project.update({
        where: { id: project.id },
        data: { reviewStatus: "CHANGES_REQUESTED" },
      });

      return created;
    });

    const recipientIds = [
      project.createdById,
      ...project.members.map((m) => m.userId),
    ].filter((uid) => uid !== user.id);

    await createNotifications({
      organizationId: project.organizationId,
      userIds: recipientIds,
      type: "SUBMISSION_REPORTED",
      title: `Faculty reported project: ${project.title}`,
      body: `${user.name || user.username} reported "${body.reason}": ${body.details.slice(0, 120)}`,
      linkUrl: `/projects/${project.id}`,
    });

    await writeAuditLog({
      organizationId: project.organizationId,
      actorUserId: user.id,
      action: "PROJECT_REPORTED",
      targetType: "Project",
      targetId: project.id,
      metadata: { reportId: report.id, reason: body.reason },
    });

    return NextResponse.json({ report }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
