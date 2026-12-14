"use client";

import { useMemo } from "react";
import { StudioSelect } from "@/components/ui/studio-select";
import {
  getBatchOptions,
  getDepartmentOptions,
  getRegulationOptions,
  getSectionOptions,
  getYearOptions,
  updateCascadingAcademicScope,
  type AcademicScopeSelection,
  type SectionHierarchyOption,
} from "@/lib/academic-hierarchy";

interface AcademicScopeSelectorsProps {
  sections: ReadonlyArray<SectionHierarchyOption>;
  value: AcademicScopeSelection;
  onChange: (next: AcademicScopeSelection) => void;
  mode: "form" | "filter";
  includeRegulation?: boolean;
  includeDepartment?: boolean;
  required?: boolean;
  disabled?: boolean;
}

export function AcademicScopeSelectors({
  sections,
  value,
  onChange,
  mode,
  includeRegulation = false,
  includeDepartment = false,
  required = false,
  disabled = false,
}: AcademicScopeSelectorsProps) {
  const regulations = useMemo(
    () => (includeRegulation ? getRegulationOptions(sections) : []),
    [includeRegulation, sections]
  );
  const effectiveRegulationId = includeRegulation
    ? (value.regulationId ?? "")
    : undefined;
  const departments = useMemo(
    () =>
      includeDepartment
        ? getDepartmentOptions(sections, effectiveRegulationId || undefined)
        : [],
    [includeDepartment, sections, effectiveRegulationId]
  );
  const effectiveDepartmentId = includeDepartment
    ? (value.departmentId ?? "")
    : undefined;
  const batches = useMemo(
    () =>
      getBatchOptions(
        sections,
        effectiveDepartmentId || undefined,
        effectiveRegulationId || undefined
      ),
    [sections, effectiveDepartmentId, effectiveRegulationId]
  );
  const years = useMemo(
    () =>
      getYearOptions(
        sections,
        value.batchId,
        effectiveDepartmentId || undefined,
        effectiveRegulationId || undefined
      ),
    [sections, value.batchId, effectiveDepartmentId, effectiveRegulationId]
  );
  const filteredSections = useMemo(
    () =>
      getSectionOptions(
        sections,
        value.batchId,
        value.yearId,
        effectiveDepartmentId || undefined,
        effectiveRegulationId || undefined
      ),
    [
      sections,
      value.batchId,
      value.yearId,
      effectiveDepartmentId,
      effectiveRegulationId,
    ]
  );

  function handleFieldChange(
    field: "regulationId" | "departmentId" | "batchId" | "yearId" | "sectionId",
    nextValue: string
  ) {
    onChange(
      updateCascadingAcademicScope(sections, value, field, nextValue, mode)
    );
  }

  if (mode === "filter") {
    return (
      <>
        {includeRegulation && regulations.length > 0 && (
          <StudioSelect
            aria-label="Filter by regulation"
            value={effectiveRegulationId ?? ""}
            disabled={disabled}
            onChange={(e) => handleFieldChange("regulationId", e.target.value)}
            className="text-xs"
          >
            <option value="">All regulations</option>
            {regulations.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label}
              </option>
            ))}
          </StudioSelect>
        )}

        {includeDepartment && departments.length > 0 && (
          <StudioSelect
            aria-label="Filter by department"
            value={effectiveDepartmentId ?? ""}
            disabled={disabled}
            onChange={(e) => handleFieldChange("departmentId", e.target.value)}
            className="text-xs"
          >
            <option value="">All departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.label}
              </option>
            ))}
          </StudioSelect>
        )}

        <StudioSelect
          aria-label="Filter by batch"
          value={value.batchId}
          disabled={disabled || batches.length === 0}
          onChange={(e) => handleFieldChange("batchId", e.target.value)}
          className="text-xs"
        >
          <option value="">All batches</option>
          {batches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.label}
            </option>
          ))}
        </StudioSelect>

        <StudioSelect
          aria-label="Filter by year"
          value={value.yearId}
          disabled={disabled || years.length === 0}
          onChange={(e) => handleFieldChange("yearId", e.target.value)}
          className="text-xs"
        >
          <option value="">All years</option>
          {years.map((y) => (
            <option key={y.id} value={y.id}>
              {y.label}
            </option>
          ))}
        </StudioSelect>

        <StudioSelect
          aria-label="Filter by section"
          value={value.sectionId}
          disabled={disabled || filteredSections.length === 0}
          onChange={(e) => handleFieldChange("sectionId", e.target.value)}
          className="text-xs"
        >
          <option value="">All sections</option>
          {filteredSections.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </StudioSelect>
      </>
    );
  }

  const reqMark = required ? " *" : "";
  const regulationSelected =
    !includeRegulation ||
    regulations.length === 0 ||
    Boolean(effectiveRegulationId);
  const departmentSelected = !includeDepartment || Boolean(effectiveDepartmentId);
  const showRegField = includeRegulation && regulations.length > 0;
  const gridColsClass =
    showRegField && includeDepartment
      ? "sm:grid-cols-2 lg:grid-cols-5"
      : includeDepartment || showRegField
        ? "sm:grid-cols-2 lg:grid-cols-4"
        : "sm:grid-cols-3";

  return (
    <div className={`grid gap-4 ${gridColsClass}`}>
      {showRegField && (
        <div>
          <label className="block text-xs font-medium text-ink-muted">
            Regulation{reqMark}
          </label>
          <StudioSelect
            aria-label="Select regulation"
            required={required}
            disabled={disabled || regulations.length === 0}
            value={effectiveRegulationId ?? ""}
            onChange={(e) => handleFieldChange("regulationId", e.target.value)}
            className="mt-1.5 w-full text-xs"
          >
            <option value="">
              {regulations.length === 0
                ? "No regulations created yet"
                : "Select regulation"}
            </option>
            {regulations.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label}
              </option>
            ))}
          </StudioSelect>
        </div>
      )}

      {includeDepartment && (
        <div>
          <label className="block text-xs font-medium text-ink-muted">
            Department{reqMark}
          </label>
          <StudioSelect
            aria-label="Select department"
            required={required}
            disabled={disabled || !regulationSelected || departments.length === 0}
            value={effectiveDepartmentId ?? ""}
            onChange={(e) => handleFieldChange("departmentId", e.target.value)}
            className="mt-1.5 w-full text-xs"
          >
            <option value="">
              {!regulationSelected
                ? "Select regulation first"
                : departments.length === 0
                  ? "No departments in regulation"
                  : "Select department"}
            </option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.label}
              </option>
            ))}
          </StudioSelect>
        </div>
      )}

      <div>
        <label className="block text-xs font-medium text-ink-muted">
          Batch{reqMark}
        </label>
        <StudioSelect
          aria-label="Select batch"
          required={required}
          disabled={disabled || !departmentSelected || batches.length === 0}
          value={value.batchId}
          onChange={(e) => handleFieldChange("batchId", e.target.value)}
          className="mt-1.5 w-full text-xs"
        >
          <option value="">
            {!departmentSelected
              ? "Select department first"
              : batches.length === 0
                ? "No batches created yet"
                : "Select batch"}
          </option>
          {batches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.label}
            </option>
          ))}
        </StudioSelect>
      </div>

      <div>
        <label className="block text-xs font-medium text-ink-muted">
          Year{reqMark}
        </label>
        <StudioSelect
          aria-label="Select year"
          required={required}
          disabled={disabled || !value.batchId || years.length === 0}
          value={value.yearId}
          onChange={(e) => handleFieldChange("yearId", e.target.value)}
          className="mt-1.5 w-full text-xs"
        >
          <option value="">
            {!value.batchId
              ? "Select batch first"
              : years.length === 0
                ? "No years in batch"
                : "Select year"}
          </option>
          {years.map((y) => (
            <option key={y.id} value={y.id}>
              {y.label}
            </option>
          ))}
        </StudioSelect>
      </div>

      <div>
        <label className="block text-xs font-medium text-ink-muted">
          Section{reqMark}
        </label>
        <StudioSelect
          aria-label="Select section"
          required={required}
          disabled={
            disabled ||
            !departmentSelected ||
            !value.batchId ||
            !value.yearId ||
            filteredSections.length === 0
          }
          value={value.sectionId}
          onChange={(e) => handleFieldChange("sectionId", e.target.value)}
          className="mt-1.5 w-full text-xs"
        >
          <option value="">
            {!value.yearId
              ? "Select year first"
              : filteredSections.length === 0
                ? "No sections in year"
                : "Select section"}
          </option>
          {filteredSections.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </StudioSelect>
      </div>
    </div>
  );
}
