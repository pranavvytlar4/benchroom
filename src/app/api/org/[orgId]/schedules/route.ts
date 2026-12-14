import { NextResponse } from "next/server";
import { z } from "zod";
import { canManageScheduleRecord, parseScheduleData, serializeScheduleData } from "@/lib/schedule-document";
import {
  buildHierarchicalResourceWhere,
  scopeProfileFromMemberCtx,
} from "@/lib/scope-filters";
import { getPrisma } from "@/lib/prisma";
import { parseSemesterQueryParam } from "@/lib/semesters";
import { validateContentUpload } from "@/lib/upload-rules";
import { semesterNumberSchema } from "@/lib/validators";
import { parseOrgSettings } from "@/server/active-context";
import { AppError, handleApiError } from "@/server/errors";
import { notifyScopeMembers } from "@/server/notifications";
import {
  requireAuthenticatedUser,
  requireOrgMember,
  resolveNodeHierarchy,
  writeAuditLog,
} from "@/server/rbac";
import { resolveResourceSemester } from "@/server/semesters";
import { resolveDownloadUrl } from "@/server/storage";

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

const scheduleDocumentSchema = z.object({
  fileUrl: z.string().trim().min(1).max(600),
  fileName: z.string().trim().min(1).max(200),
  mimeType: z.string().trim().max(150).default("application/octet-stream"),
  fileSizeBytes: z.coerce.number().int().positive(),
  uploadedAt: z.string().optional(),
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
  document: scheduleDocumentSchema.nullable().optional(),
});

function isValidOrgStorageUrl(orgId: string, fileUrl: string): boolean {
  return (
    fileUrl.startsWith(`local://orgs/${orgId}/`) ||
    fileUrl.startsWith(`s3://orgs/${orgId}/`) ||
    fileUrl.startsWith("https://") ||
    fileUrl.startsWith("http://")
  );
}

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
    const semesterNumber = parseSemesterQueryParam(
      url.searchParams.get("semester")
    );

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
        semester: { select: { label: true } },
        department: {
          select: {
            id: true,
            code: true,
            name: true,
            regulation: { select: { name: true } },
          },
        },
        section: {
          select: {
            id: true,
            name: true,
            yearId: true,
            year: {
              select: {
                id: true,
                label: true,
                batchId: true,
                batch: {
                  select: {
                    id: true,
                    name: true,
                    departmentId: true,
                    department: {
                      select: {
                        id: true,
                        code: true,
                        name: true,
                        regulation: { select: { name: true } },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    return NextResponse.json({
      schedules: schedules.map((s) => {
        const parsed = parseScheduleData(s.data);
        return {
          ...s,
          entries: parsed.entries,
          document: parsed.document
            ? {
                ...parsed.document,
                previewUrl: resolveDownloadUrl(parsed.document.fileUrl),
                downloadUrl: resolveDownloadUrl(parsed.document.fileUrl, 300, true),
              }
            : null,
        };
      }),
    });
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
    const memberCtx = await requireOrgMember(user.id, orgId);
    if (
      !canManageScheduleRecord({
        roleName: memberCtx.roleName,
        authority: memberCtx.authority,
        target: hierarchy,
        userId: user.id,
        createdById: user.id,
      })
    ) {
      throw new AppError(
        403,
        "Only faculty, coordinators, HOD, or Admin within scope can post schedules."
      );
    }

    if (
      memberCtx.authority.scopeType !== "ORG" &&
      body.visibility === "ORGANIZATION"
    ) {
      throw new AppError(
        403,
        "Only organization-scoped admins can publish schedules with Organization visibility."
      );
    }

    if (!body.document && body.entries.length === 0) {
      throw new AppError(
        400,
        "Upload a schedule document or add at least one schedule row."
      );
    }

    const prisma = getPrisma();
    if (body.document) {
      if (!isValidOrgStorageUrl(orgId, body.document.fileUrl)) {
        throw new AppError(400, "Invalid uploaded document reference.");
      }
      const org = await prisma.organization.findUniqueOrThrow({
        where: { id: orgId },
        select: { settings: true },
      });
      const settings = parseOrgSettings(org.settings);
      const validation = validateContentUpload({
        contentType: "SCHEDULE_DOCUMENT",
        fileName: body.document.fileName,
        mimeType: body.document.mimeType,
        sizeBytes: body.document.fileSizeBytes,
        maxUploadMb: settings.maxUploadMb,
      });
      if (!validation.valid) {
        throw new AppError(400, validation.error);
      }
    }

    if (body.subjectId && hierarchy.sectionId) {
      const validSubject = await prisma.subject.findFirst({
        where: {
          id: body.subjectId,
          organizationId: orgId,
          sectionId: hierarchy.sectionId,
          archivedAt: null,
        },
        select: { id: true },
      });
      if (!validSubject) {
        throw new AppError(
          400,
          "Selected subject does not belong to the chosen section."
        );
      }
    }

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
        data: serializeScheduleData(
          body.entries,
          body.document
            ? {
                ...body.document,
                uploadedAt: body.document.uploadedAt || new Date().toISOString(),
              }
            : null
        ),
        createdById: user.id,
      },
      include: {
        createdBy: { select: { id: true, name: true, username: true } },
        subject: { select: { id: true, name: true, code: true } },
        semester: { select: { label: true } },
        department: {
          select: {
            id: true,
            code: true,
            name: true,
            regulation: { select: { name: true } },
          },
        },
        section: {
          select: {
            id: true,
            name: true,
            yearId: true,
            year: {
              select: {
                id: true,
                label: true,
                batchId: true,
                batch: {
                  select: {
                    id: true,
                    name: true,
                    departmentId: true,
                    department: {
                      select: {
                        id: true,
                        code: true,
                        name: true,
                        regulation: { select: { name: true } },
                      },
                    },
                  },
                },
              },
            },
          },
        },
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
      body: body.document
        ? `${user.name || user.email} posted schedule document "${body.document.fileName}".`
        : `${user.name || user.email} posted an updated schedule.`,
      linkUrl: `/schedules/${schedule.id}`,
    });

    await writeAuditLog({
      organizationId: orgId,
      actorUserId: user.id,
      action: "SCHEDULE_CREATED",
      targetType: "Schedule",
      targetId: schedule.id,
      metadata: {
        type: schedule.type,
        title: schedule.title,
        hasDocument: Boolean(body.document),
      },
    });

    const parsed = parseScheduleData(schedule.data);
    return NextResponse.json(
      {
        schedule: {
          ...schedule,
          entries: parsed.entries,
          document: parsed.document
            ? {
                ...parsed.document,
                previewUrl: resolveDownloadUrl(parsed.document.fileUrl),
                downloadUrl: resolveDownloadUrl(
                  parsed.document.fileUrl,
                  300,
                  true
                ),
              }
            : null,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
