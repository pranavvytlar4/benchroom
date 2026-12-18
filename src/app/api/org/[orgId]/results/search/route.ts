import { NextResponse } from "next/server";
import { getPrisma } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/rate-limit";
import { parseSemesterQueryParam } from "@/lib/semesters";
import { normalizeRollNumber } from "@/lib/validators";
import { AppError, handleApiError } from "@/server/errors";
import { requireAuthenticatedUser, requireOrgMember } from "@/server/rbac";

const VALID_EXAM_TYPES = new Set([
  "SEMESTER",
  "MID_1",
  "MID_2",
  "INTERNAL",
  "LAB",
  "SUPPLEMENTARY",
]);

export async function GET(
  request: Request,
  context: { params: Promise<{ orgId: string }> }
) {
  try {
    const { orgId } = await context.params;
    const user = await requireAuthenticatedUser();
    await requireOrgMember(user.id, orgId);

    const rate = checkRateLimit(`exam-result-search:${user.id}:${orgId}`, 60, 60_000);
    if (!rate.allowed) {
      throw new AppError(
        429,
        `Too many result searches. Retry in ${rate.retryAfterSeconds}s.`
      );
    }

    const url = new URL(request.url);
    const rawRoll = url.searchParams.get("rollNumber") ?? "";
    const rollNumber = normalizeRollNumber(rawRoll);
    if (rollNumber.length < 3) {
      throw new AppError(
        400,
        "Enter at least 3 characters of your Roll Number to search exam results."
      );
    }

    const regulationId = url.searchParams.get("regulationId")?.trim() || null;
    const departmentId = url.searchParams.get("departmentId")?.trim() || null;
    const batchId = url.searchParams.get("batchId")?.trim() || null;
    const yearId = url.searchParams.get("yearId")?.trim() || null;
    const sectionId = url.searchParams.get("sectionId")?.trim() || null;
    const rawYearNumber = url.searchParams.get("yearNumber")?.trim() || "";
    const parsedYearNumber = /^\d+$/.test(rawYearNumber)
      ? Number.parseInt(rawYearNumber, 10)
      : null;
    const semesterNumber = parseSemesterQueryParam(
      url.searchParams.get("semesterNumber")
    );
    const rawExamType = url.searchParams.get("examType")?.trim() || null;
    const examType =
      rawExamType && VALID_EXAM_TYPES.has(rawExamType)
        ? (rawExamType as
            | "SEMESTER"
            | "MID_1"
            | "MID_2"
            | "INTERNAL"
            | "LAB"
            | "SUPPLEMENTARY")
        : null;

    const prisma = getPrisma();
    const records = await prisma.examResultRecord.findMany({
      where: {
        organizationId: orgId,
        rollNumber,
        resultBatch: {
          archivedAt: null,
          ...(regulationId ? { regulationId } : {}),
          ...(departmentId ? { departmentId } : {}),
          ...(batchId ? { batchId } : {}),
          ...(yearId
            ? { yearId }
            : parsedYearNumber !== null
              ? { year: { yearNumber: parsedYearNumber } }
              : {}),
          ...(sectionId ? { sectionId } : {}),
          ...(semesterNumber !== null ? { semesterNumber } : {}),
          ...(examType ? { examType } : {}),
        },
      },
      orderBy: [{ resultBatch: { createdAt: "desc" } }],
      select: {
        id: true,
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
        createdAt: true,
        // Intentionally omit document fileUrl/fileName/uploadedBy for student privacy
        resultBatch: {
          select: {
            id: true,
            title: true,
            description: true,
            examType: true,
            semesterNumber: true,
            createdAt: true,
            regulation: { select: { id: true, name: true } },
            department: { select: { id: true, code: true, name: true } },
            batch: { select: { id: true, name: true } },
            year: { select: { id: true, yearNumber: true, label: true } },
            semester: { select: { id: true, semesterNumber: true, label: true } },
            section: { select: { id: true, name: true } },
          },
        },
      },
      take: 40,
    });

    return NextResponse.json({
      rollNumber,
      results: records,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
