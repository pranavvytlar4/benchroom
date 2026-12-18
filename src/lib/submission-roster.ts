import {
  matchesAcademicScopeFilter,
  type AcademicScopeSelection,
  type SectionHierarchyOption,
} from "@/lib/academic-hierarchy";
import { formatCsvTimestamp } from "@/lib/date-format";

export interface SectionStudentRosterEntry {
  id: string;
  userId: string | null;
  name: string;
  email: string;
  username: string | null;
  rollNumber: string | null;
  roleName: string;
  isPendingInvite: boolean;
  sectionIds: string[];
}

export interface SubmissionRosterMatch {
  submissionId: string;
  title: string;
  batchId?: string | null;
  yearId?: string | null;
  sectionId: string | null;
  detailLabel: string;
  statusLabel: string;
  createdAt: string;
  href: string;
  teamRole?: "LEAD" | "MEMBER" | null;
  githubUrl?: string | null;
  websiteUrl?: string | null;
  domain?: string | null;
  teamMembersLabel?: string | null;
}

export interface HierarchyColumnValues {
  regulation: string;
  department: string;
  batch: string;
  year: string;
  section: string;
}

export interface AutoFillChecklistRecord {
  sno: number;
  name: string;
  rollNo: string;
  teamName: string;
  title: string;
  submittedDate: string;
  githubUrl: string;
  websiteUrl: string;
  status: string;
  regulation?: string;
  department?: string;
  batch?: string;
  year?: string;
  section: string;
}

export interface SubmissionRosterInput {
  participantUserIds: string[];
  teamRolesByUserId?: Record<string, "LEAD" | "MEMBER">;
  match: SubmissionRosterMatch;
}

export interface StudentChecklistRow {
  student: SectionStudentRosterEntry;
  submitted: boolean;
  submissionCount: number;
  latestSubmission: SubmissionRosterMatch | null;
  sectionLabels: string[];
  hierarchyColumns?: HierarchyColumnValues;
}

/**
 * Extracts ordered, deduplicated Regulation, Department, Batch, Year, and Section values
 * from matched section metadata (or `→`-delimited labels as fallback).
 */
export function extractHierarchyColumnValues(
  sectionMetaList: ReadonlyArray<
    Pick<
      SectionHierarchyOption,
      "regulationName" | "departmentCode" | "batchName" | "yearLabel" | "name"
    >
  >,
  fallbackLabels: ReadonlyArray<string> = []
): HierarchyColumnValues {
  const uniqueJoin = (values: ReadonlyArray<string | null | undefined>) => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const v of values) {
      const cleaned = v?.trim() ?? "";
      if (!cleaned || seen.has(cleaned)) continue;
      seen.add(cleaned);
      out.push(cleaned);
    }
    return out.join(" | ");
  };

  if (sectionMetaList.length > 0) {
    return {
      regulation: uniqueJoin(sectionMetaList.map((s) => s.regulationName)),
      department: uniqueJoin(sectionMetaList.map((s) => s.departmentCode)),
      batch: uniqueJoin(sectionMetaList.map((s) => s.batchName)),
      year: uniqueJoin(sectionMetaList.map((s) => s.yearLabel)),
      section: uniqueJoin(sectionMetaList.map((s) => s.name)),
    };
  }

  const regs: string[] = [];
  const depts: string[] = [];
  const batches: string[] = [];
  const years: string[] = [];
  const secs: string[] = [];

  for (const label of fallbackLabels) {
    const parts = label
      .split("→")
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.length >= 5) {
      regs.push(parts[0]);
      depts.push(parts[1]);
      batches.push(parts[2]);
      years.push(parts[3]);
      secs.push(parts.slice(4).join(" → "));
    } else if (parts.length === 4) {
      depts.push(parts[0]);
      batches.push(parts[1]);
      years.push(parts[2]);
      secs.push(parts[3]);
    } else if (label.trim()) {
      secs.push(label.trim());
    }
  }

  return {
    regulation: uniqueJoin(regs),
    department: uniqueJoin(depts),
    batch: uniqueJoin(batches),
    year: uniqueJoin(years),
    section: uniqueJoin(secs),
  };
}

