import { z } from "zod";
import {
  hasScopedPermission,
  isFacultyOrStaffRole,
  type MembershipAuthority,
} from "@/lib/rbac";
import type { ScopedTargetHierarchy } from "@/lib/scope-filters";
import { normalizeRollNumber } from "@/lib/validators";

export type ExamResultTypeValue =
  | "SEMESTER"
  | "MID_1"
  | "MID_2"
  | "INTERNAL"
  | "LAB"
  | "SUPPLEMENTARY";

export const EXAM_RESULT_TYPE_OPTIONS: readonly {
  value: ExamResultTypeValue;
  label: string;
}[] = [
  { value: "SEMESTER", label: "Semester Exam" },
  { value: "MID_1", label: "Mid Exam I" },
  { value: "MID_2", label: "Mid Exam II" },
  { value: "INTERNAL", label: "Internal Assessment" },
  { value: "LAB", label: "Lab / Practical" },
  { value: "SUPPLEMENTARY", label: "Supplementary" },
];

export function formatExamResultTypeLabel(type: string): string {
  const match = EXAM_RESULT_TYPE_OPTIONS.find((item) => item.value === type);
  return match ? match.label : type;
}

export type ExamResultSubjectScore = {
  subjectCode: string | null;
  subjectName: string;
  internalMarks: string | null;
  externalMarks: string | null;
  totalMarks: string | null;
  maxMarks: string | null;
  grade: string | null;
  credits: string | null;
  status: string | null;
};

export type ParsedExamResultRow = {
  rollNumber: string;
  studentName: string | null;
  subjects: ExamResultSubjectScore[];
  totalMarks: string | null;
  maxMarks: string | null;
  percentage: string | null;
  sgpa: string | null;
  cgpa: string | null;
  overallGrade: string | null;
  overallStatus: string | null;
  remarks: string | null;
  rawData?: Record<string, string> | null;
};

export type ExamResultParseOutput = {
  records: ParsedExamResultRow[];
  warnings: string[];
  detectedFormat: "wide_table" | "subject_rows" | "text_lines" | "none";
};

export function canUploadExamResultDocuments(
  roleName: string,
  authority: MembershipAuthority,
  target: ScopedTargetHierarchy
): boolean {
  if (!isFacultyOrStaffRole(roleName, authority.permissions)) {
    return false;
  }
  return (
    hasScopedPermission(authority, "UPLOAD_CONTENT", target) ||
    hasScopedPermission(authority, "MANAGE_SCHEDULES", target) ||
    hasScopedPermission(authority, "MANAGE_STRUCTURE", target)
  );
}

/**
 * Only faculty, coordinators, HOD, directors, admins, and owners can list,
 * preview, or download uploaded exam result documents.
 * Students, CRs, and Guests only use roll-number result lookup.
 */
export function canViewUploadedExamResultDocuments(
  roleName: string,
  authority: MembershipAuthority
): boolean {
  return isFacultyOrStaffRole(roleName, authority.permissions);
}

export type ExamResultSubjectMapping = {
  fromSubjectName: string;
  fromSubjectCode?: string | null;
  subjectCode: string | null;
  subjectName: string;
  remove?: boolean;
};

export type OrgSubjectCatalogEntry = {
  code: string | null;
  name: string;
  semesterNumber?: number | null;
  departmentId?: string | null;
};

function cleanCell(value: unknown): string {
  if (value === null || value === undefined) {
    return "";
  }
  return String(value).replace(/\u0000/g, "").replace(/\s+/g, " ").trim();
}

/**
 * Collapses single isolated digits separated by single spaces inside one cell
 * (e.g. "2 5 0" -> "250", "3 0" -> "30", "1 9 . 5" -> "19.5") produced by
 * glyph-spaced PDF exports, without merging genuine multi-digit sequences.
 */
export function cleanSpacedScalarValue(raw: string): string {
  const cleaned = cleanCell(raw);
  if (!cleaned) return "";

  if (/^\d(?:\s\d){1,6}$/.test(cleaned)) {
    return cleaned.replace(/\s+/g, "");
  }
  if (/^\d(?:\s\d)*\s*\.\s*\d(?:\s\d)*$/.test(cleaned)) {
    return cleaned.replace(/\s+/g, "");
  }
  // Spaced single characters in subject/roll code tokens like "2 5 C S 2 0 4 E S"
  if (/^[A-Za-z0-9](?:\s[A-Za-z0-9]){4,14}$/.test(cleaned)) {
    return cleaned.replace(/\s+/g, "").toUpperCase();
  }
  return cleaned;
}

function nullableCell(value: unknown): string | null {
  const cleaned = cleanSpacedScalarValue(cleanCell(value));
  if (!cleaned || cleaned === "-" || cleaned === "--" || cleaned.toLowerCase() === "n/a") {
    return null;
  }
  return cleaned;
}

const ACADEMIC_SUBJECT_CODE_REGEX =
  /\b(\d{2}[A-Z]{2,5}\d{2,4}[A-Z0-9]*|[A-Z]{2,6}\d{3,4}[A-Z0-9]*)\b/i;

export function looksLikeSubjectCodeToken(raw: string): boolean {
  const token = cleanCell(raw).replace(/\s+/g, "").toUpperCase();
  if (token.length < 4 || token.length > 16) return false;
  return /^(?:\d{2}[A-Z]{2,5}\d{2,4}[A-Z0-9]*|[A-Z]{2,6}\d{2,4}[A-Z0-9]*)$/.test(
    token
  );
}

export function extractSubjectCodeAndName(rawHeader: string): {
  subjectCode: string | null;
  subjectName: string;
} {
  const rawCleaned = cleanCell(rawHeader);
  if (!rawCleaned) {
    return { subjectCode: null, subjectName: "" };
  }
  // Collapse single spaced glyphs like "2 5 C S 2 0 4 E S - Data Structures"
  const cleaned = rawCleaned.replace(
    /\b(?:[A-Za-z0-9]\s+){3,}[A-Za-z0-9]\b/g,
    (seg) => {
      const joined = seg.replace(/\s+/g, "");
      return looksLikeSubjectCodeToken(joined) ? joined.toUpperCase() : seg;
    }
  );

  // Pattern 1: "25CS204ES - Data Structures" / "25CS204ES: Data Structures" / "[25CS204ES] Data Structures"
  const leadingBracket =
    /^[\[(]([A-Z0-9-]{4,16})[\])]\s*[-:–—|]?\s*(.+)$/i.exec(cleaned);
  if (leadingBracket && looksLikeSubjectCodeToken(leadingBracket[1])) {
    return {
      subjectCode: leadingBracket[1].toUpperCase(),
      subjectName: leadingBracket[2].trim(),
    };
  }

  const leadingDash =
    /^([A-Z0-9]{4,16})\s*[-:–—|/]\s*(.+)$/i.exec(cleaned);
  if (leadingDash && looksLikeSubjectCodeToken(leadingDash[1])) {
    return {
      subjectCode: leadingDash[1].toUpperCase(),
      subjectName: leadingDash[2].trim(),
    };
  }

  const leadingSpace = /^([A-Z0-9]{4,16})\s+([A-Za-z].+)$/i.exec(cleaned);
  if (leadingSpace && looksLikeSubjectCodeToken(leadingSpace[1])) {
    return {
      subjectCode: leadingSpace[1].toUpperCase(),
      subjectName: leadingSpace[2].trim(),
    };
  }

  // Pattern 2: "Data Structures (25CS204ES)" / "Data Structures [25CS204ES]"
  const trailingParens =
    /^(.+?)\s*[\[(]([A-Z0-9-]{4,16})[\])]\s*$/i.exec(cleaned);
  if (trailingParens && looksLikeSubjectCodeToken(trailingParens[2])) {
    return {
      subjectCode: trailingParens[2].toUpperCase(),
      subjectName: trailingParens[1].trim(),
    };
  }

  // Pattern 3: Standalone subject code header e.g. "25CS204ES"
  const compact = cleaned.replace(/\s+/g, "").toUpperCase();
  if (looksLikeSubjectCodeToken(compact)) {
    return {
      subjectCode: compact,
      subjectName: compact,
    };
  }

  // Pattern 4: Embedded subject code token inside text
  const embedded = ACADEMIC_SUBJECT_CODE_REGEX.exec(cleaned);
  if (embedded && looksLikeSubjectCodeToken(embedded[1])) {
    const code = embedded[1].toUpperCase();
    const stripped = cleaned
      .replace(embedded[0], "")
      .replace(/^[\s\-:–—|()]+|[\s\-:–—|()]+$/g, "")
      .trim();
    return {
      subjectCode: code,
      subjectName: stripped || code,
    };
  }

  return {
    subjectCode: null,
    subjectName: cleaned,
  };
}

