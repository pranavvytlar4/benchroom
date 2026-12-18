import { NextResponse } from "next/server";
import { getPrisma } from "@/lib/prisma";
import { isValidOrgStorageUrl } from "@/lib/upload-rules";
import { AppError, handleApiError } from "@/server/errors";
import { assertStaffCanAccessResultBatch } from "@/server/exam-results";
import { requireAuthenticatedUser, requireOrgMember } from "@/server/rbac";
import { readStoredFileBuffer } from "@/server/storage";

export async function GET(
  _request: Request,
  context: { params: Promise<{ orgId: string; batchId: string }> }
) {
  try {
    const { orgId, batchId } = await context.params;
    const user = await requireAuthenticatedUser();
    const memberCtx = await requireOrgMember(user.id, orgId);

    const prisma = getPrisma();
    const batch = await prisma.examResultBatch.findFirst({
      where: { id: batchId, organizationId: orgId, archivedAt: null },
      select: {
        id: true,
        regulationId: true,
        departmentId: true,
        batchId: true,
        yearId: true,
        sectionId: true,
        uploadedById: true,
        fileUrl: true,
        fileName: true,
        mimeType: true,
      },
    });
    if (!batch) {
      throw new AppError(404, "Exam result document not found.");
    }

    assertStaffCanAccessResultBatch({
      memberCtx,
      orgId,
      batch,
    });

    if (!isValidOrgStorageUrl(orgId, batch.fileUrl)) {
      throw new AppError(404, "Stored document reference is unavailable.");
    }

    const buffer = await readStoredFileBuffer(batch.fileUrl);
    const safeName = batch.fileName.replace(/["\\\r\n]/g, "_");

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": batch.mimeType || "application/octet-stream",
        "Content-Disposition": `attachment; filename="${safeName}"; filename*=UTF-8''${encodeURIComponent(safeName)}`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
