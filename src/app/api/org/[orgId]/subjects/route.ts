import { NextResponse } from "next/server";
import { z } from "zod";
import { hasScopedPermission } from "@/lib/rbac";
import {
  buildSectionResourceWhere,
  scopeProfileFromMemberCtx,
} from "@/lib/scope-filters";
import { semesterNumberSchema } from "@/lib/validators";
import { getPrisma } from "@/lib/prisma";
import { AppError, handleApiError } from "@/server/errors";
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
    const semesterParam = url.searchParams.get("semester");
    const semesterNumber =
      semesterParam === "1" ? 1 : semesterParam === "2" ? 2 : undefined;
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
    const body = createSubjectSchema.parse(await request.json());

    const hierarchy = await resolveNodeHierarchy(orgId, "SECTION", body.sectionId);
    const memberCtx = await requireOrgMember(user.id, orgId);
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

    const prisma = getPrisma();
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

    const facultyIds = [
      ...new Set(
        body.facultyUserIds.length > 0 ? body.facultyUserIds : [user.id]
      ),
    ];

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