export function looksLikeRollNumber(raw: string): boolean {
  const normalized = normalizeRollNumber(raw);
  if (normalized.length < 4 || normalized.length > 24) {
    return false;
  }
  // Must include at least one digit and consist only of alphanumeric/dash/slash characters.
  if (!/\d/.test(normalized) || !/^[A-Z0-9][A-Z0-9\-\/]*$/.test(normalized)) {
    return false;
  }
  // Exclude plain serial numbers like "1", "01", "100", "2025".
  if (/^\d{1,4}$/.test(normalized)) {
    return false;
  }
  // Exclude common non-roll tokens with digits like "SEM1", "MID1", "YEAR2".
  if (/^(SEM|SEMESTER|MID|YEAR|BATCH|PART|UNIT|LAB)[-_]?\d{1,2}$/i.test(normalized)) {
    return false;
  }
  return true;
}

type ColumnRole =
  | "rollNumber"
  | "studentName"
  | "subjectCode"
  | "subjectName"
  | "internalMarks"
  | "externalMarks"
  | "totalMarks"
  | "maxMarks"
  | "grade"
  | "credits"
  | "sgpa"
  | "cgpa"
  | "percentage"
  | "overallStatus"
  | "remarks"
  | "ignore"
  | "subjectColumn";

function normalizeHeaderText(raw: string): string {
  const collapsedLetters = cleanCell(raw).replace(
    /\b(?:[A-Za-z0-9]\s+){2,}[A-Za-z0-9]\b/g,
    (seg) => seg.replace(/\s+/g, "")
  );
  return collapsedLetters
    .toLowerCase()
    .replace(/[_./\\-]+/g, " ")
    .replace(/[()]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function classifyHeader(raw: string): ColumnRole {
  const norm = normalizeHeaderText(raw);
  const compact = norm.replace(/\s+/g, "");
  if (!norm) {
    return "ignore";
  }

  if (
    /^(s no|sl no|sr no|serial no|serial|sno|slno|srno|#)$/.test(norm) ||
    compact === "sno" ||
    compact === "slno" ||
    compact === "srno" ||
    norm === "regulation" ||
    norm === "department" ||
    norm === "dept" ||
    norm === "branch" ||
    norm === "batch" ||
    norm === "year" ||
    norm === "semester" ||
    norm === "sem" ||
    norm === "section"
  ) {
    return "ignore";
  }

  if (
    norm === "roll" ||
    norm === "roll no" ||
    norm === "rollno" ||
    norm === "roll number" ||
    norm === "exam roll no" ||
    norm === "univ roll no" ||
    norm === "htno" ||
    norm === "ht no" ||
    norm === "h t no" ||
    norm === "hall ticket" ||
    norm === "hallticket" ||
    norm === "hall ticket no" ||
    norm === "hall ticket number" ||
    norm === "reg no" ||
    norm === "regd no" ||
    norm === "registration no" ||
    norm === "registration number" ||
    norm === "usn" ||
    norm === "pin" ||
    norm === "pin no" ||
    norm === "student id" ||
    compact === "htno" ||
    compact === "rollno" ||
    compact === "hallticketno" ||
    compact === "regdno"
  ) {
    return "rollNumber";
  }

  if (
    norm === "name" ||
    norm === "student name" ||
    norm === "student s name" ||
    norm === "name of student" ||
    norm === "name of the student" ||
    norm === "name of candidate" ||
    norm === "candidate name" ||
    norm === "candidate s name" ||
    norm === "full name"
  ) {
    return "studentName";
  }

  if (
    norm === "sub code" ||
    norm === "subject code" ||
    norm === "course code" ||
    norm === "paper code" ||
    norm === "subcode"
  ) {
    return "subjectCode";
  }

  if (
    norm === "sub name" ||
    norm === "subject name" ||
    norm === "subname" ||
    norm === "subject" ||
    norm === "subject title" ||
    norm === "course" ||
    norm === "course name" ||
    norm === "course title" ||
    norm === "paper" ||
    norm === "paper name"
  ) {
    return "subjectName";
  }

  if (
    norm === "internal" ||
    norm === "internal marks" ||
    norm === "int" ||
    norm === "int marks" ||
    norm === "cie" ||
    norm === "im" ||
    norm === "ia" ||
    norm === "mid marks" ||
    norm === "sessional"
  ) {
    return "internalMarks";
  }

  if (
    norm === "external" ||
    norm === "external marks" ||
    norm === "ext" ||
    norm === "ext marks" ||
    norm === "see" ||
    norm === "em" ||
    norm === "ue" ||
    norm === "end sem" ||
    norm === "end sem marks"
  ) {
    return "externalMarks";
  }

  if (
    norm === "total" ||
    norm === "tot" ||
    norm === "total marks" ||
    norm === "marks" ||
    norm === "marks obtained" ||
    norm === "obtained" ||
    norm === "grand total" ||
    norm === "tm"
  ) {
    return "totalMarks";
  }

  if (
    norm === "max" ||
    norm === "max marks" ||
    norm === "maximum" ||
    norm === "maximum marks" ||
    norm === "out of"
  ) {
    return "maxMarks";
  }

  if (
    norm === "grade" ||
    norm === "gr" ||
    norm === "letter grade" ||
    norm === "overall grade" ||
    norm === "grd"
  ) {
    return "grade";
  }

  if (norm === "credit" || norm === "credits" || norm === "cr") {
    return "credits";
  }

  if (norm === "sgpa" || norm === "gpa") {
    return "sgpa";
  }

  if (norm === "cgpa") {
    return "cgpa";
  }

  if (
    norm === "percentage" ||
    norm === "percent" ||
    norm === "pct" ||
    norm === "%"
  ) {
    return "percentage";
  }

  if (
    norm === "result" ||
    norm === "res" ||
    norm === "status" ||
    norm === "final result" ||
    norm === "overall result" ||
    norm === "overall status" ||
    norm === "pass fail" ||
    norm === "p f" ||
    norm === "outcome"
  ) {
    return "overallStatus";
  }

  if (norm === "remark" || norm === "remarks" || norm === "note" || norm === "comment") {
    return "remarks";
  }

  return "subjectColumn";
}

function scoreHeaderRow(row: string[]): number {
  let score = 0;
  for (const cell of row) {
    const norm = normalizeHeaderText(cell);
    const role = classifyHeader(cell);
    if (role === "rollNumber") score += 10;
    else if (role === "studentName") score += 5;
    else if (
      role === "subjectCode" ||
      role === "subjectName" ||
      role === "sgpa" ||
      role === "cgpa" ||
      role === "totalMarks" ||
      role === "overallStatus" ||
      role === "grade"
    ) {
      score += 4;
    } else if (role === "ignore" && /^(s no|sl no|sr no|sno|#)$/.test(norm)) {
      score += 2;
    } else if (role === "subjectColumn" && extractSubjectCodeAndName(cell).subjectCode) {
      score += 3;
    } else if (role !== "ignore" && role !== "subjectColumn") {
      score += 2;
    }
  }
  return score;
}

function isSerialNumberColumn(
  dataRows: string[][],
  colIdx: number,
  rollCol?: number
): boolean {
  const nums: number[] = [];
  let nonEmpty = 0;
  for (const row of dataRows) {
    if (
      rollCol !== undefined &&
      rollCol >= 0 &&
      !looksLikeRollNumber(row[rollCol] ?? "")
    ) {
      continue;
    }
    const raw = cleanSpacedScalarValue(row[colIdx] ?? "");
    if (!raw) continue;
    nonEmpty += 1;
    if (!/^\d{1,5}$/.test(raw)) {
      return false;
    }
    nums.push(Number.parseInt(raw, 10));
  }
  if (nonEmpty < 3 || nums.length !== nonEmpty) {
    return false;
  }
  let consecutiveIncrements = 0;
  for (let i = 1; i < nums.length; i += 1) {
    if (nums[i] === nums[i - 1] + 1) {
      consecutiveIncrements += 1;
    }
  }
  return (
    nums[0] >= 1 &&
    nums[0] <= 5 &&
    consecutiveIncrements >= Math.max(2, Math.floor((nums.length - 1) * 0.7))
  );
}

function extractPreambleSubjectMetadata(lines: string[]): {
  subjectCode: string | null;
  subjectName: string | null;
} {
  let subjectCode: string | null = null;
  let subjectName: string | null = null;

  for (const rawLine of lines) {
    const line = cleanCell(rawLine);
    if (!line) continue;

    const codeMatch =
      /\b(?:sub(?:ject)?\s*code|course\s*code|paper\s*code)\s*[:=-]\s*([A-Z0-9-]{4,16})/i.exec(
        line
      );
    if (codeMatch && !subjectCode) {
      subjectCode = cleanSpacedScalarValue(codeMatch[1]).toUpperCase();
    }

    const nameMatch =
      /\b(?:sub(?:ject)?\s*(?:name|title)?|course\s*(?:name|title))\s*[:=-]\s*([^|]+)$/i.exec(
        line
      );
    if (nameMatch && !subjectName) {
      const extracted = extractSubjectCodeAndName(nameMatch[1]);
      if (extracted.subjectCode && !subjectCode) {
        subjectCode = extracted.subjectCode;
      }
      if (
        extracted.subjectName &&
        extracted.subjectName.toUpperCase() !== extracted.subjectCode
      ) {
        subjectName = extracted.subjectName;
      } else if (!extracted.subjectCode) {
        subjectName = nameMatch[1].trim();
      }
    }

    if (!subjectCode && !subjectName) {
      const standaloneCode = ACADEMIC_SUBJECT_CODE_REGEX.exec(line);
      if (standaloneCode && looksLikeSubjectCodeToken(standaloneCode[1])) {
        const afterCode = line
          .slice(standaloneCode.index + standaloneCode[0].length)
          .replace(/^[\s\-:–—|]+/, "")
          .trim();
        if (afterCode.length >= 3 && !/^\d+$/.test(afterCode)) {
          subjectCode = standaloneCode[1].toUpperCase();
          subjectName = afterCode;
        }
      }
    }
  }

  return { subjectCode, subjectName };
}

function parseSubjectCellValue(value: string): Partial<ExamResultSubjectScore> {
  const trimmed = cleanSpacedScalarValue(value);
  if (!trimmed || trimmed === "-" || trimmed === "--") {
    return {};
  }

  const slashMatch = /^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/.exec(trimmed);
  if (slashMatch) {
    return {
      totalMarks: slashMatch[1],
      maxMarks: slashMatch[2],
    };
  }

  const splitMarksAndGrade =
    /^(\d+(?:\.\d+)?)\s*\(\s*([A-Za-z][+-]?)\s*\)$/.exec(trimmed);
  if (splitMarksAndGrade) {
    const grade = splitMarksAndGrade[2].toUpperCase();
    return {
      totalMarks: splitMarksAndGrade[1],
      grade,
      status: grade === "F" || grade === "AB" ? "FAIL" : "PASS",
    };
  }

  if (/^(O|A\+|A|B\+|B|C\+|C|D|E|F|P|S|AB|MP)$/i.test(trimmed)) {
    const token = trimmed.toUpperCase();
    return {
      grade: token,
      status:
        token === "F" || token === "AB" || token === "MP"
          ? token === "AB"
            ? "ABSENT"
            : "FAIL"
          : "PASS",
    };
  }

  if (/^(PASS|PASSED|FAIL|FAILED|ABSENT|PROMOTED|COMPLETED)$/i.test(trimmed)) {
    return { status: trimmed.toUpperCase() };
  }

  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    return { totalMarks: trimmed };
  }

  return { totalMarks: trimmed };
}

function extractSubjectColumnSuffix(header: string): {
  baseName: string;
  aspect: "internal" | "external" | "total" | "grade" | "credits" | "status" | "default";
} {
  const cleaned = cleanCell(header);
  const patterns: Array<{
    regex: RegExp;
    aspect: "internal" | "external" | "total" | "grade" | "credits" | "status";
  }> = [
    { regex: /\s*[-_(]?(?:internal|int|cie)\)?$/i, aspect: "internal" },
    { regex: /\s*[-_(]?(?:external|ext|see)\)?$/i, aspect: "external" },
    { regex: /\s*[-_(]?(?:total|marks|score)\)?$/i, aspect: "total" },
    { regex: /\s*[-_(]?(?:grade|grd)\)?$/i, aspect: "grade" },
    { regex: /\s*[-_(]?(?:credits?|cr)\)?$/i, aspect: "credits" },
    { regex: /\s*[-_(]?(?:status|result)\)?$/i, aspect: "status" },
  ];

  for (const { regex, aspect } of patterns) {
    if (regex.test(cleaned)) {
      const base = cleaned.replace(regex, "").trim();
      if (base.length >= 2) {
        return { baseName: base, aspect };
      }
    }
  }

  return { baseName: cleaned, aspect: "default" };
}

function inferStatusFromSubjects(
  subjects: ExamResultSubjectScore[]
): string | null {
  const statuses = subjects
    .map((sub) => (sub.status ?? sub.grade ?? "").trim().toUpperCase())
    .filter(Boolean);

  if (statuses.length === 0) {
    return null;
  }

  if (
    statuses.some((status) =>
      ["F", "FAIL", "FAILED", "AB", "ABSENT", "MP", "DETAINED"].includes(status)
    )
  ) {
    return "FAIL";
  }

  if (
    statuses.every((status) =>
      ["P", "PASS", "PASSED", "PROMOTED", "COMPLETED", "O", "A+", "A", "B+", "B", "C+", "C", "D", "S"].includes(
        status
      )
    )
  ) {
    return "PASS";
  }

  return null;
}

function normalizeOverallStatusToken(value: string | null): string | null {
  if (!value) {
    return null;
  }
  const upper = value.trim().toUpperCase();
  if (upper === "P") return "PASS";
  if (upper === "F") return "FAIL";
  if (upper === "AB") return "ABSENT";
  return value.trim();
}

const BANNER_HEADER_EXCLUDE_REGEX =
  /\b(?:college|institute|university|campus|autonomous|accredited|affiliated|department\s+of|academic\s+year|grade\s+sheet|memorandum|hall\s+ticket\s+list)\b/i;

function isStudentRollCellInHeaderCheck(cell: string): boolean {
  const cleaned = cleanCell(cell);
  if (!cleaned) return false;
  if (classifyHeader(cleaned) !== "subjectColumn") {
    return false;
  }
  if (looksLikeSubjectCodeToken(cleaned)) {
    return false;
  }
  return looksLikeRollNumber(cleaned);
}

/**
 * Falls back to the row directly above the first student roll-number row when standard
 * keyword scoring stays below threshold (for example, sheets with abbreviated ID headers
 * or subject codes/names without an explicit "Roll No" label).
 */
function inferHeaderRowAboveFirstDataRow(rows: string[][]): number {
  const scanLimit = Math.min(rows.length, 40);
  let firstRollRowIdx = -1;
  for (let i = 0; i < scanLimit; i += 1) {
    if (rows[i].some((cell) => isStudentRollCellInHeaderCheck(cell))) {
      firstRollRowIdx = i;
      break;
    }
  }
  if (firstRollRowIdx <= 0) {
    return -1;
  }

  const candidateIdx = firstRollRowIdx - 1;
  const candidate = rows[candidateIdx];
  const firstDataRow = rows[firstRollRowIdx];
  const dataNonEmpty = firstDataRow.filter((c) => cleanCell(c).length > 0);
  if (dataNonEmpty.length < 3) {
    return -1;
  }

  const candidateText = candidate.map(cleanCell).join(" ").trim();
  if (!candidateText || BANNER_HEADER_EXCLUDE_REGEX.test(candidateText)) {
    return -1;
  }

  const nonEmptyCells = candidate.map(cleanCell).filter(Boolean);
  if (
    nonEmptyCells.length < 3 ||
    nonEmptyCells.length < Math.ceil(dataNonEmpty.length * 0.6)
  ) {
    return -1;
  }

  const labelCells = nonEmptyCells.filter(
    (cell) =>
      cell.length <= 60 &&
      /[A-Za-z]{2,}/.test(cell) &&
      !/^\d+(?:\.\d+)?$/.test(cell)
  );
  if (labelCells.length < Math.max(3, Math.ceil(nonEmptyCells.length * 0.7))) {
    return -1;
  }

  if (scoreHeaderRow(candidate) >= 2) {
    return candidateIdx;
  }

  // Require at least two non-roll columns in firstDataRow to align with alphabetic labels above them.
  let alignedScoreHeaders = 0;
  for (let col = 0; col < candidate.length; col += 1) {
    const hdr = cleanCell(candidate[col] ?? "");
    const val = cleanCell(firstDataRow[col] ?? "");
    if (!hdr || !val) continue;
    if (isStudentRollCellInHeaderCheck(val)) continue;
    if (/[A-Za-z]{2,}/.test(hdr) && !/^\d+(?:\.\d+)?$/.test(hdr)) {
      alignedScoreHeaders += 1;
    }
  }
  return alignedScoreHeaders >= 2 ? candidateIdx : -1;
}

export function parseExamResultMatrix(rawRows: string[][]): ExamResultParseOutput {
  const rows = rawRows
    .map((row) => row.map(cleanCell))
    .filter((row) => row.some((cell) => cell.length > 0));

  if (rows.length === 0) {
    return {
      records: [],
      warnings: ["The uploaded file did not contain any non-empty rows."],
      detectedFormat: "none",
    };
  }

  let headerIdx = 0;
  let bestScore = -1;
  const searchLimit = Math.min(rows.length, 50);
  for (let i = 0; i < searchLimit; i += 1) {
    const score = scoreHeaderRow(rows[i]);
    if (score > bestScore) {
      bestScore = score;
      headerIdx = i;
    }
  }

  const fallbackHeaderIdx =
    bestScore >= 10 ? -1 : inferHeaderRowAboveFirstDataRow(rows);
  if (fallbackHeaderIdx >= 0) {
    headerIdx = fallbackHeaderIdx;
  }

  const maxCols = Math.max(...rows.map((r) => r.length));
  const hasClearHeader = bestScore >= 10 || fallbackHeaderIdx >= 0;
  let headers = hasClearHeader
    ? rows[headerIdx]
    : Array.from({ length: maxCols }, (_, index) => `Column ${index + 1}`);
  let dataRows = hasClearHeader ? rows.slice(headerIdx + 1) : rows;
  let bannerStartIdx = 0;

  // Check if the row immediately ABOVE headerIdx holds stacked parent labels (e.g. Subject Codes above Int/Ext/Tot)
  if (hasClearHeader && headerIdx > 0) {
    const prevRow = rows[headerIdx - 1];
    const hasRollInPrev = prevRow.some((c) => isStudentRollCellInHeaderCheck(c));
    const looksLikeUpperHeader =
      !hasRollInPrev &&
      prevRow.length >= Math.min(3, Math.max(2, Math.floor(headers.length / 2))) &&
      prevRow.some((c) => Boolean(extractSubjectCodeAndName(c).subjectCode));
    if (looksLikeUpperHeader) {
      const mergedLen = Math.max(headers.length, prevRow.length);
      headers = Array.from({ length: mergedLen }, (_, i) => {
        const top = cleanCell(prevRow[i] ?? "");
        const sub = cleanCell(headers[i] ?? "");
        if (top && sub && top.toLowerCase() !== sub.toLowerCase()) {
          return `${top} - ${sub}`;
        }
        return sub || top || `Column ${i + 1}`;
      });
      bannerStartIdx = 1;
    }
  }

  // Check if the row immediately AFTER headerIdx is a sub-header row (no roll numbers, e.g. Int / Ext / Total or wrapped subject names)
  if (hasClearHeader && dataRows.length > 1) {
    const nextRow = dataRows[0];
    const hasRollInNext = nextRow.some((c) => isStudentRollCellInHeaderCheck(c));
    const rowAfterNextHasRoll = dataRows[1].some((c) =>
      isStudentRollCellInHeaderCheck(c)
    );
    const nextRowText = nextRow.map(cleanCell).join(" ").trim();
    const nextNonEmptyLabels = nextRow.filter((c) => {
      const cell = cleanCell(c);
      return (
        cell.length > 0 &&
        cell.length <= 50 &&
        /[A-Za-z]{2,}/.test(cell) &&
        !/^\d+(?:\.\d+)?$/.test(cell)
      );
    });
    const looksLikeWrappedSubjectSubHeader =
      rowAfterNextHasRoll &&
      !BANNER_HEADER_EXCLUDE_REGEX.test(nextRowText) &&
      nextNonEmptyLabels.length >= 2;
    const looksLikeSubHeader =
      !hasRollInNext &&
      (looksLikeWrappedSubjectSubHeader ||
        nextRow.some((c) => {
          const r = classifyHeader(c);
          return (
            r === "internalMarks" ||
            r === "externalMarks" ||
            r === "totalMarks" ||
            r === "grade" ||
            r === "credits" ||
            /\b(?:mid\s*[12]|int|ext|tot|obj|desc|quiz|max)\b/i.test(c) ||
            Boolean(extractSubjectCodeAndName(c).subjectCode)
          );
        }));
    if (looksLikeSubHeader) {
      const mergedLen = Math.max(headers.length, nextRow.length);
      headers = Array.from({ length: mergedLen }, (_, i) => {
        const top = cleanCell(headers[i] ?? "");
        const sub = cleanCell(nextRow[i] ?? "");
        if (top && sub && top.toLowerCase() !== sub.toLowerCase()) {
          return `${top} - ${sub}`;
        }
        return top || sub || `Column ${i + 1}`;
      });
      dataRows = dataRows.slice(1);
    }
  }

  // Extract optional Subject Code / Subject Name from preamble lines above header
  const preambleEnd = Math.max(0, headerIdx - bannerStartIdx);
  const preambleLines =
    preambleEnd > 0
      ? rows.slice(0, preambleEnd).map((r) => r.filter(Boolean).join(" "))
      : [];
  let activePreambleSubject = extractPreambleSubjectMetadata(preambleLines);
  let activeHeaders = headers;

  const buildActiveColumnRoles = (
    hdrs: string[],
    sampleRows: string[][],
    useHeaderRoles: boolean
  ) => {
    const roles = hdrs.map((header) =>
      useHeaderRoles ? classifyHeader(header) : "subjectColumn"
    );
    let rCol = roles.findIndex((role) => role === "rollNumber");
    if (rCol === -1) {
      const colCount = Math.max(...rows.map((r) => r.length));
      let bestMatches = 0;
      for (let col = 0; col < colCount; col += 1) {
        const matches = sampleRows.reduce(
          (acc, r) => (looksLikeRollNumber(r[col] ?? "") ? acc + 1 : acc),
          0
        );
        if (matches > bestMatches) {
          bestMatches = matches;
          rCol = col;
        }
      }
      if (rCol !== -1) {
        roles[rCol] = "rollNumber";
      }
    }
    if (rCol !== -1) {
      for (let col = 0; col < hdrs.length; col += 1) {
        if (col === rCol) continue;
        if (
          (roles[col] === "subjectColumn" || !useHeaderRoles) &&
          isSerialNumberColumn(sampleRows, col, rCol)
        ) {
          roles[col] = "ignore";
        }
      }
    }
    return { roles, rollCol: rCol };
  };

  let { roles: columnRoles, rollCol } = buildActiveColumnRoles(
    activeHeaders,
    dataRows,
    hasClearHeader
  );

  if (rollCol === -1) {
    return {
      records: [],
      warnings: [
        "Could not detect a Roll Number / Hall Ticket column automatically. You can review or add student result rows manually below.",
      ],
      detectedFormat: "none",
    };
  }

  let hasExplicitSubjectRows = columnRoles.some(
    (role) => role === "subjectName" || role === "subjectCode"
  );

  const byRoll = new Map<string, ParsedExamResultRow>();
  const rawOrder: string[] = [];

  const getOrCreateStudent = (rollNumber: string): ParsedExamResultRow => {
    const existing = byRoll.get(rollNumber);
    if (existing) {
      return existing;
    }
    const created: ParsedExamResultRow = {
      rollNumber,
      studentName: null,
      subjects: [],
      totalMarks: null,
      maxMarks: null,
      percentage: null,
      sgpa: null,
      cgpa: null,
      overallGrade: null,
      overallStatus: null,
      remarks: null,
      rawData: {},
    };
    byRoll.set(rollNumber, created);
    rawOrder.push(rollNumber);
    return created;
  };

  for (let rowIdx = 0; rowIdx < dataRows.length; rowIdx += 1) {
    const row = dataRows[rowIdx];
    const rawRoll = row[rollCol] ?? "";
    const isHeaderCandidate =
      scoreHeaderRow(row) >= 10 && !row.some((c) => isStudentRollCellInHeaderCheck(c));
    if (isHeaderCandidate || !looksLikeRollNumber(rawRoll)) {
      // Detect mid-document section metadata lines (e.g. new subject block on later PDF pages)
      const nonEmptyJoined = row.filter(Boolean).join(" ");
      if (!isHeaderCandidate && nonEmptyJoined) {
        const inlinePreamble = extractPreambleSubjectMetadata([nonEmptyJoined]);
        if (inlinePreamble.subjectCode || inlinePreamble.subjectName) {
          activePreambleSubject = inlinePreamble;
        }
      }
      // Refresh active column headers if a new table header row appears on a later page/section
      if (isHeaderCandidate) {
        activeHeaders = row;
        const nextResolved = buildActiveColumnRoles(
          activeHeaders,
          dataRows.slice(rowIdx + 1, rowIdx + 40),
          true
        );
        columnRoles = nextResolved.roles;
        if (nextResolved.rollCol !== -1) {
          rollCol = nextResolved.rollCol;
        }
        hasExplicitSubjectRows = columnRoles.some(
          (role) => role === "subjectName" || role === "subjectCode"
        );
      }
      continue;
    }
    const rollNumber = normalizeRollNumber(rawRoll);
    const student = getOrCreateStudent(rollNumber);

    const rowMap: Record<string, string> = {};
    let subjectCode: string | null = null;
    let subjectName: string | null = null;
    let subInternal: string | null = null;
    let subExternal: string | null = null;
    let subTotal: string | null = null;
    let subMax: string | null = null;
    let subGrade: string | null = null;
    let subCredits: string | null = null;
    let subStatus: string | null = null;

    const wideSubjects = new Map<string, ExamResultSubjectScore>();

    for (let col = 0; col < activeHeaders.length; col += 1) {
      const rawVal = cleanCell(row[col] ?? "");
      if (!rawVal) continue;
      const val = cleanSpacedScalarValue(rawVal);

      const headerLabel = cleanCell(activeHeaders[col] ?? `Column ${col + 1}`);
      rowMap[headerLabel] = val;

      const role = columnRoles[col] ?? "ignore";
      switch (role) {
        case "rollNumber":
        case "ignore":
          break;
        case "studentName":
          if (!student.studentName && !/^\d+$/.test(val)) {
            student.studentName = val;
          }
          break;
        case "subjectCode":
          subjectCode = nullableCell(val);
          break;
        case "subjectName":
          subjectName = nullableCell(val);
          break;
        case "internalMarks":
          if (hasExplicitSubjectRows) subInternal = nullableCell(val);
          break;
        case "externalMarks":
          if (hasExplicitSubjectRows) subExternal = nullableCell(val);
          break;
        case "totalMarks":
          if (hasExplicitSubjectRows) subTotal = nullableCell(val);
          else student.totalMarks = nullableCell(val);
          break;
        case "maxMarks":
          if (hasExplicitSubjectRows) subMax = nullableCell(val);
          else student.maxMarks = nullableCell(val);
          break;
        case "grade":
          if (hasExplicitSubjectRows) subGrade = nullableCell(val)?.toUpperCase() ?? null;
          else student.overallGrade = nullableCell(val)?.toUpperCase() ?? null;
          break;
        case "credits":
          if (hasExplicitSubjectRows) subCredits = nullableCell(val);
          break;
        case "sgpa":
          student.sgpa = nullableCell(val);
          break;
        case "cgpa":
          student.cgpa = nullableCell(val);
          break;
        case "percentage":
          student.percentage = nullableCell(val);
          break;
        case "overallStatus":
          if (hasExplicitSubjectRows) {
            subStatus = normalizeOverallStatusToken(nullableCell(val));
          } else {
            student.overallStatus = normalizeOverallStatusToken(nullableCell(val));
          }
          break;
        case "remarks":
          student.remarks = nullableCell(val);
          break;
        case "subjectColumn": {
          if (hasExplicitSubjectRows) {
            break;
          }
          const { baseName, aspect } = extractSubjectColumnSuffix(headerLabel);
          const extractedHeader = extractSubjectCodeAndName(baseName);
          const fallbackName =
            /^Column \d+$/i.test(baseName) && activePreambleSubject.subjectName
              ? activePreambleSubject.subjectName
              : extractedHeader.subjectName || baseName;
          const resolvedCode =
            extractedHeader.subjectCode ??
            (/^Column \d+$/i.test(baseName)
              ? activePreambleSubject.subjectCode
              : null);

          const key = (resolvedCode || fallbackName).toLowerCase();
          const current = wideSubjects.get(key) ?? {
            subjectCode: resolvedCode,
            subjectName: fallbackName,
            internalMarks: null,
            externalMarks: null,
            totalMarks: null,
            maxMarks: null,
            grade: null,
            credits: null,
            status: null,
          };

          if (aspect === "internal") {
            current.internalMarks = nullableCell(val);
          } else if (aspect === "external") {
            current.externalMarks = nullableCell(val);
          } else if (aspect === "total") {
            const parsed = parseSubjectCellValue(val);
            current.totalMarks = parsed.totalMarks ?? nullableCell(val);
            if (parsed.maxMarks) current.maxMarks = parsed.maxMarks;
          } else if (aspect === "grade") {
            current.grade = nullableCell(val)?.toUpperCase() ?? null;
            if (current.grade === "F" || current.grade === "AB") {
              current.status = current.grade === "AB" ? "ABSENT" : "FAIL";
            }
          } else if (aspect === "credits") {
            current.credits = nullableCell(val);
          } else if (aspect === "status") {
            current.status = normalizeOverallStatusToken(nullableCell(val));
          } else {
            const parsed = parseSubjectCellValue(val);
            if (parsed.totalMarks) current.totalMarks = parsed.totalMarks;
            if (parsed.maxMarks) current.maxMarks = parsed.maxMarks;
            if (parsed.grade) current.grade = parsed.grade;
            if (parsed.status) current.status = parsed.status;
          }

          wideSubjects.set(key, current);
          break;
        }
      }
    }

    if (hasExplicitSubjectRows && (subjectName || subjectCode)) {
      const displaySubjectName = subjectName ?? subjectCode ?? "Subject";
      const normalizedStatus =
        subStatus ??
        (subGrade === "F" || subGrade === "AB"
          ? subGrade === "AB"
            ? "ABSENT"
            : "FAIL"
          : null);

      const alreadyHas = student.subjects.some(
        (existing) =>
          existing.subjectName.toLowerCase() === displaySubjectName.toLowerCase() &&
          (existing.subjectCode ?? "") === (subjectCode ?? "")
      );
      if (!alreadyHas) {
        student.subjects.push({
          subjectCode,
          subjectName: displaySubjectName,
          internalMarks: subInternal,
          externalMarks: subExternal,
          totalMarks: subTotal,
          maxMarks: subMax,
          grade: subGrade,
          credits: subCredits,
          status: normalizedStatus,
        });
      }
    } else if (wideSubjects.size > 0) {
      const subjectsList = Array.from(wideSubjects.values()).map((sub) => {
        const cleanedMeta = extractSubjectCodeAndName(
          sub.subjectCode && sub.subjectName === sub.subjectCode
            ? sub.subjectCode
            : sub.subjectName
        );
        return {
          ...sub,
          subjectCode: sub.subjectCode ?? cleanedMeta.subjectCode,
          subjectName: sub.subjectName || cleanedMeta.subjectName,
        };
      });
      for (const nextSub of subjectsList) {
        const alreadyHas = student.subjects.some(
          (existing) =>
            existing.subjectName.toLowerCase() ===
              nextSub.subjectName.toLowerCase() &&
            (existing.subjectCode ?? "") === (nextSub.subjectCode ?? "")
        );
        if (!alreadyHas) {
          student.subjects.push(nextSub);
        }
      }
    } else if (
      student.subjects.length === 0 &&
      (activePreambleSubject.subjectCode || activePreambleSubject.subjectName) &&
      (student.totalMarks || student.overallGrade || student.overallStatus)
    ) {
      student.subjects.push({
        subjectCode: activePreambleSubject.subjectCode,
        subjectName:
          activePreambleSubject.subjectName ||
          activePreambleSubject.subjectCode ||
          "Subject",
        internalMarks: null,
        externalMarks: null,
        totalMarks: student.totalMarks,
        maxMarks: student.maxMarks,
        grade: student.overallGrade,
        credits: null,
        status: student.overallStatus,
      });
    }

    student.rawData = { ...(student.rawData ?? {}), ...rowMap };
  }

  const records: ParsedExamResultRow[] = rawOrder
    .map((roll) => {
      const record = byRoll.get(roll)!;
      if (!record.overallStatus && record.subjects.length > 0) {
        record.overallStatus = inferStatusFromSubjects(record.subjects);
      }
      return record;
    })
    .filter(
      (record) =>
        record.subjects.length > 0 ||
        record.sgpa !== null ||
        record.cgpa !== null ||
        record.totalMarks !== null ||
        record.percentage !== null ||
        record.overallStatus !== null ||
        record.overallGrade !== null ||
        record.studentName !== null
    );

  const warnings: string[] = [];
  if (records.length === 0) {
    warnings.push(
      "No student exam records with matching roll numbers were extracted. You can edit or add rows manually below."
    );
  }

  return {
    records,
    warnings,
    detectedFormat: hasExplicitSubjectRows ? "subject_rows" : "wide_table",
  };
}

export function parseDelimitedRows(
  rawText: string,
  delimiter: "," | "\t" | ";" | "|"
): string[][] {
  const text = rawText.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        current += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
      continue;
    }

    if (ch === delimiter) {
      row.push(current);
      current = "";
      continue;
    }

    if (ch === "\r" && next === "\n") {
      row.push(current);
      rows.push(row);
      row = [];
      current = "";
      i += 1;
      continue;
    }

    if (ch === "\n" || ch === "\r") {
      row.push(current);
      rows.push(row);
      row = [];
      current = "";
      continue;
    }

    current += ch;
  }

  if (current.length > 0 || row.length > 0) {
    row.push(current);
    rows.push(row);
  }

  return rows;
}

export function parseExamResultCsv(csvText: string): ExamResultParseOutput {
  const sample = csvText
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .slice(0, 10)
    .join("\n");

  const delimiters: Array<"," | "\t" | ";" | "|"> = [",", "\t", ";", "|"];
  let bestDelimiter: "," | "\t" | ";" | "|" = ",";
  let bestCount = -1;
  for (const d of delimiters) {
    const count = sample.split(d).length - 1;
    if (count > bestCount) {
      bestCount = count;
      bestDelimiter = d;
    }
  }

  return parseExamResultMatrix(parseDelimitedRows(csvText, bestDelimiter));
}

function extractInlineKeyValues(
  line: string,
  target: ParsedExamResultRow
): void {
  const sgpaMatch = /\bS\.?G\.?P\.?A\.?\s*[:=-]?\s*(\d{1,2}(?:\.\d{1,2})?)/i.exec(line);
  if (sgpaMatch) target.sgpa = sgpaMatch[1];

  const cgpaMatch = /\bC\.?G\.?P\.?A\.?\s*[:=-]?\s*(\d{1,2}(?:\.\d{1,2})?)/i.exec(line);
  if (cgpaMatch) target.cgpa = cgpaMatch[1];

  const pctMatch = /(\d{1,3}(?:\.\d{1,2})?)\s*%/.exec(line);
  if (pctMatch) target.percentage = `${pctMatch[1]}%`;

  const statusMatch = /\b(PASSED|PASS|FAILED|FAIL|PROMOTED|ABSENT|DETAINED)\b/i.exec(line);
  if (statusMatch) {
    target.overallStatus = normalizeOverallStatusToken(statusMatch[1]);
  }
}

export function parseExamResultPlainText(rawText: string): ExamResultParseOutput {
  const lines = rawText
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter((line) => line.trim().length > 0);

  if (lines.length === 0) {
    return {
      records: [],
      warnings: ["No readable text lines were found in the document."],
      detectedFormat: "none",
    };
  }

  // 1. Try delimited lines first (CSV / TSV / Pipe-separated when >= 2 rows use the delimiter)
  const tabCount = lines.filter((l) => l.includes("\t")).length;
  const pipeCount = lines.filter((l) => l.includes("|")).length;
  const commaCount = lines.filter((l) => (l.match(/,/g) ?? []).length >= 2).length;

  let bestTableCandidate: ExamResultParseOutput | null = null;
  if (tabCount >= 2 || pipeCount >= 2 || commaCount >= 2) {
    const delimiter: "\t" | "|" | "," =
      tabCount >= 2 ? "\t" : pipeCount >= 2 ? "|" : ",";
    const matrixResult = parseExamResultMatrix(
      parseDelimitedRows(lines.join("\n"), delimiter)
    );
    if (matrixResult.records.length >= 2) {
      return matrixResult;
    }
    if (matrixResult.records.length > 0) {
      bestTableCandidate = matrixResult;
    }
  }

  // 2. Try multi-space table columns when multiple rows share column gaps
  const multiSpaceRows = lines.map((line) =>
    line
      .trim()
      .split(/\s{2,}/)
      .map(cleanCell)
  );
  const multiSpaceRowCount = multiSpaceRows.filter((row) => row.length >= 3).length;
  if (multiSpaceRowCount >= 2) {
    const spaceMatrixResult = parseExamResultMatrix(multiSpaceRows);
    if (spaceMatrixResult.records.length > 0) {
      bestTableCandidate = spaceMatrixResult;
    }
  }

  // 3. Fallback line-by-line roll-number scanner for PDFs & plain text sheets
  const byRoll = new Map<string, ParsedExamResultRow>();
  const order: string[] = [];
  let activeStudent: ParsedExamResultRow | null = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();

    if (
      activeStudent &&
      !/\b(?:SGPA|CGPA|ROLL|HTNO|HALL\s*TICKET|REG\s*NO)\b/i.test(line)
    ) {
      const contSubjectMatch =
        /^([A-Z]{2,6}\d{2,4}[A-Z0-9]*)\s+([A-Za-z]{2,}[A-Za-z0-9\s,&()\/-]{1,60}?)\s+(?:(\d{1,3})\s+)?(\d{1,3})\s+(\d{1,3})(?:\s+([A-Z][+-]?|AB|F))?(?:\s+\d(?:\.\d)?)?(?:\s+(PASS|FAIL|P|F|AB))?$/i.exec(
          line
        );
      const firstSubWord = contSubjectMatch?.[2].trim().split(/\s+/)[0] ?? "";
      if (contSubjectMatch && !/\d/.test(firstSubWord)) {
        activeStudent.subjects.push({
          subjectCode: contSubjectMatch[1].toUpperCase(),
          subjectName: contSubjectMatch[2].trim(),
          internalMarks: contSubjectMatch[3] ?? null,
          externalMarks: contSubjectMatch[4] ?? null,
          totalMarks: contSubjectMatch[5] ?? null,
          maxMarks: null,
          grade: contSubjectMatch[6]?.toUpperCase() ?? null,
          credits: null,
          status: normalizeOverallStatusToken(contSubjectMatch[7] ?? null),
        });
        continue;
      }
    }

    const rollMatch =
      /(?:^(?:roll\s*no|ht\s*no|reg\s*no|hall\s*ticket)?\s*[:#-]?\s*)([A-Z0-9][A-Z0-9\-\/]{3,23})\b/i.exec(
        line
      );
    const candidateRoll = rollMatch?.[1] ?? "";

    if (looksLikeRollNumber(candidateRoll)) {
      const normalized = normalizeRollNumber(candidateRoll);
      let student = byRoll.get(normalized);
      if (!student) {
        student = {
          rollNumber: normalized,
          studentName: null,
          subjects: [],
          totalMarks: null,
          maxMarks: null,
          percentage: null,
          sgpa: null,
          cgpa: null,
          overallGrade: null,
          overallStatus: null,
          remarks: null,
        };
        byRoll.set(normalized, student);
        order.push(normalized);
      }
      activeStudent = student;

      const remainder = line
        .slice(rollMatch![0].length)
        .replace(/^[\s:|–-]+/, "")
        .trim();

      if (remainder) {
        extractInlineKeyValues(remainder, student);

        // Try inline subject pattern: <SubCode> <Subject Name> <numbers...> <grade> <P/F>
        const subjectLineMatch =
          /^([A-Z]{2,6}\d{2,4}[A-Z0-9]*)\s+(.+?)\s+(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})(?:\s+([A-Z][+-]?|AB|F))?(?:\s+\d(?:\.\d)?)?(?:\s+(PASS|FAIL|P|F|AB))?$/i.exec(
            remainder
          );
        if (subjectLineMatch) {
          student.subjects.push({
            subjectCode: subjectLineMatch[1].toUpperCase(),
            subjectName: subjectLineMatch[2].trim(),
            internalMarks: subjectLineMatch[3],
            externalMarks: subjectLineMatch[4],
            totalMarks: subjectLineMatch[5],
            maxMarks: null,
            grade: subjectLineMatch[6]?.toUpperCase() ?? null,
            credits: null,
            status: normalizeOverallStatusToken(subjectLineMatch[7] ?? null),
          });
        } else {
          // Extract candidate student name before first metric keyword/number
          const nameSegment = remainder
            .split(/\b(?:SGPA|CGPA|TOTAL|PASS|FAIL|PASSED|FAILED|RESULT)\b|\d+(?:\.\d+)?/i)[0]
            ?.replace(/[|:,;-]+$/g, "")
            .trim();
          if (
            nameSegment &&
            nameSegment.length >= 2 &&
            /^[A-Za-z.\s]+$/.test(nameSegment) &&
            !student.studentName
          ) {
            student.studentName = nameSegment;
          }
        }
      }
      continue;
    }

    if (activeStudent) {
      extractInlineKeyValues(line, activeStudent);
      const subMatch =
        /^([A-Z]{2,6}\d{2,4}[A-Z0-9]*)?\s*([A-Za-z][A-Za-z0-9\s,&()\/-]{2,60}?)\s+(?:(\d{1,3})\s+)?(\d{1,3})\s+(\d{1,3})(?:\s+([A-Z][+-]?|AB|F))?(?:\s+(PASS|FAIL|P|F|AB))?$/i.exec(
          line
        );
      if (subMatch) {
        activeStudent.subjects.push({
          subjectCode: subMatch[1] ? subMatch[1].toUpperCase() : null,
          subjectName: subMatch[2].trim(),
          internalMarks: subMatch[3] ?? null,
          externalMarks: subMatch[4] ?? null,
          totalMarks: subMatch[5] ?? null,
          maxMarks: null,
          grade: subMatch[6]?.toUpperCase() ?? null,
          credits: null,
          status: normalizeOverallStatusToken(subMatch[7] ?? null),
        });
      }
    }
  }

  const lineRecords = order
    .map((roll) => {
      const student = byRoll.get(roll)!;
      if (!student.overallStatus && student.subjects.length > 0) {
        student.overallStatus = inferStatusFromSubjects(student.subjects);
      }
      return student;
    })
    .filter(
      (student) =>
        student.subjects.length > 0 ||
        student.sgpa !== null ||
        student.cgpa !== null ||
        student.totalMarks !== null ||
        student.percentage !== null ||
        student.overallStatus !== null
    );

  if (
    bestTableCandidate &&
    bestTableCandidate.records.length >= lineRecords.length
  ) {
    return bestTableCandidate;
  }

  return {
    records: lineRecords,
    warnings:
      lineRecords.length === 0
        ? [
            "Could not extract structured roll-number result rows from the document text.",
          ]
        : [],
    detectedFormat: lineRecords.length > 0 ? "text_lines" : "none",
  };
}

