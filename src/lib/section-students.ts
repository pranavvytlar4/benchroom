import {
  matchesAcademicScopeFilter,
  type AcademicScopeSelection,
  type SectionHierarchyOption,
} from "@/lib/academic-hierarchy";
import {
  escapeCsvCell,
  extractHierarchyColumnValues,
  type HierarchyColumnValues,
  type SectionStudentRosterEntry,
} from "@/lib/submission-roster";

export type StudentAccountStatusFilter = "ALL" | "ACTIVE" | "PENDING";

export interface SectionStudentDirectoryRow {
  student: SectionStudentRosterEntry;
  sectionLabels: string[];
  sectionShortNames: string[];
  hierarchyColumns?: HierarchyColumnValues;
}

export interface SectionStudentDirectoryResult {
  rows: SectionStudentDirectoryRow[];
  scopedTotalCount: number;
  activeCount: number;
  pendingCount: number;
  crCount: number;
  matchingSectionCount: number;
}

/**
 * Picks an initial Department → Batch → Year → Section scope for the Faculty Students directory
 * so a single section's student roster is immediately displayed when sections exist.
 */
export function getInitialSectionStudentScope(
  sections: ReadonlyArray<SectionHierarchyOption>,
  defaultSectionId?: string | null
): AcademicScopeSelection {
  const initial =
    (defaultSectionId
      ? sections.find((s) => s.id === defaultSectionId)
      : undefined) ?? sections[0];
  if (!initial) {
    return {
      departmentId: "",
      batchId: "",
      yearId: "",
      sectionId: "",
    };
  }
  return {
    departmentId: initial.departmentId ?? "",
    batchId: initial.batchId,
    yearId: initial.yearId,
    sectionId: initial.id,
  };
}

/**
 * Sorts students consistently by roll number (natural numeric order) then name.
 */
export function compareStudentsByRollAndName(
  a: SectionStudentRosterEntry,
  b: SectionStudentRosterEntry
): number {
  const rollA = a.rollNumber?.trim() ?? "";
  const rollB = b.rollNumber?.trim() ?? "";
  if (rollA && rollB && rollA !== rollB) {
    return rollA.localeCompare(rollB, undefined, {
      numeric: true,
      sensitivity: "base",
    });
  }
  if (Boolean(rollA) !== Boolean(rollB)) {
    return rollA ? -1 : 1;
  }
  return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
}

function getScopedMatchingSections(
  sections: ReadonlyArray<SectionHierarchyOption>,
  scopeFilter: AcademicScopeSelection
): SectionHierarchyOption[] {
  return sections.filter((sec) =>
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
  );
}

/**
 * Filters and enriches section students within the selected Department/Batch/Year/Section scope,
 * account status, and text query.
 */
export function filterSectionStudentDirectory(params: {
  students: ReadonlyArray<SectionStudentRosterEntry>;
  sections: ReadonlyArray<SectionHierarchyOption>;
  scopeFilter: AcademicScopeSelection;
  query?: string;
  statusFilter?: StudentAccountStatusFilter;
}): SectionStudentDirectoryResult {
  const {
    students,
    sections,
    scopeFilter,
    query = "",
    statusFilter = "ALL",
  } = params;

  const sectionsById = new Map(sections.map((sec) => [sec.id, sec]));
  const matchingSections = getScopedMatchingSections(sections, scopeFilter);
  const matchingSectionIds = new Set(matchingSections.map((sec) => sec.id));
  const hasScopeFilter = Boolean(
    scopeFilter.departmentId ||
      scopeFilter.batchId ||
      scopeFilter.yearId ||
      scopeFilter.sectionId
  );

  const scopedStudents = (
    hasScopeFilter
      ? students.filter((student) =>
          student.sectionIds.some((secId) => matchingSectionIds.has(secId))
        )
      : [...students]
  ).sort(compareStudentsByRollAndName);

  const activeCount = scopedStudents.filter((s) => !s.isPendingInvite).length;
  const pendingCount = scopedStudents.length - activeCount;
  const crCount = scopedStudents.filter((s) => s.roleName === "CR").length;

  const normalizedQuery = query.trim().toLowerCase();

  const rows: SectionStudentDirectoryRow[] = [];
  for (const student of scopedStudents) {
    if (statusFilter === "ACTIVE" && student.isPendingInvite) continue;
    if (statusFilter === "PENDING" && !student.isPendingInvite) continue;

    const relevantSectionIds = hasScopeFilter
      ? student.sectionIds.filter((secId) => matchingSectionIds.has(secId))
      : student.sectionIds;

    const sectionMetaList = relevantSectionIds
      .map((id) => sectionsById.get(id))
      .filter((sec): sec is SectionHierarchyOption => Boolean(sec));

    const sectionLabels = sectionMetaList.map((sec) => sec.label);
    const sectionShortNames = sectionMetaList.map((sec) => sec.name);
    const hierarchyColumns = extractHierarchyColumnValues(
      sectionMetaList,
      sectionLabels
    );

    if (normalizedQuery) {
      const haystack = [
        student.rollNumber ?? "",
        student.name,
        student.email,
        student.username ? `@${student.username}` : "",
        student.username ?? "",
        student.roleName,
        ...sectionLabels,
      ]
        .join(" ")
        .toLowerCase();

      if (!haystack.includes(normalizedQuery)) {
        continue;
      }
    }

    rows.push({
      student,
      sectionLabels,
      sectionShortNames,
      hierarchyColumns,
    });
  }

  return {
    rows,
    scopedTotalCount: scopedStudents.length,
    activeCount,
    pendingCount,
    crCount,
    matchingSectionCount: matchingSections.length,
  };
}

