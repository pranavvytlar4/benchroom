export interface SectionHierarchyOption {
  id: string;
  name: string;
  label: string;
  yearId: string;
  yearNumber: number;
  yearLabel: string;
  batchId: string;
  batchName: string;
  departmentId?: string;
  departmentCode?: string;
  regulationId?: string;
  regulationName?: string;
}

export interface RegulationSelectOption {
  id: string;
  name: string;
  label: string;
}

export interface DepartmentSelectOption {
  id: string;
  code: string;
  label: string;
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
  regulationId?: string;
  departmentId?: string;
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
 * Extracts unique regulation choices from authorized sections.
 */
export function getRegulationOptions(
  sections: ReadonlyArray<SectionHierarchyOption>
): RegulationSelectOption[] {
  const seen = new Map<string, RegulationSelectOption>();
  for (const sec of sections) {
    const id = sec.regulationId;
    if (!id || seen.has(id)) continue;
    const name = sec.regulationName ?? id;
    seen.set(id, { id, name, label: name });
  }
  return Array.from(seen.values());
}

/**
 * Extracts unique department choices filtered by optional regulationId.
 */
export function getDepartmentOptions(
  sections: ReadonlyArray<SectionHierarchyOption>,
  regulationId?: string
): DepartmentSelectOption[] {
  const scoped = regulationId
    ? sections.filter((s) => s.regulationId === regulationId)
    : sections;
  const uniqueRegs = new Set(
    scoped.map((s) => s.regulationName).filter(Boolean)
  );
  const showRegulation = !regulationId && uniqueRegs.size > 1;

  const seen = new Map<string, DepartmentSelectOption>();
  for (const sec of scoped) {
    const id = sec.departmentId;
    if (!id || seen.has(id)) continue;
    const code = sec.departmentCode ?? id;
    const label =
      showRegulation && sec.regulationName
        ? `${code} (${sec.regulationName})`
        : code;
    seen.set(id, { id, code, label });
  }
  return Array.from(seen.values());
}

/**
 * Extracts unique batch choices filtered by optional departmentId and regulationId.
 */
export function getBatchOptions(
  sections: ReadonlyArray<SectionHierarchyOption>,
  departmentId?: string,
  regulationId?: string
): BatchSelectOption[] {
  const scoped = sections.filter(
    (s) =>
      (!regulationId || s.regulationId === regulationId) &&
      (!departmentId || s.departmentId === departmentId)
  );

  const uniqueRegs = new Set(
    scoped.map((s) => s.regulationName).filter(Boolean)
  );
  const showRegulation = !regulationId && uniqueRegs.size > 1;

  const seen = new Map<string, BatchSelectOption>();
  for (const sec of scoped) {
    if (seen.has(sec.batchId)) continue;
    const deptPart =
      !departmentId && sec.departmentCode ? ` · ${sec.departmentCode}` : "";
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
 * Extracts unique year choices filtered by optional batchId / departmentId / regulationId, sorted by yearNumber.
 */
export function getYearOptions(
  sections: ReadonlyArray<SectionHierarchyOption>,
  batchId?: string,
  departmentId?: string,
  regulationId?: string
): YearSelectOption[] {
  const scoped = sections.filter(
    (s) =>
      (!regulationId || s.regulationId === regulationId) &&
      (!departmentId || s.departmentId === departmentId) &&
      (!batchId || s.batchId === batchId)
  );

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
 * Extracts section choices filtered by optional batchId, yearId, departmentId, and regulationId.
 */
export function getSectionOptions(
  sections: ReadonlyArray<SectionHierarchyOption>,
  batchId?: string,
  yearId?: string,
  departmentId?: string,
  regulationId?: string
): SectionSelectOption[] {
  return sections
    .filter(
      (sec) =>
        (!regulationId || sec.regulationId === regulationId) &&
        (!departmentId || sec.departmentId === departmentId) &&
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
  field: "regulationId" | "departmentId" | "batchId" | "yearId" | "sectionId",
  value: string,
  mode: "form" | "filter"
): AcademicScopeSelection {
  if (mode === "form") {
    if (field === "regulationId") {
      return {
        regulationId: value,
        departmentId: "",
        batchId: "",
        yearId: "",
        sectionId: "",
      };
    }
    if (field === "departmentId") {
      const match = sections.find((s) => s.departmentId === value);
      return {
        regulationId: match?.regulationId ?? current.regulationId,
        departmentId: value,
        batchId: "",
        yearId: "",
        sectionId: "",
      };
    }
    if (field === "batchId") {
      const match = sections.find((s) => s.batchId === value);
      return {
        regulationId: match?.regulationId ?? current.regulationId,
        departmentId: match?.departmentId ?? current.departmentId,
        batchId: value,
        yearId: "",
        sectionId: "",
      };
    }
    if (field === "yearId") {
      const match = sections.find((s) => s.yearId === value);
      return {
        regulationId: match?.regulationId ?? current.regulationId,
        departmentId: match?.departmentId ?? current.departmentId,
        batchId: match?.batchId ?? current.batchId,
        yearId: value,
        sectionId: "",
      };
    }
    const sec = sections.find((s) => s.id === value);
    return {
      regulationId: sec?.regulationId ?? current.regulationId,
      departmentId: sec?.departmentId ?? current.departmentId,
      batchId: sec?.batchId ?? current.batchId,
      yearId: sec?.yearId ?? current.yearId,
      sectionId: value,
    };
  }

  // Filter mode
  if (field === "regulationId") {
    if (!value) {
      return {
        regulationId: "",
        departmentId: "",
        batchId: "",
        yearId: "",
        sectionId: "",
      };
    }
    const deptStillValid =
      Boolean(current.departmentId) &&
      sections.some(
        (s) => s.regulationId === value && s.departmentId === current.departmentId
      );
    const batchStillValid =
      Boolean(current.batchId) &&
      sections.some((s) => s.regulationId === value && s.batchId === current.batchId);
    const yearStillValid =
      Boolean(current.yearId) &&
      sections.some((s) => s.regulationId === value && s.yearId === current.yearId);
    const sectionStillValid =
      Boolean(current.sectionId) &&
      sections.some((s) => s.regulationId === value && s.id === current.sectionId);
    return {
      regulationId: value,
      departmentId: deptStillValid ? current.departmentId : "",
      batchId: batchStillValid ? current.batchId : "",
      yearId: yearStillValid ? current.yearId : "",
      sectionId: sectionStillValid ? current.sectionId : "",
    };
  }

  if (field === "departmentId") {
    if (!value) {
      return {
        ...(current.regulationId !== undefined
          ? { regulationId: current.regulationId }
          : {}),
        departmentId: "",
        batchId: "",
        yearId: "",
        sectionId: "",
      };
    }
    const match = sections.find((s) => s.departmentId === value);
    const batchStillValid =
      Boolean(current.batchId) &&
      sections.some((s) => s.departmentId === value && s.batchId === current.batchId);
    const yearStillValid =
      Boolean(current.yearId) &&
      sections.some((s) => s.departmentId === value && s.yearId === current.yearId);
    const sectionStillValid =
      Boolean(current.sectionId) &&
      sections.some((s) => s.departmentId === value && s.id === current.sectionId);
    const nextReg = current.regulationId || match?.regulationId;
    return {
      ...(nextReg !== undefined ? { regulationId: nextReg } : {}),
      departmentId: value,
      batchId: batchStillValid ? current.batchId : "",
      yearId: yearStillValid ? current.yearId : "",
      sectionId: sectionStillValid ? current.sectionId : "",
    };
  }

  if (field === "batchId") {
    if (!value) {
      return {
        ...(current.regulationId !== undefined
          ? { regulationId: current.regulationId }
          : {}),
        departmentId: current.departmentId ?? "",
        batchId: "",
        yearId: "",
        sectionId: "",
      };
    }
    const match = sections.find((s) => s.batchId === value);
    const yearStillValid =
      Boolean(current.yearId) &&
      sections.some((s) => s.batchId === value && s.yearId === current.yearId);
    const sectionStillValid =
      Boolean(current.sectionId) &&
      sections.some((s) => s.batchId === value && s.id === current.sectionId);
    const nextReg = current.regulationId || match?.regulationId;
    return {
      ...(nextReg !== undefined ? { regulationId: nextReg } : {}),
      departmentId: current.departmentId || match?.departmentId || "",
      batchId: value,
      yearId: yearStillValid ? current.yearId : "",
      sectionId: sectionStillValid ? current.sectionId : "",
    };
  }

  if (field === "yearId") {
    if (!value) {
      return {
        ...(current.regulationId !== undefined
          ? { regulationId: current.regulationId }
          : {}),
        departmentId: current.departmentId ?? "",
        batchId: current.batchId,
        yearId: "",
        sectionId: "",
      };
    }
    const match = sections.find((s) => s.yearId === value);
    const sectionStillValid =
      Boolean(current.sectionId) &&
      sections.some((s) => s.yearId === value && s.id === current.sectionId);
    const nextReg = current.regulationId || match?.regulationId;
    return {
      ...(nextReg !== undefined ? { regulationId: nextReg } : {}),
      departmentId: current.departmentId || match?.departmentId || "",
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
  const nextReg = sec?.regulationId ?? current.regulationId;
  const nextDept = sec?.departmentId ?? current.departmentId;
  return {
    ...(nextReg !== undefined ? { regulationId: nextReg } : {}),
    ...(nextDept !== undefined ? { departmentId: nextDept } : {}),
    batchId: sec?.batchId ?? current.batchId,
    yearId: sec?.yearId ?? current.yearId,
    sectionId: value,
  };
}

/**
 * Matches a PPT, Project, Member, or Subject against the active Regulation/Department/Batch/Year/Section filters.
 */
export function matchesAcademicScopeFilter(
  sections: ReadonlyArray<SectionHierarchyOption>,
  item: {
    regulationId?: string | null;
    departmentId?: string | null;
    batchId?: string | null;
    yearId?: string | null;
    sectionId?: string | null;
  },
  filter: AcademicScopeSelection
): boolean {
  if (
    !filter.regulationId &&
    !filter.departmentId &&
    !filter.batchId &&
    !filter.yearId &&
    !filter.sectionId
  ) {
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
  const resolvedDepartmentId =
    item.departmentId ?? sectionMeta?.departmentId ?? null;
  const resolvedRegulationId =
    item.regulationId ?? sectionMeta?.regulationId ?? null;

  if (filter.yearId && resolvedYearId !== filter.yearId) {
    return false;
  }
  if (filter.batchId && resolvedBatchId !== filter.batchId) {
    return false;
  }
  if (filter.departmentId && resolvedDepartmentId !== filter.departmentId) {
    return false;
  }
  if (filter.regulationId && resolvedRegulationId !== filter.regulationId) {
    return false;
  }
  return true;
}

/**
 * Filters faculty options to members eligible for all target department IDs
 * (ORG-scoped admins/owners plus faculty/HODs belonging to those departments).
 */
export function getEligibleFacultyForDepartments<
  T extends {
    id: string;
    scopeType?: string;
    departmentIds?: ReadonlyArray<string>;
  },
>(faculty: ReadonlyArray<T>, targetDepartmentIds: ReadonlyArray<string>): T[] {
  const uniqueDepts = Array.from(new Set(targetDepartmentIds.filter(Boolean)));
  if (uniqueDepts.length === 0) {
    return [...faculty];
  }
  return faculty.filter((f) => {
    if (f.scopeType === "ORG") {
      return true;
    }
    if (!f.departmentIds) {
      return true;
    }
    return uniqueDepts.every((deptId) => f.departmentIds!.includes(deptId));
  });
}

/**
 * Filters faculty options strictly against specific target sections (or fallback department IDs),
 * handling ORG, REGULATION, DEPARTMENT, BATCH, YEAR, and multi-SECTION faculty assignments.
 */
export function getEligibleFacultyForTargetSections<
  T extends {
    id: string;
    scopeType?: string;
    scopeId?: string | null;
    departmentIds?: ReadonlyArray<string>;
    sectionIds?: ReadonlyArray<string>;
  },
>(
  faculty: ReadonlyArray<T>,
  sections: ReadonlyArray<SectionHierarchyOption>,
  targetSectionIds: ReadonlyArray<string>,
  fallbackDepartmentIds: ReadonlyArray<string> = []
): T[] {
  const uniqueSecIds = Array.from(new Set(targetSectionIds.filter(Boolean)));
  if (uniqueSecIds.length === 0) {
    return getEligibleFacultyForDepartments(faculty, fallbackDepartmentIds);
  }

  const sectionById = new Map(sections.map((s) => [s.id, s]));
  const targetSections = uniqueSecIds
    .map((id) => sectionById.get(id))
    .filter((s): s is SectionHierarchyOption => Boolean(s));

  if (targetSections.length === 0) {
    return getEligibleFacultyForDepartments(faculty, fallbackDepartmentIds);
  }

  return faculty.filter((f) => {
    if (f.scopeType === "ORG") {
      return true;
    }
    if (f.scopeType === "REGULATION") {
      return Boolean(
        f.scopeId &&
          targetSections.every((sec) => sec.regulationId === f.scopeId)
      );
    }
    if (f.scopeType === "BATCH") {
      return Boolean(
        f.scopeId && targetSections.every((sec) => sec.batchId === f.scopeId)
      );
    }
    if (f.scopeType === "YEAR") {
      return Boolean(
        f.scopeId && targetSections.every((sec) => sec.yearId === f.scopeId)
      );
    }
    if (f.scopeType === "SECTION") {
      if (f.sectionIds && f.sectionIds.length > 0) {
        return uniqueSecIds.every((id) => f.sectionIds!.includes(id));
      }
      if (f.scopeId) {
        return uniqueSecIds.every((id) => id === f.scopeId);
      }
      return false;
    }
    if (!f.departmentIds) {
      return true;
    }
    return targetSections.every(
      (sec) => sec.departmentId && f.departmentIds!.includes(sec.departmentId)
    );
  });
}
