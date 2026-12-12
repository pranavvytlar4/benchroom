export const MAX_STANDARD_SEMESTER = 8;

export const SEMESTER_OPTIONS = Array.from(
  { length: MAX_STANDARD_SEMESTER },
  (_, idx) => {
    const num = idx + 1;
    return { value: String(num), label: `Semester ${num}`, number: num };
  }
);

export function getDefaultSemesterPair(yearNumber = 1): [number, number] {
  const safeYear = Number.isFinite(yearNumber) && yearNumber >= 1 ? Math.trunc(yearNumber) : 1;
  const first = (safeYear - 1) * 2 + 1;
  return [first, first + 1];
}

export function getDefaultSemestersForYear(yearNumber = 1) {
  const [first, second] = getDefaultSemesterPair(yearNumber);
  return [
    { semesterNumber: first, label: `Semester ${first}` },
    { semesterNumber: second, label: `Semester ${second}` },
  ] as const;
}

export function formatSemesterLabel(semesterNumber?: number | null): string | null {
  if (
    typeof semesterNumber === "number" &&
    Number.isInteger(semesterNumber) &&
    semesterNumber >= 1 &&
    semesterNumber <= 12
  ) {
    return `Semester ${semesterNumber}`;
  }
  return null;
}

export function parseSemesterQueryParam(raw?: string | null): number | undefined {
  if (!raw) return undefined;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 12) {
    return undefined;
  }
  return parsed;
}
