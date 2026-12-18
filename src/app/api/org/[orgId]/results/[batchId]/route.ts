import { NextResponse } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import {
  applySubjectMappingsToRecords,
  dedupeParsedExamResultRows,
  enrichExamResultSubjectsWithCatalog,
  examResultBatchUpdateSchema,
  type ExamResultSubjectScore,
  type ParsedExamResultRow,
} from "@/lib/exam-results";
import { getPrisma } from "@/lib/prisma";
import { isValidOrgStorageUrl, validateContentUpload } from "@/lib/upload-rules";
import { parseOrgSettings } from "@/server/active-context";
import { AppError, handleApiError } from "@/server/errors";
import {
  assertStaffCanAccessResultBatch,
  EXAM_RESULT_BATCH_INCLUDE,
  getOrgSubjectCatalogForResults,
  serializeExamResultBatchForStaff,
} from "@/server/exam-results";
import {
  requireAuthenticatedUser,
  requireOrgMember,
  writeAuditLog,
} from "@/server/rbac";
import { resolveResourceSemester } from "@/server/semesters";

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
      where: {
        id: batchId,
        organizationId: orgId,
        archivedAt: null,
      },
      include: {
        ...EXAM_RESULT_BATCH_INCLUDE,
        records: {
          orderBy: { rollNumber: "asc" },
        },
      },
    });
    if (!batch) {
      throw new AppError(404, "Exam result batch not found.");
    }

    assertStaffCanAccessResultBatch({
      memberCtx,
      orgId,
      batch,
    });

    return NextResponse.json({
      batch: serializeExamResultBatchForStaff(batch, orgId),
      records: batch.records.map((rec) => ({
        id: rec.id,
        rollNumber: rec.rollNumber,
        studentName: rec.studentName,
        subjects: rec.subjects,
        totalMarks: rec.totalMarks,
        maxMarks: rec.maxMarks,
        percentage: rec.percentage,
        sgpa: rec.sgpa,
        cgpa: rec.cgpa,
        overallGrade: rec.overallGrade,
        overallStatus: rec.overallStatus,
        remarks: rec.remarks,
      })),
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ orgId: string; batchId: string }> }
) {
  try {
    const { orgId, batchId } = await context.params;
    const user = await requireAuthenticatedUser();
    const memberCtx = await requireOrgMember(user.id, orgId);
    const body = examResultBatchUpdateSchema.parse(await request.json());

    const prisma = getPrisma();
    const existing = await prisma.examResultBatch.findFirst({
      where: { id: batchId, organizationId: orgId, archivedAt: null },
      select: {
        id: true,
        regulationId: true,
        departmentId: true,
        batchId: true,
        yearId: true,
        sectionId: true,
        uploadedById: true,
        semesterNumber: true,
        semesterId: true,
      },
    });
    if (!existing) {
      throw new AppError(404, "Exam result batch not found.");
    }

    assertStaffCanAccessResultBatch({
      memberCtx,
      orgId,
      batch: existing,
      requireManagePermission: true,
    });

    let nextSemesterNumber = existing.semesterNumber;
    let nextSemesterId = existing.semesterId;
    if (body.semesterNumber !== undefined) {
      const resolved = await resolveResourceSemester(prisma, {
        organizationId: orgId,
        semesterNumber: body.semesterNumber,
        yearId: existing.yearId,
        sectionId: existing.sectionId,
      });
      nextSemesterNumber = resolved.semesterNumber;
      nextSemesterId = resolved.semesterId;
    }

    if (body.document) {
      if (!isValidOrgStorageUrl(orgId, body.document.fileUrl)) {
        throw new AppError(400, "Invalid uploaded document reference.");
      }
      const org = await prisma.organization.findUniqueOrThrow({
        where: { id: orgId },
        select: { settings: true },
      });
      const settings = parseOrgSettings(org.settings);
      const docCheck = validateContentUpload({
        contentType: "EXAM_RESULT_DOCUMENT",
        fileName: body.document.fileName,
        mimeType: body.document.mimeType,
        sizeBytes: body.document.fileSizeBytes,
        maxUploadMb: settings.maxUploadMb,
      });
      if (!docCheck.valid) {
        throw new AppError(400, docCheck.error);
      }
    }

    const effectiveSem =
      body.semesterNumber !== undefined
        ? body.semesterNumber
        : existing.semesterNumber;
    const catalog = await getOrgSubjectCatalogForResults({
      organizationId: orgId,
      departmentId: existing.departmentId ?? null,
      semesterNumber: effectiveSem,
    });

    const updated = await prisma.$transaction(async (tx) => {
      let nextSourceRecords: ParsedExamResultRow[] | null = null;
      if (body.records) {
        nextSourceRecords = body.records;
      } else if (body.subjectMappings && body.subjectMappings.length > 0) {
        const existingRecs = await tx.examResultRecord.findMany({
          where: { resultBatchId: existing.id },
          select: {
            rollNumber: true,
            studentName: true,
            subjects: true,
            totalMarks: true,
            maxMarks: true,
            percentage: true,
            sgpa: true,
            cgpa: true,
            overallGrade: true,
            overallStatus: true,
            remarks: true,
            rawData: true,
          },
        });

        nextSourceRecords = existingRecs.map((rec) => ({
          rollNumber: rec.rollNumber,
          studentName: rec.studentName,
          subjects: Array.isArray(rec.subjects)
            ? (rec.subjects as ExamResultSubjectScore[])
            : [],
          totalMarks: rec.totalMarks,
          maxMarks: rec.maxMarks,
          percentage: rec.percentage,
          sgpa: rec.sgpa,
          cgpa: rec.cgpa,
          overallGrade: rec.overallGrade,
          overallStatus: rec.overallStatus,
          remarks: rec.remarks,
          rawData:
            rec.rawData && typeof rec.rawData === "object" && !Array.isArray(rec.rawData)
              ? (rec.rawData as Record<string, string>)
              : undefined,
        }));
      }

      if (nextSourceRecords !== null) {
        const mappedRecords = body.subjectMappings?.length
          ? applySubjectMappingsToRecords(nextSourceRecords, body.subjectMappings)
          : nextSourceRecords;
        const enrichedRecords = enrichExamResultSubjectsWithCatalog(
          mappedRecords,
          catalog
        );
        const dedupedRecords = dedupeParsedExamResultRows(enrichedRecords);
        if (body.records && dedupedRecords.length === 0) {
          throw new AppError(
            400,
            "Include at least one valid roll-number result record."
          );
        }

        if (dedupedRecords.length > 0) {
          // Single-statement delete + createMany avoids concurrent pg client queries inside $transaction.
          await tx.examResultRecord.deleteMany({
            where: { resultBatchId: existing.id },
          });
          await tx.examResultRecord.createMany({
            data: dedupedRecords.map((row) => ({
              resultBatchId: existing.id,
              organizationId: orgId,
              rollNumber: row.rollNumber,
              studentName: row.studentName ?? null,
              subjects: row.subjects as unknown as Prisma.InputJsonValue,
              totalMarks: row.totalMarks ?? null,
              maxMarks: row.maxMarks ?? null,
              percentage: row.percentage ?? null,
              sgpa: row.sgpa ?? null,
              cgpa: row.cgpa ?? null,
              overallGrade: row.overallGrade ?? null,
              overallStatus: row.overallStatus ?? null,
              remarks: row.remarks ?? null,
              rawData: row.rawData
                ? (row.rawData as unknown as Prisma.InputJsonValue)
                : Prisma.DbNull,
            })),
          });
        }
      }

      return tx.examResultBatch.update({
        where: { id: existing.id },
        data: {
          ...(body.title !== undefined ? { title: body.title } : {}),
          ...(body.description !== undefined
            ? { description: body.description || null }
            : {}),
          ...(body.examType !== undefined ? { examType: body.examType } : {}),
          ...(body.semesterNumber !== undefined
            ? { semesterNumber: nextSemesterNumber, semesterId: nextSemesterId }
            : {}),
          ...(body.document
            ? {
                fileUrl: body.document.fileUrl,
                fileName: body.document.fileName,
                mimeType: body.document.mimeType,
                fileSizeBytes: body.document.fileSizeBytes,
              }
            : {}),
        },
        include: EXAM_RESULT_BATCH_INCLUDE,
      });
    });

    await writeAuditLog({
      organizationId: orgId,
      actorUserId: user.id,
      action: "EXAM_RESULT_BATCH_UPDATED",
      targetType: "ExamResultBatch",
      targetId: updated.id,
      metadata: {
        title: updated.title,
        recordCount: updated._count.records,
      },
    });

    return NextResponse.json({
      batch: serializeExamResultBatchForStaff(updated, orgId),
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ orgId: string; batchId: string }> }
) {
  try {
    const { orgId, batchId } = await context.params;
    const user = await requireAuthenticatedUser();
    const memberCtx = await requireOrgMember(user.id, orgId);

    const prisma = getPrisma();
    const existing = await prisma.examResultBatch.findFirst({
      where: { id: batchId, organizationId: orgId, archivedAt: null },
      select: {
        id: true,
        title: true,
        regulationId: true,
        departmentId: true,
        batchId: true,
        yearId: true,
        sectionId: true,
        uploadedById: true,
      },
    });
    if (!existing) {
      throw new AppError(404, "Exam result batch not found.");
    }

    assertStaffCanAccessResultBatch({
      memberCtx,
      orgId,
      batch: existing,
      requireManagePermission: true,
    });

    await prisma.examResultBatch.update({
      where: { id: existing.id },
      data: { archivedAt: new Date() },
    });

    await writeAuditLog({
      organizationId: orgId,
      actorUserId: user.id,
      action: "EXAM_RESULT_BATCH_ARCHIVED",
      targetType: "ExamResultBatch",
      targetId: existing.id,
      metadata: { title: existing.title },
    });

    return NextResponse.json({ archived: true });
  } catch (err) {
    return handleApiError(err);
  }
}
