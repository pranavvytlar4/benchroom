import { NextResponse } from "next/server";
import { z } from "zod";
import { hasScopedPermission, type ScopeHierarchy } from "@/lib/rbac";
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

const copySubjectSchema = z.object({
  targetSectionIds: z.array(z.string().min(1)).min(1),
  facultyUserIds: z.array(z.string().min(1)).optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ orgId: string; subjectId: string }> }
) {
  try {
    const { orgId, subjectId } = await context.params;
    const user = await requireAuthenticatedUser();
    const memberCtx = await requireOrgMember(user.id, orgId);
    const { targetSectionIds, facultyUserIds } = copySubjectSchema.parse(
      await request.json()
    );

    const prisma = getPrisma();
    const source = await prisma.subject.findFirst({
      where: { id: subjectId, organizationId: orgId },
      include: { faculty: { select: { userId: true } } },
    });
    if (!source) throw new AppError(404, "Source subject not found.");

    const uniqueTargetIds = [...new Set(targetSectionIds)].filter(
      (secId) => secId !== source.sectionId
    );
    const targetHierarchies: ScopeHierarchy[] = [];
    for (const secId of uniqueTargetIds) {
      const hierarchy = await resolveNodeHierarchy(orgId, "SECTION", secId);
      const canCopy =
        hasScopedPermission(memberCtx.authority, "MANAGE_STRUCTURE", hierarchy) ||
        hasScopedPermission(memberCtx.authority, "UPLOAD_CONTENT", hierarchy);
      if (!canCopy) {
        throw new AppError(
          403,
          "You do not have permission to copy subjects into one of the selected sections."
        );
      }
      targetHierarchies.push(hierarchy);
    }

    const validatedFacultyIds =
      facultyUserIds !== undefined
        ? await validateAssignedSubjectFaculty(
            orgId,
            facultyUserIds,
            targetHierarchies
          )
        : undefined;
    const facultyIdsForCopy =
      validatedFacultyIds ?? source.faculty.map((f) => f.userId);

    const createdCopies: string[] = [];
    for (const secId of uniqueTargetIds) {
      const existing = await prisma.subject.findUnique({
        where: { sectionId_name: { sectionId: secId, name: source.name } },
      });
      if (existing) continue;

      const targetSemesterId = await resolveSectionSemesterId(
        prisma,
        secId,
        source.semesterNumber
      );

      const copy = await prisma.subject.create({
        data: {
          organizationId: orgId,
          sectionId: secId,
          semesterId: targetSemesterId,
          semesterNumber: source.semesterNumber,
          name: source.name,
          code: source.code,
          description: source.description,
          maxTeamSize: source.maxTeamSize,
          createdById: user.id,
          faculty: {
            createMany: {
              data: facultyIdsForCopy.map((userId) => ({ userId })),
              skipDuplicates: true,
            },
          },
        },
      });
      createdCopies.push(copy.id);
    }

    await writeAuditLog({
      organizationId: orgId,
      actorUserId: user.id,
      action: "SUBJECT_COPIED",
      targetType: "Subject",
      targetId: source.id,
      metadata: { targetSectionIds, createdCount: createdCopies.length },
    });

    return NextResponse.json({ createdIds: createdCopies }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