export interface SectionSubmissionChecklistSummary {
  rows: StudentChecklistRow[];
  totalStudents: number;
  submittedCount: number;
  notSubmittedCount: number;
  completionPercent: number;
}

function getScopedMatchingSectionIds(
  sections: ReadonlyArray<SectionHierarchyOption>,
  scopeFilter: AcademicScopeSelection
): Set<string> {
  const allowed = new Set<string>();
  for (const sec of sections) {
    if (
      matchesAcademicScopeFilter(
        sections,
        {
          departmentId: sec.departmentId,
          batchId: sec.batchId,
          yearId: sec.yearId,
          sectionId: sec.id,
        },
        scopeFilter
      )
    ) {
      allowed.add(sec.id);
    }
  }
  return allowed;
}

/**
 * Matches enrolled students in the selected Batch/Year/Section scope against
 * PPT or Project submissions and summarizes submitted vs pending counts.
 */
export function buildSectionSubmissionChecklist(params: {
  students: ReadonlyArray<SectionStudentRosterEntry>;
  sections: ReadonlyArray<SectionHierarchyOption>;
  scopeFilter: AcademicScopeSelection;
  submissions: ReadonlyArray<SubmissionRosterInput>;
}): SectionSubmissionChecklistSummary {
  const { students, sections, scopeFilter, submissions } = params;
  const sectionsById = new Map(sections.map((s) => [s.id, s]));
  const matchingSectionIds = getScopedMatchingSectionIds(sections, scopeFilter);
  const hasScopeFilter = Boolean(
    scopeFilter.departmentId ||
      scopeFilter.batchId ||
      scopeFilter.yearId ||
      scopeFilter.sectionId
  );

  const scopedStudents = hasScopeFilter
    ? students.filter((st) =>
        st.sectionIds.some((secId) => matchingSectionIds.has(secId))
      )
    : [...students];

  const byUserId = new Map<string, SubmissionRosterMatch[]>();
  for (const entry of submissions) {
    if (
      hasScopeFilter &&
      !matchesAcademicScopeFilter(sections, entry.match, scopeFilter)
    ) {
      continue;
    }
    const seenUsers = new Set<string>();
    for (const uid of entry.participantUserIds) {
      if (!uid || seenUsers.has(uid)) continue;
      seenUsers.add(uid);
      const teamRole =
        entry.teamRolesByUserId?.[uid] ?? entry.match.teamRole ?? null;
      const list = byUserId.get(uid) ?? [];
      list.push({ ...entry.match, teamRole });
      byUserId.set(uid, list);
    }
  }

  const rows: StudentChecklistRow[] = scopedStudents.map((student) => {
    const matches = student.userId ? (byUserId.get(student.userId) ?? []) : [];
    const sortedMatches =
      matches.length > 1
        ? [...matches].sort(
            (a, b) =>
              new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
          )
        : matches;

    const studentSections = student.sectionIds
      .filter((secId) => !hasScopeFilter || matchingSectionIds.has(secId))
      .map((secId) => sectionsById.get(secId))
      .filter((sec): sec is SectionHierarchyOption => Boolean(sec));
    const studentSectionLabels = studentSections.map((sec) => sec.label);
    const hierarchyColumns = extractHierarchyColumnValues(
      studentSections,
      studentSectionLabels
    );

    return {
      student,
      submitted: sortedMatches.length > 0,
      submissionCount: sortedMatches.length,
      latestSubmission: sortedMatches[0] ?? null,
      sectionLabels: studentSectionLabels,
      hierarchyColumns,
    };
  });

  rows.sort((a, b) => {
    if (a.student.isPendingInvite !== b.student.isPendingInvite) {
      return a.student.isPendingInvite ? 1 : -1;
    }
    const rollA = a.student.rollNumber ?? "";
    const rollB = b.student.rollNumber ?? "";
    if (rollA && rollB) {
      const cmp = rollA.localeCompare(rollB, undefined, { numeric: true });
      if (cmp !== 0) return cmp;
    } else if (rollA || rollB) {
      return rollA ? -1 : 1;
    }
    return a.student.name.localeCompare(b.student.name);
  });

  const totalStudents = rows.length;
  const submittedCount = rows.filter((r) => r.submitted).length;
  const notSubmittedCount = totalStudents - submittedCount;
  const completionPercent =
    totalStudents > 0 ? Math.round((submittedCount / totalStudents) * 100) : 0;

  return {
    rows,
    totalStudents,
    submittedCount,
    notSubmittedCount,
    completionPercent,
  };
}

