import { NextResponse } from "next/server";
import { z } from "zod";
import { hasScopedPermission } from "@/lib/rbac";
import {
  canAccessScopedResource,
  scopeProfileFromMemberCtx,
} from "@/lib/scope-filters";
import { getPrisma } from "@/lib/prisma";
import { AppError, handleApiError } from "@/server/errors";
import {
  requireAuthenticatedUser,
  requireOrgMember,
  writeAuditLog,
} from "@/server/rbac";
import { resolveDownloadUrl } from "@/server/storage";

const updateContentSchema = z.object({
  title: z.string().trim().min(2).max(160).optional(),
  description: z.string().trim().max(2000).optional(),
  unitTag: z.string().trim().max(64).optional(),
  allowDownload: z.boolean().optional(),
  approved: z.boolean().optional(),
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
            year: {
              select: {
                label: true,
                batch: {
                  select: {
                    name: true,
                    department: {
                      select: {
                        id: true,
                        name: true,
                        code: true,
                        regulation: { select: { name: true } },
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
      },
    });
    if (!item) throw new AppError(404, "Content item not found.");

    const memberCtx = await requireOrgMember(user.id, item.organizationId);
    const scope = scopeProfileFromMemberCtx(memberCtx);
    if (
      item.uploaderId !== user.id &&
      !canAccessScopedResource(scope, {
        organizationId: item.organizationId,
        regulationId: item.regulationId,
        departmentId: item.departmentId,
        batchId: item.batchId,
        yearId: item.yearId,
        sectionId: item.sectionId,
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
      where: { id, archivedAt: null },
    });
    if (!item) throw new AppError(404, "Content item not found.");

    const memberCtx = await requireOrgMember(user.id, item.organizationId);
    const body = updateContentSchema.parse(await request.json());

    const targetHierarchy = {
      organizationId: item.organizationId,
      regulationId: item.regulationId,
      departmentId: item.departmentId,
      batchId: item.batchId,
      yearId: item.yearId,
      sectionId: item.sectionId,
    };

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
        body.allowDownload !== undefined ||
        body.newVersion !== undefined) &&
      !isOwner &&
      !canDeleteOrEditOthers
    ) {
      throw new AppError(
        403,
        "Only the uploader or an authorized moderator can edit this item."
      );
    }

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
          ...(body.allowDownload !== undefined
            ? { allowDownload: body.allowDownload }
            : {}),
          ...(body.approved !== undefined
            ? { approved: body.approved, approvedById: user.id }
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
      action: body.newVersion ? "CONTENT_VERSION_ADDED" : "CONTENT_UPDATED",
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
    });
    if (!item) throw new AppError(404, "Content item not found.");

    const memberCtx = await requireOrgMember(user.id, item.organizationId);
    const canDelete =
      item.uploaderId === user.id ||
      hasScopedPermission(memberCtx.authority, "DELETE_OTHERS_CONTENT", {
        organizationId: item.organizationId,
        regulationId: item.regulationId,
        departmentId: item.departmentId,
        batchId: item.batchId,
        yearId: item.yearId,
        sectionId: item.sectionId,
      });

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