export const examResultSubjectScoreSchema = z.object({
  subjectCode: z.string().trim().max(40).nullable().optional().default(null),
  subjectName: z.string().trim().min(1).max(160),
  internalMarks: z.string().trim().max(32).nullable().optional().default(null),
  externalMarks: z.string().trim().max(32).nullable().optional().default(null),
  totalMarks: z.string().trim().max(32).nullable().optional().default(null),
  maxMarks: z.string().trim().max(32).nullable().optional().default(null),
  grade: z.string().trim().max(24).nullable().optional().default(null),
  credits: z.string().trim().max(24).nullable().optional().default(null),
  status: z.string().trim().max(32).nullable().optional().default(null),
});

export const parsedExamResultRowSchema = z.object({
  rollNumber: z
    .string()
    .trim()
    .min(2)
    .max(32)
    .transform((val) => normalizeRollNumber(val)),
  studentName: z.string().trim().max(120).nullable().optional().default(null),
  subjects: z.array(examResultSubjectScoreSchema).max(40).default([]),
  totalMarks: z.string().trim().max(32).nullable().optional().default(null),
  maxMarks: z.string().trim().max(32).nullable().optional().default(null),
  percentage: z.string().trim().max(32).nullable().optional().default(null),
  sgpa: z.string().trim().max(24).nullable().optional().default(null),
  cgpa: z.string().trim().max(24).nullable().optional().default(null),
  overallGrade: z.string().trim().max(24).nullable().optional().default(null),
  overallStatus: z.string().trim().max(40).nullable().optional().default(null),
  remarks: z.string().trim().max(240).nullable().optional().default(null),
  rawData: z.record(z.string(), z.string()).nullable().optional(),
});

