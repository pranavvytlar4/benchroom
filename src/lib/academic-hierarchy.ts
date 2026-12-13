export interface SectionHierarchyOption {
  id: string;
  name: string;
  label: string;
  yearId: string;
  yearNumber: number;
  yearLabel: string;
  batchId: string;
  batchName: string;
  departmentCode?: string;
  regulationName?: string;
}

export interface BatchSelectOption {
  id: string;
  name: string;
  label: string;
}

export interface YearSelectOption {
  id: string;
  yearNumber: number;
  batchId: string;
  shortLabel: string;
  label: string;
}

export interface SectionSelectOption {
  id: string;
  name: string;
  batchId: string;
  yearId: string;
  yearNumber: number;
  label: string;
}

export interface AcademicScopeSelection {
  batchId: string;
  yearId: string;
  sectionId: string;
}

function formatShortSectionName(name: string): string {
  const trimmed = name.trim();
  if (trimmed.length <= 3 && !trimmed.toLowerCase().startsWith("sec")) {
    return `Section ${trimmed}`;
  }
  return trimmed;
}

/**
 * Extracts unique batch choices from authorized sections.
 */
export function getBatchOptions(
  sections: ReadonlyArray<SectionHierarchyOption>
): BatchSelectOption[] {
  const uniqueRegs = new Set(
    sections.map((s) => s.regulationName).filter(Boolean)
  );
  const showRegulation = uniqueRegs.size > 1;

  const seen = new Map<string, BatchSelectOption>();
  for (const sec of sections) {
    if (seen.has(sec.batchId)) continue;
    const deptPart = sec.departmentCode ? ` · ${sec.departmentCode}` : "";
    const regPart =
      showRegulation && sec.regulationName ? ` (${sec.regulationName})` : "";
    seen.set(sec.batchId, {
      id: sec.batchId,
      name: sec.batchName,
      label: `${sec.batchName}${deptPart}${regPart}`,
    });
  }
  return Array.from(seen.values());
}

/**
 * Extracts unique year choices filtered by optional batchId, sorted by yearNumber.
 */
export function getYearOptions(
  sections: ReadonlyArray<SectionHierarchyOption>,
  batchId?: string
): YearSelectOption[] {
  const scoped = batchId
    ? sections.filter((s) => s.batchId === batchId)
    : sections;

  const seen = new Map<string, YearSelectOption>();
  for (const sec of scoped) {
    if (seen.has(sec.yearId)) continue;
    const batchContext = batchId
      ? ""
      : ` (${sec.batchName}${sec.departmentCode ? ` · ${sec.departmentCode}` : ""})`;
    seen.set(sec.yearId, {
      id: sec.yearId,
      yearNumber: sec.yearNumber,
      batchId: sec.batchId,
      shortLabel: sec.yearLabel,
      label: `${sec.yearLabel}${batchContext}`,
    });
  }

  return Array.from(seen.values()).sort((a, b) => a.yearNumber - b.yearNumber);
}

/**
 * Extracts section choices filtered by optional batchId and yearId.
 */
export function getSectionOptions(
  sections: ReadonlyArray<SectionHierarchyOption>,
  batchId?: string,
  yearId?: string
): SectionSelectOption[] {
  return sections
    .filter(
      (sec) =>
        (!batchId || sec.batchId === batchId) &&
        (!yearId || sec.yearId === yearId)
    )
    .map((sec) => ({
      id: sec.id,
      name: sec.name,
      batchId: sec.batchId,
      yearId: sec.yearId,
      yearNumber: sec.yearNumber,
      label:
        batchId && yearId
          ? formatShortSectionName(sec.name)
          : `${sec.departmentCode ? `${sec.departmentCode} · ` : ""}${sec.batchName} · ${sec.yearLabel} · ${sec.name}`,
    }));
}

/**
 * Builds the initial Batch -> Year -> Section selection.
 * Faculty forms start empty so Faculty explicitly select Batch, Year, and Section.
 */
