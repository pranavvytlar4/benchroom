import { NextResponse } from "next/server";
import { canDownloadContentRecord, isFacultyOrStaffRole } from "@/lib/rbac";
import {
  canMemberAccessContentItem,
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
    const isFaculty = isFacultyOrStaffRole(
      memberCtx.roleName,
      memberCtx.authority.permissions
    );
    const targetHierarchy = {
      organizationId: item.organizationId,
      regulationId: item.regulationId,
      departmentId: item.departmentId,
      batchId: item.batchId,
      yearId: item.yearId,
      sectionId: item.sectionId,
    };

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

    if (
      !canDownloadContentRecord({
        userId: user.id,
        uploaderId: item.uploaderId,
        allowDownload: item.allowDownload,
        roleName: memberCtx.roleName,
        authority: memberCtx.authority,
        target: targetHierarchy,
      })
    ) {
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
      downloadUrl: resolveDownloadUrl(item.fileUrl, 300, true),
      fileName: item.fileName,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