export const examResultDocumentMetaSchema = z.object({
  fileUrl: z.string().trim().min(1).max(600),
  fileName: z.string().trim().min(1).max(200),
  mimeType: z.string().trim().max(150).default("application/octet-stream"),
  fileSizeBytes: z.coerce.number().int().positive(),
});

export const examResultTypeEnum = z.enum([
  "SEMESTER",
  "MID_1",
  "MID_2",
  "INTERNAL",
  "LAB",
  "SUPPLEMENTARY",
]);

export const examResultBatchCreateSchema = z.object({
  nodeLevel: z
    .enum(["ORG", "REGULATION", "DEPARTMENT", "BATCH", "YEAR", "SECTION"])
    .default("YEAR"),
  nodeId: z.string().trim().nullable().optional(),
  semesterNumber: z.coerce.number().int().min(1).max(12).nullable().optional(),
  examType: examResultTypeEnum.default("SEMESTER"),
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().max(1000).optional().default(""),
  document: examResultDocumentMetaSchema,
  records: z
    .array(parsedExamResultRowSchema)
    .min(1, "Include at least one student roll-number result record.")
    .max(2500),
});

export const examResultSubjectMappingSchema = z.object({
  fromSubjectName: z.string().trim().min(1).max(160),
  fromSubjectCode: z.string().trim().max(40).nullable().optional(),
  subjectCode: z.string().trim().max(40).nullable().optional().default(null),
  subjectName: z.string().trim().min(1).max(160),
  remove: z.boolean().optional().default(false),
});

