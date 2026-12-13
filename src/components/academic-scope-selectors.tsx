"use client";

import { useMemo } from "react";
import { StudioSelect } from "@/components/ui/studio-select";
import {
  getBatchOptions,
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
  required?: boolean;
  disabled?: boolean;
}

export function AcademicScopeSelectors({
  sections,
  value,
  onChange,
  mode,
  required = false,
  disabled = false,
}: AcademicScopeSelectorsProps) {
  const batches = useMemo(() => getBatchOptions(sections), [sections]);
  const years = useMemo(
    () => getYearOptions(sections, value.batchId),
    [sections, value.batchId]
  );
  const filteredSections = useMemo(
    () => getSectionOptions(sections, value.batchId, value.yearId),
    [sections, value.batchId, value.yearId]
  );

  function handleFieldChange(
    field: "batchId" | "yearId" | "sectionId",
    nextValue: string
  ) {
    onChange(
      updateCascadingAcademicScope(sections, value, field, nextValue, mode)
    );
  }

  if (mode === "filter") {
    return (
      <>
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

  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <div>
        <label className="block text-xs font-medium text-ink-muted">
          Batch{reqMark}
        </label>
        <StudioSelect
          aria-label="Select batch"
          required={required}
          disabled={disabled || batches.length === 0}
          value={value.batchId}
          onChange={(e) => handleFieldChange("batchId", e.target.value)}
          className="mt-1.5 w-full text-xs"
        >
          <option value="">
            {batches.length === 0 ? "No batches created yet" : "Select batch"}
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
