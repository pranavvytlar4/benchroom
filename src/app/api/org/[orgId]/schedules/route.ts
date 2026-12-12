import { NextResponse } from "next/server";
import { z } from "zod";
import {
  buildHierarchicalResourceWhere,
  scopeProfileFromMemberCtx,
} from "@/lib/scope-filters";
import { getPrisma } from "@/lib/prisma";
import { semesterNumberSchema } from "@/lib/validators";
import { handleApiError } from "@/server/errors";
import { notifyScopeMembers } from "@/server/notifications";
import {
  requireAuthenticatedUser,
  requireOrgMember,
  requireScopedPermission,
  resolveNodeHierarchy,
  writeAuditLog,
} from "@/server/rbac";
import { resolveResourceSemester } from "@/server/semesters";

const scheduleEntrySchema = z.object({
  id: z.string().optional(),
  title: z.string().trim().min(1),
  day: z.string().optional(),
  period: z.string().optional(),
  startIso: z.string().optional(),
  endIso: z.string().optional(),
  subjectName: z.string().optional(),
  facultyName: z.string().optional(),
  room: z.string().optional(),
  syllabusLink: z.string().optional(),
});

const createScheduleSchema = z.object({
  type: z.enum(["CLASS", "EXAM", "PROJECT"]),
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().max(1000).optional().default(""),
  nodeLevel: z
    .enum(["ORG", "REGULATION", "DEPARTMENT", "BATCH", "YEAR", "SECTION"])
    .default("SECTION"),
  nodeId: z.string().nullable().optional(),
  semesterNumber: z.union([semesterNumberSchema, z.null()]).optional(),
  subjectId: z.string().nullable().optional(),
  visibility: z
    .enum(["SECTION", "DEPARTMENT", "ORGANIZATION"])
    .default("SECTION"),
  entries: z.array(scheduleEntrySchema).default([]),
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
    const type = url.searchParams.get("type")?.trim() || undefined;
    const sectionId = url.searchParams.get("sectionId")?.trim() || undefined;
    const semesterParam = url.searchParams.get("semester");
    const semesterNumber =
      semesterParam === "1" ? 1 : semesterParam === "2" ? 2 : undefined;

    const prisma = getPrisma();
    const schedules = await prisma.schedule.findMany({
      where: {
        AND: [
          buildHierarchicalResourceWhere(scope),
          {
            archivedAt: null,
            ...(type ? { type: type as "CLASS" | "EXAM" | "PROJECT" } : {}),
            ...(sectionId ? { sectionId } : {}),
            ...(semesterNumber ? { semesterNumber } : {}),
          },
        ],
      },
      orderBy: { createdAt: "desc" },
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
                    department: { select: { code: true } },
                  },
                },
              },
            },
          },
        },
      },
    });

    return NextResponse.json({ schedules });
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
    const body = createScheduleSchema.parse(await request.json());

    const hierarchy = await resolveNodeHierarchy(
      orgId,
      body.nodeLevel,
      body.nodeId
    );
    await requireScopedPermission(user.id, orgId, "MANAGE_SCHEDULES", hierarchy);

    const prisma = getPrisma();
    const { semesterNumber, semesterId } = await resolveResourceSemester(prisma, {
      organizationId: orgId,
      subjectId: body.subjectId,
      semesterNumber: body.semesterNumber,
      yearId: hierarchy.yearId,
      sectionId: hierarchy.sectionId,
    });

    const schedule = await prisma.schedule.create({
      data: {
        organizationId: orgId,
        type: body.type,
        title: body.title,
        description: body.description || null,
        nodeLevel: body.nodeLevel,
        regulationId: hierarchy.regulationId ?? null,
        departmentId: hierarchy.departmentId ?? null,
        batchId: hierarchy.batchId ?? null,
        yearId: hierarchy.yearId ?? null,
        semesterId,
        semesterNumber,
        sectionId: hierarchy.sectionId ?? null,
        subjectId: body.subjectId || null,
        visibility: body.visibility,
        data: { entries: body.entries },
        createdById: user.id,
      },
    });

    await notifyScopeMembers({
      organizationId: orgId,
      excludeUserId: user.id,
      sectionId: hierarchy.sectionId,
      batchId: hierarchy.batchId,
      departmentId: hierarchy.departmentId,
      type: "SCHEDULE_UPDATED",
      title: `New ${schedule.type.toLowerCase()} schedule: ${schedule.title}`,
      body: `${user.name || user.email} posted an updated schedule.`,
      linkUrl: `/schedules/${schedule.id}`,
    });

    await writeAuditLog({
      organizationId: orgId,
      actorUserId: user.id,
      action: "SCHEDULE_CREATED",
      targetType: "Schedule",
      targetId: schedule.id,
      metadata: { type: schedule.type, title: schedule.title },
    });

    return NextResponse.json({ schedule }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
