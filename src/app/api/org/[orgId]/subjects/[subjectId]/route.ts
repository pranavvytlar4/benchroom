import { NextResponse } from "next/server";
import { z } from "zod";
import { hasScopedPermission } from "@/lib/rbac";
import {
  canAccessScopedResource,
  scopeProfileFromMemberCtx,
} from "@/lib/scope-filters";
import { semesterNumberSchema } from "@/lib/validators";
import { getPrisma } from "@/lib/prisma";
import { AppError, handleApiError } from "@/server/errors";
import { validateAssignedSubjectFaculty } from "@/server/org-queries";
import {
  requireAuthenticatedUser,
  requireOrgMember,
  resolveNodeHierarchy,
  writeAuditLog,
} from "@/server/rbac";
import { resolveSectionSemesterId } from "@/server/semesters";

const updateSubjectSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  code: z.string().trim().max(32).optional(),
  description: z.string().trim().max(500).optional(),
  semesterNumber: semesterNumberSchema.optional(),
  maxTeamSize: z.coerce.number().int().min(1).max(20).nullable().optional(),
  facultyUserIds: z.array(z.string().min(1)).optional(),
  archived: z.boolean().optional(),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ orgId: string; subjectId: string }> }
) {
  try {
    const { orgId, subjectId } = await context.params;
    const user = await requireAuthenticatedUser();
    const memberCtx = await requireOrgMember(user.id, orgId);
    const scope = scopeProfileFromMemberCtx(memberCtx);

    const prisma = getPrisma();
    const subject = await prisma.subject.findFirst({
      where: { id: subjectId, organizationId: orgId },
      include: {
        section: {
          include: {
            year: {
              include: {
                batch: {
                  include: {
                    department: {
                      include: { regulation: true },
                    },
                  },
                },
              },
            },
          },
        },
        faculty: {
          include: {
            user: {
              select: { id: true, name: true, username: true, email: true },
            },
          },
        },
        contentItems: {
          where: { archivedAt: null },
          orderBy: { createdAt: "desc" },
          include: {
            uploader: { select: { id: true, name: true, username: true } },
          },
        },
        schedules: {
          where: { archivedAt: null },
          orderBy: { createdAt: "desc" },
        },
        projects: {
          where: { archivedAt: null },
          orderBy: { createdAt: "desc" },
        },
      },
    });

    if (!subject) throw new AppError(404, "Subject not found.");
    if (
      !canAccessScopedResource(scope, {
        organizationId: orgId,
        regulationId: subject.section.year.batch.department.regulation.id,
        departmentId: subject.section.year.batch.department.id,
        batchId: subject.section.year.batch.id,
        yearId: subject.section.year.id,
        sectionId: subject.sectionId,
      })
    ) {
      throw new AppError(403, "This subject belongs to another section.");
    }
    return NextResponse.json({ subject });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ orgId: string; subjectId: string }> }
) {
  try {
    const { orgId, subjectId } = await context.params;
    const user = await requireAuthenticatedUser();
    const memberCtx = await requireOrgMember(user.id, orgId);
    const prisma = getPrisma();

    const subject = await prisma.subject.findFirst({
      where: { id: subjectId, organizationId: orgId },
      include: { faculty: { select: { userId: true } } },
    });
    if (!subject) throw new AppError(404, "Subject not found.");

    const hierarchy = await resolveNodeHierarchy(
      orgId,
      "SECTION",
      subject.sectionId
    );
    const isCreatorOrAssigned =
      subject.createdById === user.id ||
      subject.faculty.some((f) => f.userId === user.id);
    const isHodOrAdmin =
      hasScopedPermission(memberCtx.authority, "MANAGE_STRUCTURE", hierarchy) ||
      hasScopedPermission(
        memberCtx.authority,
        "DELETE_OTHERS_CONTENT",
        hierarchy
      );

    if (!isCreatorOrAssigned && !isHodOrAdmin) {
      throw new AppError(
        403,
        "Only assigned faculty, creator, HOD, or Admin can edit this subject."
      );
    }

    const body = updateSubjectSchema.parse(await request.json());
    const validatedFacultyIds =
      body.facultyUserIds !== undefined
        ? await validateAssignedSubjectFaculty(orgId, body.facultyUserIds, [
            hierarchy,
          ])
        : undefined;
    const nextSemesterId =
      body.semesterNumber !== undefined
        ? await resolveSectionSemesterId(prisma, subject.sectionId, body.semesterNumber)
        : undefined;

    const updated = await prisma.$transaction(async (tx) => {
      await tx.subject.update({
        where: { id: subject.id },
        data: {
          ...(body.name ? { name: body.name } : {}),
          ...(body.code !== undefined
            ? { code: body.code ? body.code.toUpperCase() : null }
            : {}),
          ...(body.description !== undefined
            ? { description: body.description || null }
            : {}),
          ...(body.semesterNumber !== undefined
            ? { semesterNumber: body.semesterNumber, semesterId: nextSemesterId }
            : {}),
          ...(body.maxTeamSize !== undefined
            ? { maxTeamSize: body.maxTeamSize }
            : {}),
          ...(body.archived !== undefined
            ? { archivedAt: body.archived ? new Date() : null }
            : {}),
        },
      });

      if (validatedFacultyIds !== undefined) {
        await tx.subjectFaculty.deleteMany({ where: { subjectId: subject.id } });
        if (validatedFacultyIds.length > 0) {
          await tx.subjectFaculty.createMany({
            data: validatedFacultyIds.map((userId) => ({
              subjectId: subject.id,
              userId,
            })),
          });
        }
      }

      return tx.subject.findUniqueOrThrow({
        where: { id: subject.id },
        include: {
          faculty: {
            include: {
              user: { select: { id: true, name: true, username: true } },
            },
          },
        },
      });
    });

    await writeAuditLog({
      organizationId: orgId,
      actorUserId: user.id,
      action:
        body.archived === true
          ? "SUBJECT_ARCHIVED"
          : body.archived === false
            ? "SUBJECT_RESTORED"
            : "SUBJECT_UPDATED",
      targetType: "Subject",
      targetId: subject.id,
      metadata: body,
    });

    return NextResponse.json({ subject: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
