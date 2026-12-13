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
} from "@/server/rbac";

const reviewSchema = z.object({
  body: z.string().trim().min(2).max(1500),
  reviewAction: z.enum(["COMMENT", "APPROVE", "REQUEST_CHANGES"]).default("COMMENT"),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const user = await requireAuthenticatedUser();
    const body = reviewSchema.parse(await request.json());

    const prisma = getPrisma();
    const project = await prisma.project.findFirst({
      where: { id, archivedAt: null },
      include: {
        members: { where: { status: "ACCEPTED" }, select: { userId: true } },
      },
    });
    if (!project) throw new AppError(404, "Project not found.");

    const memberCtx = await requireOrgMember(user.id, project.organizationId);
    const scope = scopeProfileFromMemberCtx(memberCtx);
    const hierarchy = await resolveNodeHierarchy(
      project.organizationId,
      "SECTION",
      project.sectionId
    );
    const isTeamMember = project.members.some((m) => m.userId === user.id);
    const isFacultyOrMentor =
      project.mentorId === user.id ||
      isFacultyOrStaffRole(
        memberCtx.roleName,
        memberCtx.authority.permissions
      );

    if (
      !canMemberAccessProjectRecord({
        scope,
        target: hierarchy,
        isTeamMember,
        isFacultyOrMentor,
      })
    ) {
      throw new AppError(403, "This project belongs to another section.");
    }

    const canReview = canReportSubmissionRecord({
      roleName: memberCtx.roleName,
      authority: memberCtx.authority,
      target: hierarchy,
      isAssignedMentor: project.mentorId === user.id,
    });

    if (body.reviewAction !== "COMMENT" && !canReview) {
      throw new AppError(
        403,
        "Only faculty mentors, faculty, HOD, or Admin can mark review status."
      );
    }

    const comment = await prisma.$transaction(async (tx) => {
      const created = await tx.projectComment.create({
        data: {
          projectId: project.id,
          authorId: user.id,
          body: body.body,
          reviewAction: body.reviewAction,
        },
        include: {
          author: { select: { id: true, name: true, username: true } },
        },
      });

      if (body.reviewAction === "APPROVE") {
        await tx.project.update({
          where: { id: project.id },
          data: { reviewStatus: "APPROVED" },
        });
      } else if (body.reviewAction === "REQUEST_CHANGES") {
        await tx.project.update({
          where: { id: project.id },
          data: { reviewStatus: "CHANGES_REQUESTED" },
        });
      }

      return created;
    });

    await createNotifications({
      organizationId: project.organizationId,
      userIds: project.members
        .map((m) => m.userId)
        .filter((uid) => uid !== user.id),
      type: "PROJECT_REVIEW",
      title: `Review update on ${project.title}`,
      body: `${user.name || user.username}: ${body.body.slice(0, 120)}`,
      linkUrl: `/projects/${project.id}`,
    });

    return NextResponse.json({ comment }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
