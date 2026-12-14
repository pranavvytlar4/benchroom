import { NextResponse } from "next/server";
import { z } from "zod";
import { hasScopedPermission, isFacultyOrStaffRole } from "@/lib/rbac";
import {
  canMemberAccessContentItem,
  scopeProfileFromMemberCtx,
} from "@/lib/scope-filters";
import { validateContentUpload } from "@/lib/upload-rules";
import { getPrisma } from "@/lib/prisma";
import { semesterNumberSchema } from "@/lib/validators";
import { parseOrgSettings } from "@/server/active-context";
import { AppError, handleApiError } from "@/server/errors";
import {
  CONTENT_SECTION_HIERARCHY_SELECT,
  requireAuthenticatedUser,
  requireOrgMember,
  resolveContentTargetHierarchy,
  writeAuditLog,
} from "@/server/rbac";
import { resolveResourceSemester } from "@/server/semesters";
import { resolveDownloadUrl } from "@/server/storage";

const updateContentSchema = z.object({
  title: z.string().trim().min(2).max(160).optional(),
  description: z.string().trim().max(2000).optional(),
  unitTag: z.string().trim().max(64).optional(),
  tags: z.array(z.string().trim().max(40)).optional(),
  semesterNumber: z.union([semesterNumberSchema, z.null()]).optional(),
  subjectId: z.string().nullable().optional(),
  visibility: z
    .enum(["SECTION", "DEPARTMENT", "ORGANIZATION"])
    .optional(),
  allowDownload: z.boolean().optional(),
  approved: z.boolean().optional(),
  archived: z.boolean().optional(),
  newVersion: z
    .object({
      fileUrl: z.string().min(1),
      fileName: z.string().min(1),
      mimeType: z.string().default("application/octet-stream"),
      fileSizeBytes: z.coerce.number().int().positive(),
    })
    .optional(),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const user = await requireAuthenticatedUser();
    const prisma = getPrisma();

    const item = await prisma.contentItem.findFirst({
      where: { id, archivedAt: null },
      include: {
        uploader: { select: { id: true, name: true, username: true } },
        subject: { select: { id: true, name: true, code: true } },
        section: {
          select: {
            id: true,
            name: true,
            yearId: true,
            year: {
              select: {
                batchId: true,
                label: true,
                batch: {
                  select: {
                    name: true,
                    departmentId: true,
                    department: {
                      select: {
                        id: true,
                        name: true,
                        code: true,
                        regulationId: true,
                        regulation: { select: { id: true, name: true } },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        versions: {
          orderBy: { versionNumber: "desc" },
          include: {
            uploadedBy: { select: { id: true, name: true, username: true } },
          },
        },
        reports: {
          orderBy: { createdAt: "desc" },
          include: {
            reporter: { select: { id: true, name: true, username: true } },
            resolvedBy: { select: { id: true, name: true, username: true } },
          },
        },
      },
    });
    if (!item) throw new AppError(404, "Content item not found.");

    const memberCtx = await requireOrgMember(user.id, item.organizationId);
    const scope = scopeProfileFromMemberCtx(memberCtx);
    const isFaculty = isFacultyOrStaffRole(
      memberCtx.roleName,
      memberCtx.authority.permissions
    );
    if (
      !canMemberAccessContentItem({
        scope,
        target: resolveContentTargetHierarchy(item),
        userId: user.id,
        uploaderId: item.uploaderId,
        isFacultyOrStaff: isFaculty,
      })
    ) {
      throw new AppError(403, "This content belongs to another section.");
    }

    return NextResponse.json({
      item: {
        ...item,
        previewUrl: resolveDownloadUrl(item.fileUrl),
        versions: item.versions.map((v) => ({
          ...v,
          previewUrl: resolveDownloadUrl(v.fileUrl),
        })),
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

    const item = await prisma.contentItem.findFirst({
      where: { id },
      include: { section: CONTENT_SECTION_HIERARCHY_SELECT },
    });
    if (!item) throw new AppError(404, "Content item not found.");

    const memberCtx = await requireOrgMember(user.id, item.organizationId);
    const scope = scopeProfileFromMemberCtx(memberCtx);
    const isFaculty = isFacultyOrStaffRole(
      memberCtx.roleName,
      memberCtx.authority.permissions
    );
    const body = updateContentSchema.parse(await request.json());

    if (item.archivedAt && body.archived !== false) {
      throw new AppError(404, "Content item not found.");
    }

    const targetHierarchy = resolveContentTargetHierarchy(item);

    if (
      !canMemberAccessContentItem({
        scope,
        target: targetHierarchy,
        userId: user.id,
        uploaderId: item.uploaderId,
        isFacultyOrStaff: isFaculty,
      })
    ) {
      throw new AppError(403, "This content belongs to another section.");
    }

    if (!isFaculty && body.visibility !== undefined && body.visibility !== "SECTION") {
      throw new AppError(
        403,
        "Students can only set content visibility to Section."
      );
    }
    if (
      memberCtx.authority.scopeType !== "ORG" &&
      body.visibility === "ORGANIZATION"
    ) {
      throw new AppError(
        403,
        "Only organization-scoped admins can set visibility to Organization."
      );
    }

    if (body.approved !== undefined) {
      if (
        !hasScopedPermission(
          memberCtx.authority,
          "APPROVE_CONTENT",
          targetHierarchy
        )
      ) {
        throw new AppError(403, "Missing APPROVE_CONTENT permission.");
      }
    }

    const isOwner = item.uploaderId === user.id;
    const canDeleteOrEditOthers = hasScopedPermission(
      memberCtx.authority,
      "DELETE_OTHERS_CONTENT",
      targetHierarchy
    );

    if (
      (body.title !== undefined ||
        body.description !== undefined ||
        body.unitTag !== undefined ||
        body.tags !== undefined ||
        body.semesterNumber !== undefined ||
        body.subjectId !== undefined ||
        body.visibility !== undefined ||
        body.allowDownload !== undefined ||
        body.archived !== undefined ||
        body.newVersion !== undefined) &&
      !isOwner &&
      !canDeleteOrEditOthers
    ) {
      throw new AppError(
        403,
        "Only the uploader or an authorized moderator can edit this item."
      );
    }

    if (body.newVersion) {
      const org = await prisma.organization.findUniqueOrThrow({
        where: { id: item.organizationId },
        select: { settings: true },
      });
      const settings = parseOrgSettings(org.settings);
      const validation = validateContentUpload({
        contentType: item.type,
        fileName: body.newVersion.fileName,
        mimeType: body.newVersion.mimeType,
        sizeBytes: body.newVersion.fileSizeBytes,
        maxUploadMb: settings.maxUploadMb,
      });
      if (!validation.valid) {
        throw new AppError(400, validation.error);
      }
    }

    const semesterUpdate =
      body.subjectId !== undefined || body.semesterNumber !== undefined
        ? await resolveResourceSemester(prisma, {
            organizationId: item.organizationId,
            subjectId:
              body.subjectId !== undefined ? body.subjectId : item.subjectId,
            semesterNumber:
              body.semesterNumber !== undefined
                ? body.semesterNumber
                : item.semesterNumber,
            yearId: item.yearId,
            sectionId: item.sectionId,
          })
        : null;

    const updated = await prisma.$transaction(async (tx) => {
      let nextVersionNumber = item.version;
      if (body.newVersion) {
        nextVersionNumber = item.version + 1;
        await tx.contentVersion.create({
          data: {
            contentItemId: item.id,
            versionNumber: nextVersionNumber,
            fileUrl: body.newVersion.fileUrl,
            fileName: body.newVersion.fileName,
            mimeType: body.newVersion.mimeType,
            fileSizeBytes: body.newVersion.fileSizeBytes,
            uploadedById: user.id,
          },
        });
      }

      return tx.contentItem.update({
        where: { id: item.id },
        data: {
          ...(body.title ? { title: body.title } : {}),
          ...(body.description !== undefined
            ? { description: body.description || null }
            : {}),
          ...(body.unitTag !== undefined
            ? { unitTag: body.unitTag || null }
            : {}),
          ...(body.tags !== undefined ? { tags: body.tags.filter(Boolean) } : {}),
          ...(body.subjectId !== undefined
            ? { subjectId: body.subjectId || null }
            : {}),
          ...(semesterUpdate
            ? {
                semesterNumber: semesterUpdate.semesterNumber,
                semesterId: semesterUpdate.semesterId,
              }
            : {}),
          ...(body.visibility !== undefined
            ? { visibility: body.visibility }
            : {}),
          ...(body.allowDownload !== undefined
            ? { allowDownload: body.allowDownload }
            : {}),
          ...(body.approved !== undefined
            ? { approved: body.approved, approvedById: user.id }
            : {}),
          ...(body.archived !== undefined
            ? { archivedAt: body.archived ? new Date() : null }
            : {}),
          ...(body.newVersion
            ? {
                version: nextVersionNumber,
                fileUrl: body.newVersion.fileUrl,
                fileName: body.newVersion.fileName,
                mimeType: body.newVersion.mimeType,
                fileSizeBytes: body.newVersion.fileSizeBytes,
              }
            : {}),
        },
      });
    });

    await writeAuditLog({
      organizationId: item.organizationId,
      actorUserId: user.id,
      action:
        body.archived === true
          ? "CONTENT_ARCHIVED"
          : body.archived === false
            ? "CONTENT_RESTORED"
            : body.newVersion
              ? "CONTENT_VERSION_ADDED"
              : "CONTENT_UPDATED",
      targetType: item.type,
      targetId: item.id,
    });

    return NextResponse.json({ item: updated });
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

    const item = await prisma.contentItem.findFirst({
      where: { id, archivedAt: null },
      include: { section: CONTENT_SECTION_HIERARCHY_SELECT },
    });
    if (!item) throw new AppError(404, "Content item not found.");

    const memberCtx = await requireOrgMember(user.id, item.organizationId);
    const scope = scopeProfileFromMemberCtx(memberCtx);
    const isFaculty = isFacultyOrStaffRole(
      memberCtx.roleName,
      memberCtx.authority.permissions
    );
    const targetHierarchy = resolveContentTargetHierarchy(item);
    const inAllowedScope = canMemberAccessContentItem({
      scope,
      target: targetHierarchy,
      userId: user.id,
      uploaderId: item.uploaderId,
      isFacultyOrStaff: isFaculty,
    });
    const canDelete =
      inAllowedScope &&
      (item.uploaderId === user.id ||
        hasScopedPermission(
          memberCtx.authority,
          "DELETE_OTHERS_CONTENT",
          targetHierarchy
        ));

    if (!canDelete) {
      throw new AppError(403, "You do not have permission to delete this item.");
    }

    await prisma.contentItem.update({
      where: { id: item.id },
      data: { archivedAt: new Date() },
    });

    await writeAuditLog({
      organizationId: item.organizationId,
      actorUserId: user.id,
      action: "CONTENT_ARCHIVED",
      targetType: item.type,
      targetId: item.id,
      metadata: { title: item.title },
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
