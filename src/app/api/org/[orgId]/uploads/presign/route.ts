import { NextResponse } from "next/server";
import { z } from "zod";
import { getPrisma } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  canSubmitPptRecord,
  hasScopedPermission,
  isFacultyOrStaffRole,
} from "@/lib/rbac";
import { validateContentUpload } from "@/lib/upload-rules";
import { parseOrgSettings } from "@/server/active-context";
import { AppError, handleApiError } from "@/server/errors";
import {
  requireAuthenticatedUser,
  requireOrgMember,
  resolveNodeHierarchy,
} from "@/server/rbac";
import {
  buildStorageObjectKey,
  createPresignedUploadTarget,
} from "@/server/storage";

const presignSchema = z.object({
  contentType: z.enum([
    "NOTE",
    "DOCUMENT",
    "PPT",
    "PROJECT_FILE",
    "PROJECT_PPT",
    "PROJECT_REPORT",
    "SCHEDULE_DOCUMENT",
    "EXAM_RESULT_DOCUMENT",
    "ORG_LOGO",
    "ORG_BANNER",
  ]),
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
    const isOrgBranding =
      body.contentType === "ORG_LOGO" || body.contentType === "ORG_BANNER";
    const hierarchy = isOrgBranding
      ? { organizationId: orgId }
      : await resolveNodeHierarchy(orgId, body.nodeLevel, body.nodeId);
    const memberCtx = await requireOrgMember(user.id, orgId);
    const isFaculty = isFacultyOrStaffRole(
      memberCtx.roleName,
      memberCtx.authority.permissions
    );
    if (
      !isOrgBranding &&
      !isFaculty &&
      (body.nodeLevel !== "SECTION" || !hierarchy.sectionId)
    ) {
      throw new AppError(
        403,
        "Students can only upload files within their assigned section."
      );
    }
    const allowed = isOrgBranding
      ? hasScopedPermission(memberCtx.authority, "MANAGE_ROLES", {
          organizationId: orgId,
        })
      : body.contentType === "SCHEDULE_DOCUMENT"
        ? isFaculty &&
          hasScopedPermission(memberCtx.authority, "MANAGE_SCHEDULES", hierarchy)
        : body.contentType === "EXAM_RESULT_DOCUMENT"
          ? isFaculty &&
            (hasScopedPermission(
              memberCtx.authority,
              "UPLOAD_CONTENT",
              hierarchy
            ) ||
              hasScopedPermission(
                memberCtx.authority,
                "MANAGE_SCHEDULES",
                hierarchy
              ))
          : body.contentType === "PPT" ||
              body.contentType === "PROJECT_FILE" ||
              body.contentType === "PROJECT_PPT" ||
              body.contentType === "PROJECT_REPORT"
            ? canSubmitPptRecord(memberCtx.authority, hierarchy)
            : hasScopedPermission(memberCtx.authority, "UPLOAD_CONTENT", hierarchy);

    if (!allowed) {
      throw new AppError(
        403,
        isOrgBranding
          ? "Only organization admins can upload organization logo or banner assets."
          : body.contentType === "SCHEDULE_DOCUMENT"
            ? "Only faculty can upload schedule documents in this scope."
            : body.contentType === "EXAM_RESULT_DOCUMENT"
              ? "Only authorized faculty can upload exam result documents in this scope."
              : "You do not have permission to upload files in this scope."
      );
    }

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
