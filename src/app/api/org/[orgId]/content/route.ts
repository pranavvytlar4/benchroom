import { NextResponse } from "next/server";
import { z } from "zod";
import {
  canSubmitPptRecord,
  hasScopedPermission,
  isFacultyOrStaffRole,
} from "@/lib/rbac";
import {
  buildHierarchicalResourceWhere,
  scopeProfileFromMemberCtx,
} from "@/lib/scope-filters";
import { getPrisma } from "@/lib/prisma";
import { parseSemesterQueryParam } from "@/lib/semesters";
import { semesterNumberSchema } from "@/lib/validators";
import { validateContentUpload } from "@/lib/upload-rules";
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

const createContentSchema = z.object({
  type: z.enum(["NOTE", "DOCUMENT", "PPT"]),
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().max(2000).optional().default(""),
  fileUrl: z.string().trim().min(1),
  fileName: z.string().trim().min(1).max(200),
  mimeType: z.string().trim().max(150).default("application/octet-stream"),
  fileSizeBytes: z.coerce.number().int().positive(),
  nodeLevel: z
    .enum(["ORG", "REGULATION", "DEPARTMENT", "BATCH", "YEAR", "SECTION"])
    .default("SECTION"),
  nodeId: z.string().nullable().optional(),
  semesterNumber: z.union([semesterNumberSchema, z.null()]).optional(),
  subjectId: z.string().nullable().optional(),
  unitTag: z.string().trim().max(64).optional().default(""),
  category: z
    .enum(["GENERAL", "SYLLABUS", "QUESTION_PAPER", "CIRCULAR"])
    .default("GENERAL"),
  tags: z.array(z.string().trim().max(40)).optional().default([]),
  visibility: z
    .enum(["SECTION", "DEPARTMENT", "ORGANIZATION"])
    .default("SECTION"),
  allowDownload: z.boolean().default(true),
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
    const q = url.searchParams.get("q")?.trim() ?? "";
    const type = url.searchParams.get("type")?.trim() || undefined;
    const subjectId = url.searchParams.get("subjectId")?.trim() || undefined;
    const sectionId = url.searchParams.get("sectionId")?.trim() || undefined;
    const uploaderId = url.searchParams.get("uploaderId")?.trim() || undefined;
    const category = url.searchParams.get("category")?.trim() || undefined;
    const tag = url.searchParams.get("tag")?.trim() || undefined;
    const semesterNumber = parseSemesterQueryParam(
      url.searchParams.get("semester")
    );

    const prisma = getPrisma();
    const items = await prisma.contentItem.findMany({
      where: {
        AND: [
          buildHierarchicalResourceWhere(scope),
          {
            archivedAt: null,
            ...(type ? { type: type as "NOTE" | "DOCUMENT" | "PPT" } : {}),
            ...(subjectId ? { subjectId } : {}),
            ...(sectionId ? { sectionId } : {}),
            ...(semesterNumber ? { semesterNumber } : {}),
            ...(uploaderId ? { uploaderId } : {}),
            ...(category
              ? {
                  category: category as
                    | "GENERAL"
                    | "SYLLABUS"
                    | "QUESTION_PAPER"
                    | "CIRCULAR",
                }
              : {}),
            ...(tag ? { tags: { has: tag } } : {}),
            ...(q
              ? {
                  OR: [
                    { title: { contains: q, mode: "insensitive" } },
                    { description: { contains: q, mode: "insensitive" } },
                    { unitTag: { contains: q, mode: "insensitive" } },
                    { fileName: { contains: q, mode: "insensitive" } },
                    { tags: { has: q } },
                  ],
                }
              : {}),
          },
        ],
      },
      orderBy: { createdAt: "desc" },
      include: {
        uploader: {
          select: {
            id: true,
            name: true,
            username: true,
            email: true,
            memberships: {
              where: { organizationId: orgId },
              select: {
                rollNumber: true,
                employeeId: true,
                role: { select: { name: true } },
              },
            },
          },
        },
        subject: { select: { id: true, name: true, code: true } },
        reports: {
          orderBy: { createdAt: "desc" },
          include: {
            reporter: { select: { id: true, name: true, username: true } },
            resolvedBy: { select: { id: true, name: true, username: true } },
          },
        },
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
                    department: { select: { id: true, code: true } },
                  },
                },
              },
            },
          },
        },
      },
    });

    return NextResponse.json({ items });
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
    const body = createContentSchema.parse(await request.json());

    const hierarchy = await resolveNodeHierarchy(
      orgId,
      body.nodeLevel,
      body.nodeId
    );
    const memberCtx = await requireOrgMember(user.id, orgId);
    const isFaculty = isFacultyOrStaffRole(
      memberCtx.roleName,
      memberCtx.authority.permissions
    );
    if (!isFaculty && (body.nodeLevel !== "SECTION" || !hierarchy.sectionId)) {
      throw new AppError(
        403,
        "Students can only submit content to their assigned section."
      );
    }
    if (!isFaculty && body.visibility !== "SECTION") {
      throw new AppError(
        403,
        "Students can only publish items with Section visibility."
      );
    }
    if (
      memberCtx.authority.scopeType !== "ORG" &&
      (body.visibility === "ORGANIZATION" || body.nodeLevel === "ORG")
    ) {
      throw new AppError(
        403,
        "Only organization-scoped admins can publish items organization-wide."
      );
    }

    const canUpload =
      body.type === "PPT"
        ? canSubmitPptRecord(memberCtx.authority, hierarchy)
        : hasScopedPermission(memberCtx.authority, "UPLOAD_CONTENT", hierarchy);
    if (!canUpload) {
      throw new AppError(
        403,
        body.type === "PPT"
          ? "You do not have permission to submit PPTs in this scope."
          : `Missing permission "UPLOAD_CONTENT" for the target scope.`
      );
    }

    const prisma = getPrisma();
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
    const org = await prisma.organization.findUniqueOrThrow({
      where: { id: orgId },
      select: { settings: true },
    });
    const settings = parseOrgSettings(org.settings);

    const validation = validateContentUpload({
      contentType: body.type,
      fileName: body.fileName,
      mimeType: body.mimeType,
      sizeBytes: body.fileSizeBytes,
      maxUploadMb: settings.maxUploadMb,
    });
    if (!validation.valid) {
      throw new AppError(400, validation.error);
    }

    const { semesterNumber, semesterId } = await resolveResourceSemester(prisma, {
      organizationId: orgId,
      subjectId: body.subjectId,
      semesterNumber: body.semesterNumber,
      yearId: hierarchy.yearId,
      sectionId: hierarchy.sectionId,
    });

    const item = await prisma.$transaction(async (tx) => {
      const created = await tx.contentItem.create({
        data: {
          organizationId: orgId,
          type: body.type,
          title: body.title,
          description: body.description || null,
          fileUrl: body.fileUrl,
          fileName: body.fileName,
          mimeType: body.mimeType,
          fileSizeBytes: body.fileSizeBytes,
          nodeLevel: body.nodeLevel,
          regulationId: hierarchy.regulationId ?? null,
          departmentId: hierarchy.departmentId ?? null,
          batchId: hierarchy.batchId ?? null,
          yearId: hierarchy.yearId ?? null,
          semesterId,
          semesterNumber,
          sectionId: hierarchy.sectionId ?? null,
          subjectId: body.subjectId || null,
          unitTag: body.unitTag || null,
          category: body.category,
          tags: body.tags.filter(Boolean),
          visibility: body.visibility,
          allowDownload: body.allowDownload,
          uploaderId: user.id,
          version: 1,
        },
      });

      await tx.contentVersion.create({
        data: {
          contentItemId: created.id,
          versionNumber: 1,
          fileUrl: body.fileUrl,
          fileName: body.fileName,
          mimeType: body.mimeType,
          fileSizeBytes: body.fileSizeBytes,
          uploadedById: user.id,
        },
      });

      return created;
    });

    const routePrefix =
      item.type === "NOTE"
        ? "/notes"
        : item.type === "DOCUMENT"
          ? "/documents"
          : "/ppt";

    await notifyScopeMembers({
      organizationId: orgId,
      excludeUserId: user.id,
      sectionId: hierarchy.sectionId,
      batchId: hierarchy.batchId,
      departmentId: hierarchy.departmentId,
      type: "CONTENT_POSTED",
      title: `New ${item.type.toLowerCase()}: ${item.title}`,
      body: `${user.name || user.email} uploaded ${item.fileName}.`,
      linkUrl: `${routePrefix}/${item.id}`,
    });

    await writeAuditLog({
      organizationId: orgId,
      actorUserId: user.id,
      action: "CONTENT_UPLOADED",
      targetType: item.type,
      targetId: item.id,
      metadata: { title: item.title, fileName: item.fileName },
    });

    return NextResponse.json({ item }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