export const examResultBatchUpdateSchema = z.object({
  title: z.string().trim().min(2).max(160).optional(),
  description: z.string().trim().max(1000).nullable().optional(),
  examType: examResultTypeEnum.optional(),
  semesterNumber: z.coerce.number().int().min(1).max(12).nullable().optional(),
  document: examResultDocumentMetaSchema.optional(),
  records: z.array(parsedExamResultRowSchema).min(1).max(2500).optional(),
  subjectMappings: z.array(examResultSubjectMappingSchema).max(60).optional(),
});

function normalizeCodeKey(code: string | null | undefined): string {
  return (code ?? "").replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
}

function normalizeNameKey(name: string | null | undefined): string {
  return (name ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Matches parsed subject names/codes against the organization's configured curriculum
 * so short codes like "25CS204ES" automatically get "Data Structures", and vice versa.
 */
export function enrichExamResultSubjectsWithCatalog(
  records: ParsedExamResultRow[],
  catalog: readonly OrgSubjectCatalogEntry[]
): ParsedExamResultRow[] {
  if (catalog.length === 0) {
    return records;
  }

  const byCode = new Map<string, OrgSubjectCatalogEntry>();
  const byName = new Map<string, OrgSubjectCatalogEntry>();
  for (const item of catalog) {
    const codeKey = normalizeCodeKey(item.code);
    if (codeKey && !byCode.has(codeKey)) {
      byCode.set(codeKey, item);
    }
    const nameKey = normalizeNameKey(item.name);
    if (nameKey && !byName.has(nameKey)) {
      byName.set(nameKey, item);
    }
  }

  return records.map((row) => ({
    ...row,
    subjects: row.subjects.map((sub) => {
      const codeKey = normalizeCodeKey(sub.subjectCode);
      const nameAsCodeKey = normalizeCodeKey(sub.subjectName);
      const nameKey = normalizeNameKey(sub.subjectName);

      const matchedByCode =
        (codeKey ? byCode.get(codeKey) : undefined) ??
        (looksLikeSubjectCodeToken(sub.subjectName)
          ? byCode.get(nameAsCodeKey)
          : undefined);

      if (matchedByCode) {
        const shouldFillName =
          !sub.subjectName ||
          /^Column \d+$/i.test(sub.subjectName) ||
          normalizeCodeKey(sub.subjectName) === normalizeCodeKey(matchedByCode.code);
        return {
          ...sub,
          subjectCode: matchedByCode.code ?? sub.subjectCode,
          subjectName: shouldFillName ? matchedByCode.name : sub.subjectName,
        };
      }

      const matchedByName = nameKey ? byName.get(nameKey) : undefined;
      if (matchedByName) {
        return {
          ...sub,
          subjectCode: sub.subjectCode ?? matchedByName.code ?? null,
          subjectName: matchedByName.name || sub.subjectName,
        };
      }

      return sub;
    }),
  }));
}

/**
 * Applies batch-wide subject code / subject name mappings or column removals
 * across all student records in an exam result batch.
 */
export function applySubjectMappingsToRecords(
  records: ParsedExamResultRow[],
  mappings: readonly ExamResultSubjectMapping[]
): ParsedExamResultRow[] {
  if (mappings.length === 0) {
    return records;
  }

  return records.map((row) => {
    const nextSubjects: ExamResultSubjectScore[] = [];
    for (const sub of row.subjects) {
      const match = mappings.find(
        (m) =>
          m.fromSubjectName.toLowerCase() === sub.subjectName.toLowerCase() &&
          (m.fromSubjectCode === undefined ||
            (m.fromSubjectCode ?? "") === (sub.subjectCode ?? ""))
      );
      if (!match) {
        nextSubjects.push(sub);
        continue;
      }
      if (match.remove) {
        continue;
      }
      nextSubjects.push({
        ...sub,
        subjectCode:
          match.subjectCode !== undefined && match.subjectCode !== ""
            ? match.subjectCode
            : sub.subjectCode,
        subjectName: match.subjectName.trim() || sub.subjectName,
      });
    }
    return {
      ...row,
      subjects: nextSubjects,
    };
  });
}

export function dedupeParsedExamResultRows(
  rows: ParsedExamResultRow[]
): ParsedExamResultRow[] {
  const byRoll = new Map<string, ParsedExamResultRow>();
  for (const row of rows) {
    const roll = normalizeRollNumber(row.rollNumber);
    if (!roll) continue;
    const existing = byRoll.get(roll);
    if (!existing) {
      byRoll.set(roll, {
        ...row,
        rollNumber: roll,
      });
      continue;
    }

    const mergedSubjects = [...existing.subjects];
    for (const sub of row.subjects) {
      const existsSub = mergedSubjects.some(
        (cur) =>
          cur.subjectName.toLowerCase() === sub.subjectName.toLowerCase() &&
          (cur.subjectCode ?? "") === (sub.subjectCode ?? "")
      );
      if (!existsSub) {
        mergedSubjects.push(sub);
      }
    }

    byRoll.set(roll, {
      ...existing,
      studentName: existing.studentName ?? row.studentName ?? null,
      subjects: mergedSubjects,
      totalMarks: row.totalMarks ?? existing.totalMarks ?? null,
      maxMarks: row.maxMarks ?? existing.maxMarks ?? null,
      percentage: row.percentage ?? existing.percentage ?? null,
      sgpa: row.sgpa ?? existing.sgpa ?? null,
      cgpa: row.cgpa ?? existing.cgpa ?? null,
      overallGrade: row.overallGrade ?? existing.overallGrade ?? null,
      overallStatus: row.overallStatus ?? existing.overallStatus ?? null,
      remarks: row.remarks ?? existing.remarks ?? null,
      rawData:
        existing.rawData || row.rawData
          ? { ...(existing.rawData ?? {}), ...(row.rawData ?? {}) }
          : undefined,
    });
  }
  return Array.from(byRoll.values());
}