/**
 * Formats a concise readable description of the currently selected student directory scope.
 */
export function describeStudentDirectoryScope(
  sections: ReadonlyArray<SectionHierarchyOption>,
  scopeFilter: AcademicScopeSelection
): string {
  if (scopeFilter.sectionId) {
    const sec = sections.find((s) => s.id === scopeFilter.sectionId);
    if (sec) return sec.label;
  }
  if (scopeFilter.yearId) {
    const sec = sections.find((s) => s.yearId === scopeFilter.yearId);
    if (sec) {
      const dept = sec.departmentCode ? `${sec.departmentCode} · ` : "";
      return `${dept}${sec.batchName} · ${sec.yearLabel} (All sections)`;
    }
  }
  if (scopeFilter.batchId) {
    const sec = sections.find((s) => s.batchId === scopeFilter.batchId);
    if (sec) {
      const dept = sec.departmentCode ? `${sec.departmentCode} · ` : "";
      return `${dept}${sec.batchName} (All years & sections)`;
    }
  }
  if (scopeFilter.departmentId) {
    const sec = sections.find((s) => s.departmentId === scopeFilter.departmentId);
    if (sec?.departmentCode) {
      return `${sec.departmentCode} (All batches & sections)`;
    }
  }
  return "All authorized sections";
}

/**
 * Serializes filtered section students into a UTF-8 CSV with Excel BOM.
 */
export function buildSectionStudentsCsv(
  rows: ReadonlyArray<SectionStudentDirectoryRow>
): string {
  const headers = [
    "Roll Number",
    "Student Name",
    "Role",
    "Username",
    "Email",
    "Regulation",
    "Department",
    "Batch",
    "Year",
    "Section",
    "Account Status",
  ];
  const lines = [headers.map(escapeCsvCell).join(",")];

  for (const row of rows) {
    const hierarchy =
      row.hierarchyColumns ??
      extractHierarchyColumnValues([], row.sectionLabels);
    const cols = [
      row.student.rollNumber ?? "",
      row.student.name,
      row.student.roleName,
      row.student.username ? `@${row.student.username}` : "",
      row.student.email,
      hierarchy.regulation,
      hierarchy.department,
      hierarchy.batch,
      hierarchy.year,
      hierarchy.section,
      row.student.isPendingInvite ? "Pending Invite" : "Active",
    ];
    lines.push(cols.map(escapeCsvCell).join(","));
  }

  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

/**
 * Builds a clean filename for exporting the current section student roster CSV.
 */
export function buildSectionStudentsCsvFilename(params: {
  sections: ReadonlyArray<SectionHierarchyOption>;
  scopeFilter: AcademicScopeSelection;
}): string {
  const slugify = (value: string) =>
    value
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");

  const sec = params.scopeFilter.sectionId
    ? params.sections.find((s) => s.id === params.scopeFilter.sectionId)
    : params.scopeFilter.yearId
      ? params.sections.find((s) => s.yearId === params.scopeFilter.yearId)
      : params.scopeFilter.batchId
        ? params.sections.find((s) => s.batchId === params.scopeFilter.batchId)
        : params.scopeFilter.departmentId
          ? params.sections.find(
              (s) => s.departmentId === params.scopeFilter.departmentId
            )
          : undefined;

  let scopePart = "all-sections";
  if (params.scopeFilter.sectionId && sec) {
    scopePart = slugify(
      `${sec.departmentCode ?? ""}-${sec.batchName}-${sec.yearLabel}-${sec.name}`
    );
  } else if (params.scopeFilter.yearId && sec) {
    scopePart = slugify(
      `${sec.departmentCode ?? ""}-${sec.batchName}-${sec.yearLabel}`
    );
  } else if (params.scopeFilter.batchId && sec) {
    scopePart = slugify(`${sec.departmentCode ?? ""}-${sec.batchName}`);
  } else if (params.scopeFilter.departmentId && sec?.departmentCode) {
    scopePart = slugify(sec.departmentCode);
  }

  return `students-${scopePart || "section"}.csv`;
}
