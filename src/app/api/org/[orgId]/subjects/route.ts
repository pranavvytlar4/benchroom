import { NextResponse } from "next/server";
import { z } from "zod";
import { hasScopedPermission, type ScopeHierarchy } from "@/lib/rbac";
import {
  buildSectionResourceWhere,
  scopeProfileFromMemberCtx,
} from "@/lib/scope-filters";
import { parseSemesterQueryParam } from "@/lib/semesters";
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

const createSubjectSchema = z.object({
  sectionId: z.string().min(1),
  semesterNumber: semesterNumberSchema.default(1),
  name: z.string().trim().min(2).max(120),
  code: z.string().trim().max(32).optional().default(""),
  description: z.string().trim().max(500).optional().default(""),
  maxTeamSize: z.coerce.number().int().min(1).max(20).nullable().optional(),
  facultyUserIds: z.array(z.string().min(1)).optional().default([]),
  assignments: z
    .array(
      z.object({
        sectionId: z.string().min(1),
        facultyUserIds: z.array(z.string().min(1)).default([]),
      })
    )
    .optional(),
});

const batchCreateSubjectSchema = z.object({
  sectionIds: z.array(z.string().min(1)).min(1).max(30),
  semesterNumber: semesterNumberSchema.default(1),
  subjects: z
    .array(
      z.object({
        name: z.string().trim().min(2).max(120),
        code: z.string().trim().max(32).optional().default(""),
      })
    )
    .min(1)
    .max(40),
  description: z.string().trim().max(500).optional().default(""),
  maxTeamSize: z.coerce.number().int().min(1).max(20).nullable().optional(),
  facultyUserIds: z.array(z.string().min(1)).optional().default([]),
  assignments: z
    .array(
      z.object({
        sectionId: z.string().min(1),
        facultyUserIds: z.array(z.string().min(1)).default([]),
      })
    )
    .optional(),
});

