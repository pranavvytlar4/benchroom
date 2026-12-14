import { NextResponse } from "next/server";
import { extractPptxSlides } from "@/lib/pptx-preview";
import { parseScheduleData } from "@/lib/schedule-document";
import {
  canAccessScopedResource,
  scopeProfileFromMemberCtx,
} from "@/lib/scope-filters";
import { getPrisma } from "@/lib/prisma";
import { AppError, handleApiError } from "@/server/errors";
import { requireAuthenticatedUser, requireOrgMember } from "@/server/rbac";
import { readStoredFileBuffer, resolveDownloadUrl } from "@/server/storage";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const url = new URL(request.url);
    const wantsDownload = url.searchParams.get("download") === "1";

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
      throw new AppError(
        403,
        "This schedule belongs to another section or department."
      );
    }

    const { document } = parseScheduleData(schedule.data);
    if (!document) {
      throw new AppError(404, "No document attached to this schedule.");
    }

    const downloadUrl = resolveDownloadUrl(document.fileUrl, 300, true);
    if (wantsDownload) {
      return NextResponse.json({
        downloadUrl,
        fileName: document.fileName,
      });
    }

    const previewUrl = resolveDownloadUrl(document.fileUrl);
    const lower = document.fileName.toLowerCase();
    const isPdf = document.mimeType.includes("pdf") || lower.endsWith(".pdf");
    const isImage =
      document.mimeType.startsWith("image/") ||
      lower.endsWith(".png") ||
      lower.endsWith(".jpg") ||
      lower.endsWith(".jpeg") ||
      lower.endsWith(".webp");
    const isPptx =
      lower.endsWith(".pptx") ||
      document.mimeType.includes("presentationml.presentation");

    if (isPdf) {
      return NextResponse.json({
        format: "pdf",
        fileName: document.fileName,
        mimeType: document.mimeType,
        previewUrl,
        downloadUrl,
      });
    }

    if (isImage) {
      return NextResponse.json({
        format: "image",
        fileName: document.fileName,
        mimeType: document.mimeType,
        previewUrl,
        downloadUrl,
      });
    }

    if (isPptx) {
      try {
        const buffer = await readStoredFileBuffer(document.fileUrl);
        const slides = extractPptxSlides(buffer);
        return NextResponse.json({
          format: "pptx",
          fileName: document.fileName,
          mimeType: document.mimeType,
          previewUrl,
          downloadUrl,
          slides,
        });
      } catch (err) {
        return NextResponse.json({
          format: "binary",
          fileName: document.fileName,
          mimeType: document.mimeType,
          previewUrl,
          downloadUrl,
          message:
            err instanceof Error
              ? err.message
              : "Could not preview PPTX slides.",
        });
      }
    }

    return NextResponse.json({
      format: "binary",
      fileName: document.fileName,
      mimeType: document.mimeType,
      previewUrl,
      downloadUrl,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