/**
 * Escapes a single CSV cell per RFC 4180 and neutralizes spreadsheet formula injection.
 */
export function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const safe =
    raw.length > 0 && /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replaceAll('"', '""')}"`;
  }
  return safe;
}

/**
 * Builds structured checklist records tailored for auto-filling uploaded documents.
 * - PPT: Name, Roll No, Title, Date of Submitted (1 row per student)
 * - PROJECT: Name of Team, Title, Date of Submitted, GitHub Link, Website Link (grouped per project team when submitted)
 */
export function buildChecklistAutoFillRecords(params: {
  kind: "PPT" | "PROJECT";
  rows: ReadonlyArray<StudentChecklistRow>;
  onlySubmitted?: boolean;
  groupProjectsByTeam?: boolean;
}): AutoFillChecklistRecord[] {
  const {
    kind,
    rows,
    onlySubmitted = true,
    groupProjectsByTeam = kind === "PROJECT",
  } = params;
  const filteredRows = onlySubmitted ? rows.filter((r) => r.submitted) : rows;

  const output: AutoFillChecklistRecord[] = [];
  const seenProjectSubmissionIds = new Set<string>();

  for (const row of filteredRows) {
    const latest = row.latestSubmission;
    if (
      kind === "PROJECT" &&
      groupProjectsByTeam &&
      row.submitted &&
      latest?.submissionId
    ) {
      if (seenProjectSubmissionIds.has(latest.submissionId)) {
        continue;
      }
      seenProjectSubmissionIds.add(latest.submissionId);
    }

    const fallbackMemberLabel = row.student.rollNumber
      ? `${row.student.name} (${row.student.rollNumber})`
      : row.student.name;

    const statusText = row.submitted
      ? "Submitted"
      : row.student.isPendingInvite
        ? "Pending Signup"
        : "Not Submitted";

    const hierarchy =
      row.hierarchyColumns ??
      extractHierarchyColumnValues([], row.sectionLabels);

    output.push({
      sno: output.length + 1,
      name: row.student.name,
      rollNo: row.student.rollNumber ?? "",
      teamName: latest?.teamMembersLabel?.trim() || fallbackMemberLabel,
      title: latest?.title ?? "",
      submittedDate: latest ? formatCsvTimestamp(latest.createdAt) : "",
      githubUrl: latest?.githubUrl?.trim() || "",
      websiteUrl: latest?.websiteUrl?.trim() || "",
      status: statusText,
      regulation: hierarchy.regulation,
      department: hierarchy.department,
      batch: hierarchy.batch,
      year: hierarchy.year,
      section: hierarchy.section || row.sectionLabels.join(" | "),
    });
  }

  return output;
}

/**
 * Serializes section submission checklist rows into UTF-8 CSV with Excel BOM.
 */
