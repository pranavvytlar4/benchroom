import { NextResponse } from "next/server";
import { z } from "zod";
import { getPrisma } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/rate-limit";
import { validateContentUpload } from "@/lib/upload-rules";
import { parseOrgSettings } from "@/server/active-context";
import { AppError, handleApiError } from "@/server/errors";
import {
  requireAuthenticatedUser,
  requireScopedPermission,
  resolveNodeHierarchy,
} from "@/server/rbac";
import {
  buildStorageObjectKey,
  createPresignedUploadTarget,
} from "@/server/storage";

const presignSchema = z.object({
  contentType: z.enum(["NOTE", "DOCUMENT", "PPT"]),
  fileName: z.string().trim().min(1).max(200),
  mimeType: z.string().trim().max(150).default("application/octet-stream"),
  sizeBytes: z.coerce.number().int().positive(),
  nodeLevel: z
    .enum(["ORG", "REGULATION", "DEPARTMENT", "BATCH", "YEAR", "SECTION"])
    .default("SECTION"),
  nodeId: z.string().nullable().optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ orgId: string }> }
) {
  try {
    const { orgId } = await context.params;
    const user = await requireAuthenticatedUser();

    const rate = checkRateLimit(`upload-presign:${user.id}`, 40, 60_000);
    if (!rate.allowed) {
      throw new AppError(
        429,
        `Upload rate limit reached. Retry in ${rate.retryAfterSeconds}s.`
      );
    }

    const body = presignSchema.parse(await request.json());
    const hierarchy = await resolveNodeHierarchy(
      orgId,
      body.nodeLevel,
      body.nodeId
    );
    await requireScopedPermission(user.id, orgId, "UPLOAD_CONTENT", hierarchy);

    const prisma = getPrisma();
    const org = await prisma.organization.findUniqueOrThrow({
      where: { id: orgId },
      select: { settings: true },
    });
    const settings = parseOrgSettings(org.settings);

    const validation = validateContentUpload({
      contentType: body.contentType,
      fileName: body.fileName,
      mimeType: body.mimeType,
      sizeBytes: body.sizeBytes,
      maxUploadMb: settings.maxUploadMb,
    });
    if (!validation.valid) {
      throw new AppError(400, validation.error);
    }

    const objectKey = buildStorageObjectKey(orgId, body.fileName);
    const target = createPresignedUploadTarget({
      objectKey,
      mimeType: body.mimeType,
    });

    return NextResponse.json(target);
  } catch (err) {
    return handleApiError(err);
  }
}
