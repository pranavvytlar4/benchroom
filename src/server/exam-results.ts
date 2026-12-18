import { Prisma } from "@/generated/prisma/client";
import {
  canUploadExamResultDocuments,
  canViewUploadedExamResultDocuments,
  dedupeParsedExamResultRows,
  type OrgSubjectCatalogEntry,
  type ParsedExamResultRow,
} from "@/lib/exam-results";
import { getPrisma } from "@/lib/prisma";
import {
  canAccessScopedResource,
  scopeProfileFromMemberCtx,
  type ScopedTargetHierarchy,
} from "@/lib/scope-filters";
import { AppError } from "@/server/errors";
import type { ResolvedMemberContext } from "@/server/rbac";

export const EXAM_RESULT_BATCH_INCLUDE = {
  regulation: { select: { id: true, name: true } },
  department: { select: { id: true, code: true, name: true } },
  batch: { select: { id: true, name: true } },
  year: { select: { id: true, yearNumber: true, label: true } },
  semester: { select: { id: true, semesterNumber: true, label: true } },
  section: { select: { id: true, name: true } },
  uploadedBy: { select: { id: true, name: true, email: true, username: true } },
  _count: { select: { records: true } },
} as const;

export type ExamResultBatchSummaryRow = Prisma.ExamResultBatchGetPayload<{
  include: typeof EXAM_RESULT_BATCH_INCLUDE;
}>;

export function getBatchTargetHierarchy(
  orgId: string,
  batch: {
    regulationId: string | null;
    departmentId: string | null;
    batchId: string | null;
    yearId: string | null;
    sectionId: string | null;
  }
): ScopedTargetHierarchy {
  return {
    organizationId: orgId,
    regulationId: batch.regulationId,
    departmentId: batch.departmentId,
    batchId: batch.batchId,
    yearId: batch.yearId,
    sectionId: batch.sectionId,
  };
}

export function serializeExamResultBatchForStaff(
  batch: ExamResultBatchSummaryRow,
  orgId: string
) {
  return {
    id: batch.id,
    organizationId: batch.organizationId,
    regulationId: batch.regulationId,
    departmentId: batch.departmentId,
    batchId: batch.batchId,
    yearId: batch.yearId,
    semesterId: batch.semesterId,
    semesterNumber: batch.semesterNumber,
    sectionId: batch.sectionId,
    examType: batch.examType,
    title: batch.title,
    description: batch.description,
    fileName: batch.fileName,
    mimeType: batch.mimeType,
    fileSizeBytes: batch.fileSizeBytes,
    createdAt: batch.createdAt,
    updatedAt: batch.updatedAt,
    regulation: batch.regulation,
    department: batch.department,
    batch: batch.batch,
    year: batch.year,
    semester: batch.semester,
    section: batch.section,
    uploadedBy: batch.uploadedBy,
    recordCount: batch._count.records,
    downloadUrl: `/api/org/${orgId}/results/${batch.id}/download`,
  };
}

export function assertStaffCanAccessResultBatch(params: {
  memberCtx: ResolvedMemberContext;
  orgId: string;
  batch: {
    regulationId: string | null;
    departmentId: string | null;
    batchId: string | null;
    yearId: string | null;
    sectionId: string | null;
    uploadedById: string;
  };
  requireManagePermission?: boolean;
}) {
  if (
    !canViewUploadedExamResultDocuments(
      params.memberCtx.roleName,
      params.memberCtx.authority
    )
  ) {
    throw new AppError(
      403,
      "Students and CRs cannot view or download uploaded exam result documents. Use Roll Number search instead."
    );
  }

  const target = getBatchTargetHierarchy(params.orgId, params.batch);
  if (params.requireManagePermission) {
    if (
      !canUploadExamResultDocuments(
        params.memberCtx.roleName,
        params.memberCtx.authority,
        target
      )
    ) {
      throw new AppError(
        403,
        "You do not have permission to manage exam result documents in this scope."
      );
    }
    return;
  }

  const scope = scopeProfileFromMemberCtx(params.memberCtx);
  if (!canAccessScopedResource(scope, target)) {
    throw new AppError(
      403,
      "This exam result document is outside your assigned department or section scope."
    );
  }
}

export function toExamResultRecordCreateInputs(
  organizationId: string,
  rows: ParsedExamResultRow[]
): Prisma.ExamResultRecordCreateWithoutResultBatchInput[] {
  return dedupeParsedExamResultRows(rows).map((row) => ({
    organization: { connect: { id: organizationId } },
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
      : Prisma.JsonNull,
  }));
}

export async function getOrgSubjectCatalogForResults(params: {
  organizationId: string;
  departmentId?: string | null;
  semesterNumber?: number | null;
}): Promise<OrgSubjectCatalogEntry[]> {
  const prisma = getPrisma();
  const rows = await prisma.subject.findMany({
    where: {
      organizationId: params.organizationId,
      archivedAt: null,
      ...(params.departmentId
        ? {
            section: {
              year: {
                batch: {
                  departmentId: params.departmentId,
                },
              },
            },
          }
        : {}),
      ...(typeof params.semesterNumber === "number"
        ? { semesterNumber: params.semesterNumber }
        : {}),
    },
    select: {
      code: true,
      name: true,
      semesterNumber: true,
      section: {
        select: {
          year: {
            select: {
              batch: {
                select: {
                  departmentId: true,
                },
              },
            },
          },
        },
      },
    },
    orderBy: [{ semesterNumber: "asc" }, { code: "asc" }, { name: "asc" }],
  });

  const deduped = new Map<string, OrgSubjectCatalogEntry>();
  for (const row of rows) {
    const deptId = row.section?.year?.batch?.departmentId ?? null;
    const key = `${deptId ?? ""}|${row.semesterNumber}|${(row.code ?? "").toUpperCase()}|${row.name.toLowerCase()}`;
    if (!deduped.has(key)) {
      deduped.set(key, {
        code: row.code,
        name: row.name,
        semesterNumber: row.semesterNumber,
        departmentId: deptId,
      });
    }
  }
  return Array.from(deduped.values());
}
