import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { AppError } from "@/server/errors";

type DbClient = PrismaClient | Prisma.TransactionClient;

export const DEFAULT_YEAR_SEMESTERS = [
  { semesterNumber: 1, label: "Semester 1" },
  { semesterNumber: 2, label: "Semester 2" },
] as const;

export function formatSemesterLabel(semesterNumber?: number | null): string | null {
  if (semesterNumber === 1) return "Semester 1";
  if (semesterNumber === 2) return "Semester 2";
  return null;
}

/**
 * Ensures every Year has both Semester 1 and Semester 2 created idempotently.
 */
export async function ensureSemestersForYear(db: DbClient, yearId: string) {
  await db.semester.createMany({
    data: DEFAULT_YEAR_SEMESTERS.map((sem) => ({
      yearId,
      semesterNumber: sem.semesterNumber,
      label: sem.label,
    })),
    skipDuplicates: true,
  });

  return db.semester.findMany({
    where: { yearId },
    orderBy: { semesterNumber: "asc" },
  });
}

/**
 * Resolves the Semester row ID inside a section's Year for semesterNumber (1 or 2),
 * backfilling the Year's 2 default semesters automatically if missing.
 */
export async function resolveSectionSemesterId(
  db: DbClient,
  sectionId: string,
  semesterNumber: number
): Promise<string> {
  const section = await db.section.findUnique({
    where: { id: sectionId },
    select: { yearId: true },
  });
  if (!section) {
    throw new AppError(404, "Section not found.");
  }

  const semesters = await ensureSemestersForYear(db, section.yearId);
  const match = semesters.find((s) => s.semesterNumber === semesterNumber);
  if (!match) {
    throw new AppError(404, `Semester ${semesterNumber} not found for section.`);
  }
  return match.id;
}

/**
 * Resolves the Semester row ID when yearId or sectionId is known, or returns null
 * for org/department/batch resources that still store semesterNumber.
 */
export async function resolveHierarchySemesterId(
  db: DbClient,
  params: {
    yearId?: string | null;
    sectionId?: string | null;
    semesterNumber?: number | null;
  }
): Promise<string | null> {
  if (params.semesterNumber !== 1 && params.semesterNumber !== 2) {
    return null;
  }

  let targetYearId = params.yearId ?? null;
  if (!targetYearId && params.sectionId) {
    const sec = await db.section.findUnique({
      where: { id: params.sectionId },
      select: { yearId: true },
    });
    targetYearId = sec?.yearId ?? null;
  }
  if (!targetYearId) {
    return null;
  }

  const semesters = await ensureSemestersForYear(db, targetYearId);
  return (
    semesters.find((s) => s.semesterNumber === params.semesterNumber)?.id ?? null
  );
}

/**
 * Resolves both `semesterNumber` and `semesterId` for a content item or schedule,
 * inheriting from an attached subject when an explicit semester number is omitted.
 */
export async function resolveResourceSemester(
  db: DbClient,
  params: {
    organizationId: string;
    subjectId?: string | null;
    semesterNumber?: number | null;
    yearId?: string | null;
    sectionId?: string | null;
  }
): Promise<{ semesterNumber: number | null; semesterId: string | null }> {
  let effectiveNumber =
    params.semesterNumber === 1 || params.semesterNumber === 2
      ? params.semesterNumber
      : null;
  let effectiveSectionId = params.sectionId ?? null;

  if (effectiveNumber === null && params.subjectId) {
    const subject = await db.subject.findFirst({
      where: { id: params.subjectId, organizationId: params.organizationId },
      select: { semesterNumber: true, sectionId: true },
    });
    if (subject) {
      effectiveNumber = subject.semesterNumber;
      effectiveSectionId = effectiveSectionId ?? subject.sectionId;
    }
  }

  const semesterId = await resolveHierarchySemesterId(db, {
    yearId: params.yearId,
    sectionId: effectiveSectionId,
    semesterNumber: effectiveNumber,
  });

  return { semesterNumber: effectiveNumber, semesterId };
}