export async function GET(
  request: Request,
  context: { params: Promise<{ orgId: string }> }
) {
  try {
    const { orgId } = await context.params;
    const user = await requireAuthenticatedUser();
    const memberCtx = await requireOrgMember(user.id, orgId);
    const scope = scopeProfileFromMemberCtx(memberCtx);

    const url = new URL(request.url);
    const sectionId = url.searchParams.get("sectionId");
    const semesterNumber = parseSemesterQueryParam(
      url.searchParams.get("semester")
    );
    const includeArchived = url.searchParams.get("includeArchived") === "true";

    const prisma = getPrisma();
    const subjects = await prisma.subject.findMany({
      where: {
        AND: [
          buildSectionResourceWhere(scope),
          {
            ...(sectionId ? { sectionId } : {}),
            ...(semesterNumber ? { semesterNumber } : {}),
            ...(includeArchived ? {} : { archivedAt: null }),
          },
        ],
      },
      orderBy: [{ semesterNumber: "asc" }, { name: "asc" }],
      include: {
        semester: { select: { id: true, semesterNumber: true, label: true } },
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
        _count: {
          select: {
            contentItems: true,
            schedules: true,
            projects: true,
          },
        },
      },
    });

    return NextResponse.json({ subjects });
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
    const rawBody = (await request.json()) as Record<string, unknown>;
    const memberCtx = await requireOrgMember(user.id, orgId);
    const prisma = getPrisma();

    if ("subjects" in rawBody || "sectionIds" in rawBody) {
      const batch = batchCreateSubjectSchema.parse(rawBody);
      const uniqueSectionIds = [...new Set(batch.sectionIds)];
      const dedupedSubjects = Array.from(
        new Map(
          batch.subjects.map((s) => [s.name.trim().toLowerCase(), s])
        ).values()
      );

      const targetHierarchies: ScopeHierarchy[] = [];
      const hierarchyBySectionId = new Map<string, ScopeHierarchy>();
      for (const secId of uniqueSectionIds) {
        const hierarchy = await resolveNodeHierarchy(orgId, "SECTION", secId);
        targetHierarchies.push(hierarchy);
        hierarchyBySectionId.set(secId, hierarchy);
        const canManage =
          hasScopedPermission(memberCtx.authority, "MANAGE_STRUCTURE", hierarchy) ||
          (hasScopedPermission(memberCtx.authority, "UPLOAD_CONTENT", hierarchy) &&
            memberCtx.roleName !== "CR" &&
            memberCtx.roleName !== "Student");
        if (!canManage) {
          throw new AppError(
            403,
            "Only Faculty, HOD, or Admin can add subjects in all selected sections."
          );
        }
      }

      const existing = await prisma.subject.findMany({
        where: { sectionId: { in: uniqueSectionIds } },
        select: { sectionId: true, name: true },
      });
      const existingKeys = new Set(
        existing.map((e) => `${e.sectionId}:${e.name.toLowerCase()}`)
      );

      const pairsToCreate: Array<{
        sectionId: string;
        name: string;
        code: string;
      }> = [];
      for (const secId of uniqueSectionIds) {
        for (const subj of dedupedSubjects) {
          const cleanName = subj.name.trim();
          if (existingKeys.has(`${secId}:${cleanName.toLowerCase()}`)) {
            continue;
          }
          existingKeys.add(`${secId}:${cleanName.toLowerCase()}`);
          pairsToCreate.push({
            sectionId: secId,
            name: cleanName,
            code: subj.code.trim().toUpperCase(),
          });
        }
      }

      if (pairsToCreate.length === 0) {
        throw new AppError(
          409,
          "All entered subjects already exist in the selected section(s)."
        );
      }

      const assignmentMap = new Map(
        (batch.assignments ?? []).map((a) => [a.sectionId, a.facultyUserIds])
      );
      const facultyBySectionId = new Map<string, string[]>();

      if (assignmentMap.size > 0) {
        for (const secId of uniqueSectionIds) {
          const perSectionIds = assignmentMap.get(secId) ?? batch.facultyUserIds;
          const secHierarchy = hierarchyBySectionId.get(secId)!;
          const validated =
            perSectionIds.length > 0
              ? await validateAssignedSubjectFaculty(orgId, perSectionIds, [
                  secHierarchy,
                ])
              : [user.id];
          facultyBySectionId.set(secId, validated);
        }
      } else {
        const defaultFacultyIds =
          batch.facultyUserIds.length > 0
            ? await validateAssignedSubjectFaculty(
                orgId,
                batch.facultyUserIds,
                targetHierarchies
              )
            : [user.id];
        for (const secId of uniqueSectionIds) {
          facultyBySectionId.set(secId, defaultFacultyIds);
        }
      }

      const semesterBySection = new Map<string, string | null>();
      for (const secId of uniqueSectionIds) {
        semesterBySection.set(
          secId,
          await resolveSectionSemesterId(prisma, secId, batch.semesterNumber)
        );
      }

      const created = await prisma.$transaction(async (tx) => {
        const results = [];
        for (const pair of pairsToCreate) {
          const secFacultyIds = facultyBySectionId.get(pair.sectionId) ?? [user.id];
          results.push(
            await tx.subject.create({
              data: {
                organizationId: orgId,
                sectionId: pair.sectionId,
                semesterId: semesterBySection.get(pair.sectionId) ?? null,
                semesterNumber: batch.semesterNumber,
                name: pair.name,
                code: pair.code || null,
                description: batch.description || null,
                maxTeamSize: batch.maxTeamSize ?? null,
                createdById: user.id,
                faculty: {
                  createMany: {
                    data: secFacultyIds.map((userId) => ({ userId })),
                    skipDuplicates: true,
                  },
                },
              },
              select: { id: true, name: true, sectionId: true },
            })
          );
        }
        return results;
      });

      await writeAuditLog({
        organizationId: orgId,
        actorUserId: user.id,
        action: "SUBJECTS_BATCH_CREATED",
        targetType: "Subject",
        targetId: uniqueSectionIds[0],
        metadata: {
          sectionIds: uniqueSectionIds,
          createdCount: created.length,
        },
      });

      return NextResponse.json(
        {
          createdCount: created.length,
          skippedCount:
            uniqueSectionIds.length * dedupedSubjects.length - created.length,
          subjects: created,
        },
        { status: 201 }
      );
    }

    const body = createSubjectSchema.parse(rawBody);

    const hierarchy = await resolveNodeHierarchy(orgId, "SECTION", body.sectionId);
    const canManage =
      hasScopedPermission(memberCtx.authority, "MANAGE_STRUCTURE", hierarchy) ||
      (hasScopedPermission(memberCtx.authority, "UPLOAD_CONTENT", hierarchy) &&
        memberCtx.roleName !== "CR" &&
        memberCtx.roleName !== "Student");

    if (!canManage) {
      throw new AppError(
        403,
        "Only Faculty, HOD, or Admin can add subjects in this section."
      );
    }

    const conflict = await prisma.subject.findUnique({
      where: {
        sectionId_name: { sectionId: body.sectionId, name: body.name },
      },
    });
    if (conflict) {
      throw new AppError(
        409,
        `Subject "${body.name}" already exists in this section.`
      );
    }

    const facultyIds =
      body.facultyUserIds.length > 0
        ? await validateAssignedSubjectFaculty(orgId, body.facultyUserIds, [
            hierarchy,
          ])
        : [user.id];

    const semesterId = await resolveSectionSemesterId(
      prisma,
      body.sectionId,
      body.semesterNumber
    );

    const created = await prisma.subject.create({
      data: {
        organizationId: orgId,
        sectionId: body.sectionId,
        semesterId,
        semesterNumber: body.semesterNumber,
        name: body.name,
        code: body.code ? body.code.toUpperCase() : null,
        description: body.description || null,
        maxTeamSize: body.maxTeamSize ?? null,
        createdById: user.id,
        faculty: {
          createMany: {
            data: facultyIds.map((userId) => ({ userId })),
            skipDuplicates: true,
          },
        },
      },
      include: {
        faculty: {
          include: {
            user: { select: { id: true, name: true, username: true } },
          },
        },
      },
    });

    await writeAuditLog({
      organizationId: orgId,
      actorUserId: user.id,
      action: "SUBJECT_CREATED",
      targetType: "Subject",
      targetId: created.id,
      metadata: { name: created.name, sectionId: body.sectionId },
    });

    return NextResponse.json({ subject: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