export function getInitialFormAcademicScope(
  sections: ReadonlyArray<SectionHierarchyOption>,
  params: {
    requireExplicitSelection: boolean;
    defaultSectionId?: string;
  }
): AcademicScopeSelection {
  if (params.requireExplicitSelection) {
    return { batchId: "", yearId: "", sectionId: "" };
  }
  const initial =
    (params.defaultSectionId
      ? sections.find((s) => s.id === params.defaultSectionId)
      : undefined) ?? sections[0];
  if (!initial) {
    return { batchId: "", yearId: "", sectionId: "" };
  }
  return {
    batchId: initial.batchId,
    yearId: initial.yearId,
    sectionId: initial.id,
  };
}

/**
 * Handles cascading state updates when changing Batch/Year/Section.
 * In `form` mode, parent changes reset child fields so explicit choices are preserved.
 * In `filter` mode, child choices auto-sync or clear gracefully.
 */
export function updateCascadingAcademicScope(
  sections: ReadonlyArray<SectionHierarchyOption>,
  current: AcademicScopeSelection,
  field: "batchId" | "yearId" | "sectionId",
  value: string,
  mode: "form" | "filter"
): AcademicScopeSelection {
  if (mode === "form") {
    if (field === "batchId") {
      return { batchId: value, yearId: "", sectionId: "" };
    }
    if (field === "yearId") {
      const match = sections.find((s) => s.yearId === value);
      return {
        batchId: match?.batchId ?? current.batchId,
        yearId: value,
        sectionId: "",
      };
    }
    const sec = sections.find((s) => s.id === value);
    return {
      batchId: sec?.batchId ?? current.batchId,
      yearId: sec?.yearId ?? current.yearId,
      sectionId: value,
    };
  }

  // Filter mode
  if (field === "batchId") {
    if (!value) {
      return { batchId: "", yearId: "", sectionId: "" };
    }
    const yearStillValid =
      Boolean(current.yearId) &&
      sections.some((s) => s.batchId === value && s.yearId === current.yearId);
    const sectionStillValid =
      Boolean(current.sectionId) &&
      sections.some((s) => s.batchId === value && s.id === current.sectionId);
    return {
      batchId: value,
      yearId: yearStillValid ? current.yearId : "",
      sectionId: sectionStillValid ? current.sectionId : "",
    };
  }

  if (field === "yearId") {
    if (!value) {
      return {
        batchId: current.batchId,
        yearId: "",
        sectionId: "",
      };
    }
    const match = sections.find((s) => s.yearId === value);
    const sectionStillValid =
      Boolean(current.sectionId) &&
      sections.some((s) => s.yearId === value && s.id === current.sectionId);
    return {
      batchId: current.batchId || match?.batchId || "",
      yearId: value,
      sectionId: sectionStillValid ? current.sectionId : "",
    };
  }

  if (!value) {
    return {
      ...current,
      sectionId: "",
    };
  }
  const sec = sections.find((s) => s.id === value);
  return {
    batchId: sec?.batchId ?? current.batchId,
    yearId: sec?.yearId ?? current.yearId,
    sectionId: value,
  };
}

/**
 * Matches a PPT, Project, or Subject against the active Batch/Year/Section filters.
 */
export function matchesAcademicScopeFilter(
  sections: ReadonlyArray<SectionHierarchyOption>,
  item: {
    batchId?: string | null;
    yearId?: string | null;
    sectionId?: string | null;
  },
  filter: AcademicScopeSelection
): boolean {
  if (!filter.batchId && !filter.yearId && !filter.sectionId) {
    return true;
  }
  if (filter.sectionId && item.sectionId !== filter.sectionId) {
    return false;
  }
  const sectionMeta = item.sectionId
    ? sections.find((s) => s.id === item.sectionId)
    : undefined;
  const resolvedYearId = item.yearId ?? sectionMeta?.yearId ?? null;
  const resolvedBatchId = item.batchId ?? sectionMeta?.batchId ?? null;

  if (filter.yearId && resolvedYearId !== filter.yearId) {
    return false;
  }
  if (filter.batchId && resolvedBatchId !== filter.batchId) {
    return false;
  }
  return true;
}
