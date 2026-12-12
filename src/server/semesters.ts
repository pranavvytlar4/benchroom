import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { getDefaultSemestersForYear } from "@/lib/semesters";
import { AppError } from "@/server/errors";

export { formatSemesterLabel, getDefaultSemestersForYear } from "@/lib/semesters";

type DbClient = PrismaClient | Prisma.TransactionClient;

/**
 * Ensures every Year has its 2 semesters created idempotently
 * (Year 1 -> Sem 1 & 2, Year 2 -> Sem 3 & 4, Year 3 -> Sem 5 & 6, Year 4 -> Sem 7 & 8).
 */
export async function ensureSemestersForYear(
  db: DbClient,
  yearId: string,
  yearNumber?: number
) {
  let effectiveYearNumber = yearNumber;
  if (effectiveYearNumber === undefined) {
    const yearRow = await db.year.findUnique({
      where: { id: yearId },
      select: { yearNumber: true },
    });
    effectiveYearNumber = yearRow?.yearNumber ?? 1;
  }

  const defaults = getDefaultSemestersForYear(effectiveYearNumber);

  await db.semester.createMany({
    data: defaults.map((sem) => ({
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
 * Resolves the matching Semester row ID inside a section's Year for `semesterNumber` (1-12),
 * auto-creating the Year's 2 default semesters if missing, or returns null when using a cross-year semester.
 */
export async function resolveSectionSemesterId(
  db: DbClient,
  sectionId: string,
  semesterNumber: number
): Promise<string | null> {
  const section = await db.section.findUnique({
    where: { id: sectionId },
    select: {
      yearId: true,
      year: { select: { yearNumber: true } },
    },
  });
  if (!section) {
    throw new AppError(404, "Section not found.");
  }

  const semesters = await ensureSemestersForYear(
    db,
    section.yearId,
    section.year.yearNumber
  );
  return semesters.find((s) => s.semesterNumber === semesterNumber)?.id ?? null;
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
  if (
    typeof params.semesterNumber !== "number" ||
    !Number.isInteger(params.semesterNumber) ||
    params.semesterNumber < 1 ||
    params.semesterNumber > 12
  ) {
    return null;
  }

  let targetYearId = params.yearId ?? null;
  let targetYearNumber: number | undefined;
  if (!targetYearId && params.sectionId) {
    const sec = await db.section.findUnique({
      where: { id: params.sectionId },
      select: { yearId: true, year: { select: { yearNumber: true } } },
    });
    targetYearId = sec?.yearId ?? null;
    targetYearNumber = sec?.year.yearNumber;
  }
  if (!targetYearId) {
    return null;
  }

  const semesters = await ensureSemestersForYear(
    db,
    targetYearId,
    targetYearNumber
  );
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
    typeof params.semesterNumber === "number" &&
    Number.isInteger(params.semesterNumber) &&
    params.semesterNumber >= 1 &&
    params.semesterNumber <= 12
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
