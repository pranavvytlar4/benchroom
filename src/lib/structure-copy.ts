export type StructureCopySourceType =
  | "REGULATION"
  | "DEPARTMENT"
  | "BATCH"
  | "YEAR"
  | "SEMESTER"
  | "SECTION";

export type StructureCopyTargetType =
  | "ORGANIZATION"
  | "REGULATION"
  | "DEPARTMENT"
  | "BATCH"
  | "YEAR"
  | "SEMESTER"
  | "SECTION";

export interface SemesterDescriptor {
  id: string;
  semesterNumber: number;
  label: string;
}

/**
 * Resolves which target Semester corresponds to a source subject's semesterNumber.
 * Prefers an exact semesterNumber match in the target Year (e.g. 1 year -> 1 year),
 * and falls back to the matching within-year slot (e.g. Sem 1 -> Sem 3 in 2 year).
 */
export function resolveMappedSemester(
  sourceSemesterNumber: number,
  sourceYearSemesters: readonly Pick<SemesterDescriptor, "semesterNumber">[],
  targetYearSemesters: readonly SemesterDescriptor[]
): SemesterDescriptor | null {
  if (targetYearSemesters.length === 0) return null;

  const exact = targetYearSemesters.find(
    (s) => s.semesterNumber === sourceSemesterNumber
  );
  if (exact) return exact;

  const sortedSource = [...sourceYearSemesters].sort(
    (a, b) => a.semesterNumber - b.semesterNumber
  );
  const sortedTarget = [...targetYearSemesters].sort(
    (a, b) => a.semesterNumber - b.semesterNumber
  );

  const sourceIdx = sortedSource.findIndex(
    (s) => s.semesterNumber === sourceSemesterNumber
  );
  const offset =
    sourceIdx >= 0 ? sourceIdx : Math.max(0, (sourceSemesterNumber - 1) % 2);

  return sortedTarget[offset] ?? sortedTarget[0] ?? null;
}

/**
 * Generates a non-conflicting copy name/code inside a sibling list.
 */
export function suggestCopyLabel(
  baseLabel: string,
  existingLabels: readonly string[],
  separator = " (Copy)"
): string {
  const normalized = new Set(existingLabels.map((v) => v.trim().toLowerCase()));
  if (!normalized.has(baseLabel.trim().toLowerCase())) {
    return baseLabel;
  }

  const firstCandidate = `${baseLabel}${separator}`;
  if (!normalized.has(firstCandidate.trim().toLowerCase())) {
    return firstCandidate;
  }

  for (let i = 2; i < 100; i += 1) {
    const nextCandidate = `${baseLabel}${separator} ${i}`;
    if (!normalized.has(nextCandidate.trim().toLowerCase())) {
      return nextCandidate;
    }
  }
  return `${baseLabel}-${Date.now()}`;
}

/**
 * Suggests the next section code when duplicating inside the same year
 * (e.g. "CSD-A" with existing ["CSD-A", "CSD-B"] -> "CSD-C").
 */
export function suggestNextSectionName(
  sourceName: string,
  deptCode: string,
  existingNames: readonly string[]
): string {
  const used = new Set(existingNames.map((n) => n.trim().toUpperCase()));
  const upperSource = sourceName.trim().toUpperCase();
  if (!used.has(upperSource)) return upperSource;

  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  for (const ch of letters) {
    const candidate = `${deptCode.toUpperCase()}-${ch}`;
    if (!used.has(candidate)) {
      return candidate;
    }
  }

  return suggestCopyLabel(upperSource, [...used], "-COPY").toUpperCase();
}
