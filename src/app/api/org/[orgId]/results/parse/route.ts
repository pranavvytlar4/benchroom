import { NextResponse } from "next/server";
import { z } from "zod";
import {
  canViewUploadedExamResultDocuments,
  enrichExamResultSubjectsWithCatalog,
  parseExamResultPlainText,
} from "@/lib/exam-results";
import { checkRateLimit } from "@/lib/rate-limit";
import { getFileExtension, isValidOrgStorageUrl } from "@/lib/upload-rules";
import { AppError, handleApiError } from "@/server/errors";
import { parseExamResultFileBuffer } from "@/server/exam-result-parser";
import { getOrgSubjectCatalogForResults } from "@/server/exam-results";
import { requireAuthenticatedUser, requireOrgMember } from "@/server/rbac";
import { readStoredFileBuffer, scanBufferForMalware } from "@/server/storage";

const parseRequestSchema = z
  .object({
    fileUrl: z.string().trim().max(600).optional(),
    fileName: z.string().trim().max(200).optional(),
    rawText: z.string().max(500_000).optional(),
    departmentId: z.string().trim().max(100).nullable().optional(),
    semesterNumber: z.coerce.number().int().min(1).max(12).nullable().optional(),
  })
  .refine(
    (data) => Boolean((data.fileUrl && data.fileName) || data.rawText?.trim()),
    { message: "Provide either an uploaded file or pasted text to parse." }
  );

export async function POST(
  request: Request,
  context: { params: Promise<{ orgId: string }> }
) {
  try {
    const { orgId } = await context.params;
    const user = await requireAuthenticatedUser();
    const memberCtx = await requireOrgMember(user.id, orgId);

    if (
      !canViewUploadedExamResultDocuments(
        memberCtx.roleName,
        memberCtx.authority
      )
    ) {
      throw new AppError(
        403,
        "Only authorized faculty and staff can upload or parse exam result documents."
      );
    }

    const rate = checkRateLimit(`exam-result-parse:${user.id}:${orgId}`, 30, 60_000);
    if (!rate.allowed) {
      throw new AppError(
        429,
        `Too many parse attempts. Retry in ${rate.retryAfterSeconds}s.`
      );
    }

    const contentType = request.headers.get("content-type") ?? "";
    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const fileEntry = formData.get("file");
      if (!(fileEntry instanceof File)) {
        throw new AppError(400, "Please attach an exam result file to parse.");
      }

      const rawDept = formData.get("departmentId");
      const rawSem = formData.get("semesterNumber");
      const departmentId =
        typeof rawDept === "string" && rawDept.trim() ? rawDept.trim() : null;
      const semesterNumber =
        typeof rawSem === "string" && /^\d+$/.test(rawSem.trim())
          ? Number.parseInt(rawSem.trim(), 10)
          : null;

      const ext = getFileExtension(fileEntry.name);
      if (!["pdf", "xlsx", "csv", "docx", "txt"].includes(ext)) {
        throw new AppError(
          400,
          `Unsupported exam result format (.${ext || "unknown"}). Allowed: pdf, xlsx, csv, docx, txt.`
        );
      }

      const buffer = Buffer.from(await fileEntry.arrayBuffer());
      const malwareCheck = await scanBufferForMalware(buffer);
      if (!malwareCheck.clean) {
        throw new AppError(
          400,
          malwareCheck.reason || "Uploaded file failed safety scan."
        );
      }

      const catalog = await getOrgSubjectCatalogForResults({
        organizationId: orgId,
        departmentId,
        semesterNumber,
      });

      const parsed = await parseExamResultFileBuffer({
        fileName: fileEntry.name,
        buffer,
      });

      return NextResponse.json({
        ...parsed,
        records: enrichExamResultSubjectsWithCatalog(parsed.records, catalog),
      });
    }

    const body = parseRequestSchema.parse(await request.json());
    const catalog = await getOrgSubjectCatalogForResults({
      organizationId: orgId,
      departmentId: body.departmentId ?? null,
      semesterNumber: body.semesterNumber ?? null,
    });

    if (body.rawText?.trim() && !body.fileUrl) {
      const result = parseExamResultPlainText(body.rawText);
      return NextResponse.json({
        ...result,
        records: enrichExamResultSubjectsWithCatalog(result.records, catalog),
      });
    }

    if (!body.fileUrl || !body.fileName) {
      throw new AppError(400, "Uploaded file reference and name are required.");
    }

    if (!isValidOrgStorageUrl(orgId, body.fileUrl)) {
      throw new AppError(400, "Invalid uploaded file reference for this organization.");
    }

    const ext = getFileExtension(body.fileName);
    if (!["pdf", "xlsx", "csv", "docx", "txt"].includes(ext)) {
      throw new AppError(
        400,
        `Unsupported exam result format (.${ext || "unknown"}). Allowed: pdf, xlsx, csv, docx, txt.`
      );
    }

    const buffer = await readStoredFileBuffer(body.fileUrl);
    const malwareCheck = await scanBufferForMalware(buffer);
    if (!malwareCheck.clean) {
      throw new AppError(400, malwareCheck.reason || "Uploaded file failed safety scan.");
    }

    const parsed = await parseExamResultFileBuffer({
      fileName: body.fileName,
      buffer,
    });

    return NextResponse.json({
      ...parsed,
      records: enrichExamResultSubjectsWithCatalog(parsed.records, catalog),
    });
  } catch (err) {
    return handleApiError(err);
  }
}