export function buildSubmissionChecklistCsv(params: {
  kind: "PPT" | "PROJECT";
  rows: ReadonlyArray<StudentChecklistRow>;
}): string {
  const headers =
    params.kind === "PROJECT"
      ? [
          "Roll Number",
          "Student Name",
          "Role",
          "Email",
          "Username",
          "Regulation",
          "Department",
          "Batch",
          "Year",
          "Section",
          "Submission Status",
          "Team Role",
          "Project Count",
          "Team Members",
          "Latest Project Title",
          "GitHub Link",
          "Website Link",
          "Project Details",
          "Project Status",
          "Submitted Date",
        ]
      : [
          "Roll Number",
          "Student Name",
          "Role",
          "Email",
          "Username",
          "Regulation",
          "Department",
          "Batch",
          "Year",
          "Section",
          "Submission Status",
          "PPT Count",
          "Latest PPT Title",
          "File / Deck",
          "Review Status",
          "Submitted Date",
        ];

  const lines: string[] = [headers.map(escapeCsvCell).join(",")];

  for (const row of params.rows) {
    const statusText = row.submitted
      ? "Submitted"
      : row.student.isPendingInvite
        ? "Pending Signup (Not Submitted)"
        : "Not Submitted";
    const latest = row.latestSubmission;
    const submittedDate = latest
      ? formatCsvTimestamp(latest.createdAt)
      : "";
    const hierarchy =
      row.hierarchyColumns ??
      extractHierarchyColumnValues([], row.sectionLabels);
    const baseCols = [
      row.student.rollNumber ?? "",
      row.student.name,
      row.student.roleName,
      row.student.email,
      row.student.username ? `@${row.student.username}` : "",
      hierarchy.regulation,
      hierarchy.department,
      hierarchy.batch,
      hierarchy.year,
      hierarchy.section,
      statusText,
    ];

    const itemCols =
      params.kind === "PROJECT"
        ? [
            latest?.teamRole ?? "",
            row.submissionCount,
            latest?.teamMembersLabel ?? "",
            latest?.title ?? "",
            latest?.githubUrl ?? "",
            latest?.websiteUrl ?? "",
            latest?.detailLabel ?? "",
            latest?.statusLabel ?? "",
            submittedDate,
          ]
        : [
            row.submissionCount,
            latest?.title ?? "",
            latest?.detailLabel ?? "",
            latest?.statusLabel ?? "",
            submittedDate,
          ];

    lines.push([...baseCols, ...itemCols].map(escapeCsvCell).join(","));
  }

  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

export function buildRosterCsvFilename(params: {
  kind: "PPT" | "PROJECT";
  sections: ReadonlyArray<SectionHierarchyOption>;
  scopeFilter: AcademicScopeSelection;
  statusFilter?: "ALL" | "SUBMITTED" | "NOT_SUBMITTED";
}): string {
  const prefix = params.kind === "PPT" ? "ppt" : "project";
  const slugify = (text: string) =>
    text
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");

  let scopePart = "all-sections";
  if (params.scopeFilter.sectionId) {
    const sec = params.sections.find((s) => s.id === params.scopeFilter.sectionId);
    if (sec) {
      scopePart = slugify(`${sec.batchName}-${sec.yearLabel}-${sec.name}`);
    }
  } else if (params.scopeFilter.yearId) {
    const sec = params.sections.find((s) => s.yearId === params.scopeFilter.yearId);
    if (sec) {
      scopePart = slugify(`${sec.batchName}-${sec.yearLabel}`);
    }
  } else if (params.scopeFilter.batchId) {
    const sec = params.sections.find((s) => s.batchId === params.scopeFilter.batchId);
    if (sec) {
      scopePart = slugify(sec.batchName);
    }
  } else if (params.scopeFilter.departmentId) {
    const sec = params.sections.find(
      (s) => s.departmentId === params.scopeFilter.departmentId
    );
    if (sec?.departmentCode) {
      scopePart = slugify(sec.departmentCode);
    }
  }

  const suffix =
    params.statusFilter && params.statusFilter !== "ALL"
      ? `-${params.statusFilter.toLowerCase()}`
      : "";
  return `${prefix}-submissions-${scopePart || "section"}${suffix}.csv`;
}

export function triggerCsvDownload(filename: string, csvContent: string) {
  if (typeof window === "undefined") return;
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
