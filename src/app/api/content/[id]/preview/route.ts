import { NextResponse } from "next/server";
import { extractPptxSlides } from "@/lib/pptx-preview";
import { isFacultyOrStaffRole } from "@/lib/rbac";
import {
  canMemberAccessContentItem,
  scopeProfileFromMemberCtx,
} from "@/lib/scope-filters";
import { getPrisma } from "@/lib/prisma";
import { AppError, handleApiError } from "@/server/errors";
import { requireAuthenticatedUser, requireOrgMember } from "@/server/rbac";
import { readStoredFileBuffer, resolveDownloadUrl } from "@/server/storage";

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
        target: {
          organizationId: item.organizationId,
          regulationId: item.regulationId,
          departmentId: item.departmentId,
          batchId: item.batchId,
          yearId: item.yearId,
          sectionId: item.sectionId,
        },
        userId: user.id,
        uploaderId: item.uploaderId,
        isFacultyOrStaff: isFaculty,
      })
    ) {
      throw new AppError(403, "This content belongs to another section.");
    }

    const lower = item.fileName.toLowerCase();
    const isPdf = item.mimeType.includes("pdf") || lower.endsWith(".pdf");
    const isImage = item.mimeType.startsWith("image/");
    const isPptx =
      lower.endsWith(".pptx") ||
      item.mimeType.includes("presentationml.presentation");

    if (isPdf) {
      return NextResponse.json({
        format: "pdf",
        fileName: item.fileName,
        previewUrl: resolveDownloadUrl(item.fileUrl),
      });
    }

    if (isImage) {
      return NextResponse.json({
        format: "image",
        fileName: item.fileName,
        previewUrl: resolveDownloadUrl(item.fileUrl),
      });
    }

    if (isPptx) {
      try {
        const buffer = await readStoredFileBuffer(item.fileUrl);
        const slides = extractPptxSlides(buffer);
        return NextResponse.json({
          format: "pptx",
          fileName: item.fileName,
          slides,
        });
      } catch (err) {
        return NextResponse.json({
          format: "binary",
          fileName: item.fileName,
          previewUrl: resolveDownloadUrl(item.fileUrl),
          message:
            err instanceof Error
              ? err.message
              : "Could not parse PPTX slide preview.",
        });
      }
    }

    return NextResponse.json({
      format: "binary",
      fileName: item.fileName,
      previewUrl: resolveDownloadUrl(item.fileUrl),
    });
  } catch (err) {
    return handleApiError(err);
  }
}
