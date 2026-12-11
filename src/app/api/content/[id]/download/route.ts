import { NextResponse } from "next/server";
import {
  canAccessScopedResource,
  scopeProfileFromMemberCtx,
} from "@/lib/scope-filters";
import { getPrisma } from "@/lib/prisma";
import { AppError, handleApiError } from "@/server/errors";
import { requireAuthenticatedUser, requireOrgMember } from "@/server/rbac";
import { resolveDownloadUrl } from "@/server/storage";

export async function POST(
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

    if (!item.allowDownload && item.uploaderId !== user.id) {
      throw new AppError(
        403,
        "The uploader has restricted downloads to view-only for this item."
      );
    }

    await prisma.contentItem.update({
      where: { id: item.id },
      data: { downloadCount: { increment: 1 } },
    });

    return NextResponse.json({
      downloadUrl: resolveDownloadUrl(item.fileUrl),
      fileName: item.fileName,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
