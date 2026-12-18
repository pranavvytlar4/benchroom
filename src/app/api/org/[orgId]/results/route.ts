import { NextResponse } from "next/server";
import {
  canUploadExamResultDocuments,
  canViewUploadedExamResultDocuments,
  enrichExamResultSubjectsWithCatalog,
  examResultBatchCreateSchema,
} from "@/lib/exam-results";
import { getPrisma } from "@/lib/prisma";
import {
  buildHierarchicalResourceWhere,
  scopeProfileFromMemberCtx,
} from "@/lib/scope-filters";
import { parseSemesterQueryParam } from "@/lib/semesters";
import { isValidOrgStorageUrl, validateContentUpload } from "@/lib/upload-rules";
import { parseOrgSettings } from "@/server/active-context";
import { AppError, handleApiError } from "@/server/errors";
import {
  EXAM_RESULT_BATCH_INCLUDE,
  getOrgSubjectCatalogForResults,
  serializeExamResultBatchForStaff,
  toExamResultRecordCreateInputs,
} from "@/server/exam-results";
import {
  requireAuthenticatedUser,
  requireOrgMember,
  resolveNodeHierarchy,
  writeAuditLog,
} from "@/server/rbac";
import { resolveResourceSemester } from "@/server/semesters";

export async function GET(
  request: Request,
  context: { params: Promise<{ orgId: string }> }
) {
  try {
    const { orgId } = await context.params;
    const user = await requireAuthenticatedUser();
    const memberCtx = await requireOrgMember(user.id, orgId);

    // Privacy barrier: students & CRs cannot list uploaded exam result documents.
    if (
      !canViewUploadedExamResultDocuments(
        memberCtx.roleName,
        memberCtx.authority
      )
    ) {
      throw new AppError(
        403,
        "Students and CRs cannot view uploaded exam result documents. Use Roll Number search instead."
      );
    }

    const url = new URL(request.url);
    const regulationId = url.searchParams.get("regulationId")?.trim() || null;
    const departmentId = url.searchParams.get("departmentId")?.trim() || null;
    const batchId = url.searchParams.get("batchId")?.trim() || null;
    const yearId = url.searchParams.get("yearId")?.trim() || null;
    const sectionId = url.searchParams.get("sectionId")?.trim() || null;
    const semesterNumber = parseSemesterQueryParam(
      url.searchParams.get("semesterNumber")
    );
    const examType = url.searchParams.get("examType")?.trim() || null;

    const scope = scopeProfileFromMemberCtx(memberCtx);
    const prisma = getPrisma();

    const batches = await prisma.examResultBatch.findMany({
      where: {
        AND: [
          buildHierarchicalResourceWhere(scope),
          { archivedAt: null },
          ...(regulationId ? [{ regulationId }] : []),
          ...(departmentId ? [{ departmentId }] : []),
          ...(batchId ? [{ batchId }] : []),
          ...(yearId ? [{ yearId }] : []),
          ...(sectionId ? [{ sectionId }] : []),
          ...(semesterNumber !== null ? [{ semesterNumber }] : []),
          ...(examType
            ? [
                {
                  examType: examType as
                    | "SEMESTER"
                    | "MID_1"
                    | "MID_2"
                    | "INTERNAL"
                    | "LAB"
                    | "SUPPLEMENTARY",
                },
              ]
            : []),
        ],
      },
      orderBy: [{ createdAt: "desc" }],
      include: EXAM_RESULT_BATCH_INCLUDE,
      take: 100,
    });

    return NextResponse.json({
      batches: batches.map((batch) =>
        serializeExamResultBatchForStaff(batch, orgId)
      ),
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ orgId: string }> }
) {
  try {
    const { orgId } = await context.params;
    const user = await requireAuthenticatedUser();
    const body = examResultBatchCreateSchema.parse(await request.json());

    const hierarchy = await resolveNodeHierarchy(
      orgId,
      body.nodeLevel,
      body.nodeId
    );
    const memberCtx = await requireOrgMember(user.id, orgId);

    if (
      !canUploadExamResultDocuments(
        memberCtx.roleName,
        memberCtx.authority,
        hierarchy
      )
    ) {
      throw new AppError(
        403,
        "Only authorized faculty, coordinators, HODs, or Admins within scope can publish exam results."
      );
    }

    if (!isValidOrgStorageUrl(orgId, body.document.fileUrl)) {
      throw new AppError(400, "Invalid uploaded document reference.");
    }

    const prisma = getPrisma();
    const org = await prisma.organization.findUniqueOrThrow({
      where: { id: orgId },
      select: { settings: true },
    });
    const settings = parseOrgSettings(org.settings);
    const uploadValidation = validateContentUpload({
      contentType: "EXAM_RESULT_DOCUMENT",
      fileName: body.document.fileName,
      mimeType: body.document.mimeType,
      sizeBytes: body.document.fileSizeBytes,
      maxUploadMb: settings.maxUploadMb,
    });
    if (!uploadValidation.valid) {
      throw new AppError(400, uploadValidation.error);
    }

    const { semesterNumber, semesterId } = await resolveResourceSemester(
      prisma,
      {
        organizationId: orgId,
        semesterNumber: body.semesterNumber ?? null,
        yearId: hierarchy.yearId,
        sectionId: hierarchy.sectionId,
      }
    );

    const catalog = await getOrgSubjectCatalogForResults({
      organizationId: orgId,
      departmentId: hierarchy.departmentId ?? null,
      semesterNumber,
    });
    const enrichedRecords = enrichExamResultSubjectsWithCatalog(
      body.records,
      catalog
    );
    const recordInputs = toExamResultRecordCreateInputs(orgId, enrichedRecords);
    if (recordInputs.length === 0) {
      throw new AppError(
        400,
        "At least one valid roll-number result record is required."
      );
    }

    const created = await prisma.examResultBatch.create({
      data: {
        organizationId: orgId,
        regulationId: hierarchy.regulationId ?? null,
        departmentId: hierarchy.departmentId ?? null,
        batchId: hierarchy.batchId ?? null,
        yearId: hierarchy.yearId ?? null,
        semesterId,
        semesterNumber,
        sectionId: hierarchy.sectionId ?? null,
        examType: body.examType,
        title: body.title,
        description: body.description || null,
        fileUrl: body.document.fileUrl,
        fileName: body.document.fileName,
        mimeType: body.document.mimeType,
        fileSizeBytes: body.document.fileSizeBytes,
        uploadedById: user.id,
        records: {
          create: recordInputs,
        },
      },
      include: EXAM_RESULT_BATCH_INCLUDE,
    });

    await writeAuditLog({
      organizationId: orgId,
      actorUserId: user.id,
      action: "EXAM_RESULT_BATCH_PUBLISHED",
      targetType: "ExamResultBatch",
      targetId: created.id,
      metadata: {
        title: created.title,
        examType: created.examType,
        semesterNumber: created.semesterNumber,
        recordCount: created._count.records,
        fileName: created.fileName,
      },
    });

    return NextResponse.json(
      { batch: serializeExamResultBatchForStaff(created, orgId) },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
