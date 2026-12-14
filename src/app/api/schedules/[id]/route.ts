import { NextResponse } from "next/server";
import { z } from "zod";
import type { ScopeHierarchy } from "@/lib/rbac";
import {
  canManageScheduleRecord,
  parseScheduleData,
  serializeScheduleData,
} from "@/lib/schedule-document";
import {
  canAccessScopedResource,
  scopeProfileFromMemberCtx,
} from "@/lib/scope-filters";
import { semesterNumberSchema } from "@/lib/validators";
import { validateContentUpload } from "@/lib/upload-rules";
import { parseOrgSettings } from "@/server/active-context";
import { getPrisma } from "@/lib/prisma";
import { AppError, handleApiError } from "@/server/errors";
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

const updateScheduleSchema = z.object({
  type: z.enum(["CLASS", "EXAM", "PROJECT"]).optional(),
  title: z.string().trim().min(2).max(160).optional(),
  description: z.string().trim().max(1000).optional(),
  nodeLevel: z
    .enum(["ORG", "REGULATION", "DEPARTMENT", "BATCH", "YEAR", "SECTION"])
    .optional(),
  nodeId: z.string().nullable().optional(),
  semesterNumber: z.union([semesterNumberSchema, z.null()]).optional(),
  subjectId: z.string().nullable().optional(),
  visibility: z
    .enum(["SECTION", "DEPARTMENT", "ORGANIZATION"])
    .optional(),
  entries: z.array(scheduleEntrySchema).optional(),
  document: scheduleDocumentSchema.nullable().optional(),
  removeDocument: z.boolean().optional(),
  archived: z.boolean().optional(),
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
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const user = await requireAuthenticatedUser();
    const prisma = getPrisma();

    const schedule = await prisma.schedule.findFirst({
      where: { id, archivedAt: null },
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
        projects: {
          where: { archivedAt: null },
          select: { id: true, title: true, status: true },
        },
      },
    });
    if (!schedule) throw new AppError(404, "Schedule not found.");

    const memberCtx = await requireOrgMember(user.id, schedule.organizationId);
    const scope = scopeProfileFromMemberCtx(memberCtx);
    const resolvedDeptId =
      schedule.departmentId ?? schedule.section?.year.batch.departmentId ?? null;
    if (
      !canAccessScopedResource(scope, {
        organizationId: schedule.organizationId,
        regulationId: schedule.regulationId,
        departmentId: resolvedDeptId,
        batchId: schedule.batchId ?? schedule.section?.year.batchId ?? null,
        yearId: schedule.yearId ?? schedule.section?.yearId ?? null,
        sectionId: schedule.sectionId,
      })
    ) {
      throw new AppError(403, "This schedule belongs to another section or department.");
    }

    const parsed = parseScheduleData(schedule.data);
    return NextResponse.json({
      schedule: {
        ...schedule,
        entries: parsed.entries,
        document: parsed.document
          ? {
              ...parsed.document,
              previewUrl: resolveDownloadUrl(parsed.document.fileUrl),
              downloadUrl: resolveDownloadUrl(parsed.document.fileUrl, 300, true),
            }
          : null,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const user = await requireAuthenticatedUser();
    const prisma = getPrisma();

    const existing = await prisma.schedule.findFirst({
      where: { id },
      include: {
        section: {
          select: {
            yearId: true,
            year: {
              select: {
                batchId: true,
                batch: { select: { departmentId: true } },
              },
            },
          },
        },
      },
    });
    if (!existing) throw new AppError(404, "Schedule not found.");

    const memberCtx = await requireOrgMember(user.id, existing.organizationId);
    const existingTarget = {
      organizationId: existing.organizationId,
      regulationId: existing.regulationId,
      departmentId:
        existing.departmentId ?? existing.section?.year.batch.departmentId ?? null,
      batchId: existing.batchId ?? existing.section?.year.batchId ?? null,
      yearId: existing.yearId ?? existing.section?.yearId ?? null,
      sectionId: existing.sectionId,
    };

    if (
      !canManageScheduleRecord({
        roleName: memberCtx.roleName,
        authority: memberCtx.authority,
        target: existingTarget,
        userId: user.id,
        createdById: existing.createdById,
      })
    ) {
      throw new AppError(
        403,
        "Only faculty, coordinators, HOD, or Admin within scope can edit this schedule."
      );
    }

    const body = updateScheduleSchema.parse(await request.json());

    if (existing.archivedAt && body.archived !== false) {
      throw new AppError(404, "Schedule not found.");
    }

    if (
      memberCtx.authority.scopeType !== "ORG" &&
      body.visibility === "ORGANIZATION"
    ) {
      throw new AppError(
        403,
        "Only organization-scoped admins can set Schedule visibility to Organization."
      );
    }

    let targetHierarchy: ScopeHierarchy = existingTarget;
    if (body.nodeLevel !== undefined) {
      targetHierarchy = await resolveNodeHierarchy(
        existing.organizationId,
        body.nodeLevel,
        body.nodeId
      );
      if (
        !canManageScheduleRecord({
          roleName: memberCtx.roleName,
          authority: memberCtx.authority,
          target: targetHierarchy,
          userId: user.id,
          createdById: existing.createdById,
        })
      ) {
        throw new AppError(
          403,
          "You cannot move this schedule outside your assigned section or department."
        );
      }
    }

    const currentParsed = parseScheduleData(existing.data);
    let nextDocument = currentParsed.document;

    if (body.removeDocument) {
      nextDocument = null;
    } else if (body.document) {
      if (!isValidOrgStorageUrl(existing.organizationId, body.document.fileUrl)) {
        throw new AppError(400, "Invalid uploaded document reference.");
      }
      const org = await prisma.organization.findUniqueOrThrow({
        where: { id: existing.organizationId },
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
      nextDocument = {
        ...body.document,
        uploadedAt: body.document.uploadedAt || new Date().toISOString(),
      };
    }

    const nextEntries =
      body.entries !== undefined ? body.entries : currentParsed.entries;

    if (!nextDocument && nextEntries.length === 0) {
      throw new AppError(
        400,
        "A schedule must include either an attached schedule document or at least one schedule row."
      );
    }

    const nextSubjectId =
      body.subjectId !== undefined ? body.subjectId || null : existing.subjectId;
    if (nextSubjectId && targetHierarchy.sectionId) {
      const validSubject = await prisma.subject.findFirst({
        where: {
          id: nextSubjectId,
          organizationId: existing.organizationId,
          sectionId: targetHierarchy.sectionId,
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

    let nextSemesterNumber = existing.semesterNumber;
    let nextSemesterId = existing.semesterId;
    if (body.semesterNumber !== undefined || body.nodeLevel !== undefined) {
      const resolvedSem = await resolveResourceSemester(prisma, {
        organizationId: existing.organizationId,
        subjectId: nextSubjectId,
        semesterNumber:
          body.semesterNumber !== undefined
            ? body.semesterNumber
            : existing.semesterNumber,
        yearId: targetHierarchy.yearId,
        sectionId: targetHierarchy.sectionId,
      });
      nextSemesterNumber = resolvedSem.semesterNumber;
      nextSemesterId = resolvedSem.semesterId;
    }

    const updated = await prisma.schedule.update({
      where: { id: existing.id },
      data: {
        ...(body.type ? { type: body.type } : {}),
        ...(body.title ? { title: body.title } : {}),
        ...(body.description !== undefined
          ? { description: body.description || null }
          : {}),
        ...(body.nodeLevel !== undefined
          ? {
              nodeLevel: body.nodeLevel,
              regulationId: targetHierarchy.regulationId ?? null,
              departmentId: targetHierarchy.departmentId ?? null,
              batchId: targetHierarchy.batchId ?? null,
              yearId: targetHierarchy.yearId ?? null,
              sectionId: targetHierarchy.sectionId ?? null,
            }
          : {}),
        ...(body.subjectId !== undefined ? { subjectId: nextSubjectId } : {}),
        ...(body.semesterNumber !== undefined || body.nodeLevel !== undefined
          ? {
              semesterNumber: nextSemesterNumber,
              semesterId: nextSemesterId,
            }
          : {}),
        ...(body.visibility ? { visibility: body.visibility } : {}),
        ...(body.archived !== undefined
          ? { archivedAt: body.archived ? new Date() : null }
          : {}),
        data: serializeScheduleData(nextEntries, nextDocument),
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

    await writeAuditLog({
      organizationId: existing.organizationId,
      actorUserId: user.id,
      action:
        body.archived === true
          ? "SCHEDULE_ARCHIVED"
          : body.archived === false
            ? "SCHEDULE_RESTORED"
            : "SCHEDULE_UPDATED",
      targetType: "Schedule",
      targetId: updated.id,
      metadata: {
        title: updated.title,
        type: updated.type,
        hasDocument: Boolean(nextDocument),
      },
    });

    const parsed = parseScheduleData(updated.data);
    return NextResponse.json({
      schedule: {
        ...updated,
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
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const user = await requireAuthenticatedUser();
    const prisma = getPrisma();

    const schedule = await prisma.schedule.findFirst({
      where: { id, archivedAt: null },
      include: {
        section: {
          select: {
            yearId: true,
            year: {
              select: {
                batchId: true,
                batch: { select: { departmentId: true } },
              },
            },
          },
        },
      },
    });
    if (!schedule) throw new AppError(404, "Schedule not found.");

    const memberCtx = await requireOrgMember(user.id, schedule.organizationId);
    const canDelete = canManageScheduleRecord({
      roleName: memberCtx.roleName,
      authority: memberCtx.authority,
      target: {
        organizationId: schedule.organizationId,
        regulationId: schedule.regulationId,
        departmentId:
          schedule.departmentId ??
          schedule.section?.year.batch.departmentId ??
          null,
        batchId: schedule.batchId ?? schedule.section?.year.batchId ?? null,
        yearId: schedule.yearId ?? schedule.section?.yearId ?? null,
        sectionId: schedule.sectionId,
      },
      userId: user.id,
      createdById: schedule.createdById,
    });

    if (!canDelete) {
      throw new AppError(
        403,
        "Only faculty, coordinators, HOD, or Admin within scope can delete this schedule."
      );
    }

    await prisma.schedule.update({
      where: { id: schedule.id },
      data: { archivedAt: new Date() },
    });

    await writeAuditLog({
      organizationId: schedule.organizationId,
      actorUserId: user.id,
      action: "SCHEDULE_ARCHIVED",
      targetType: "Schedule",
      targetId: schedule.id,
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
