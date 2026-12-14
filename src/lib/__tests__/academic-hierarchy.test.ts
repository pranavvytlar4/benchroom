import { describe, expect, it } from "vitest";
import {
  getBatchOptions,
  getDepartmentOptions,
  getEligibleFacultyForDepartments,
  getInitialFormAcademicScope,
  getSectionOptions,
  getYearOptions,
  matchesAcademicScopeFilter,
  updateCascadingAcademicScope,
  type SectionHierarchyOption,
} from "@/lib/academic-hierarchy";

const SAMPLE_SECTIONS: SectionHierarchyOption[] = [
  {
    id: "sec-cse-2a",
    name: "A",
    label: "R25 → CSE → 2025-2029 → 2nd Year → A",
    yearId: "yr-cse-2",
    yearNumber: 2,
    yearLabel: "2nd Year",
    batchId: "batch-cse-2025",
    batchName: "2025-2029",
    departmentCode: "CSE",
    regulationName: "R25",
  },
  {
    id: "sec-cse-2b",
    name: "B",
    label: "R25 → CSE → 2025-2029 → 2nd Year → B",
    yearId: "yr-cse-2",
    yearNumber: 2,
    yearLabel: "2nd Year",
    batchId: "batch-cse-2025",
    batchName: "2025-2029",
    departmentCode: "CSE",
    regulationName: "R25",
  },
  {
    id: "sec-cse-1a",
    name: "A",
    label: "R25 → CSE → 2026-2030 → 1st Year → A",
    yearId: "yr-cse-1",
    yearNumber: 1,
    yearLabel: "1st Year",
    batchId: "batch-cse-2026",
    batchName: "2026-2030",
    departmentCode: "CSE",
    regulationName: "R25",
  },
];

describe("academic hierarchy helpers", () => {
  it("extracts deduplicated batches, sorted years, and scoped sections", () => {
    const batches = getBatchOptions(SAMPLE_SECTIONS);
    expect(batches).toEqual([
      { id: "batch-cse-2025", name: "2025-2029", label: "2025-2029 · CSE" },
      { id: "batch-cse-2026", name: "2026-2030", label: "2026-2030 · CSE" },
    ]);

    expect(getYearOptions(SAMPLE_SECTIONS, "batch-cse-2025")).toEqual([
      {
        id: "yr-cse-2",
        yearNumber: 2,
        batchId: "batch-cse-2025",
        shortLabel: "2nd Year",
        label: "2nd Year",
      },
    ]);

    expect(
      getSectionOptions(SAMPLE_SECTIONS, "batch-cse-2025", "yr-cse-2")
    ).toEqual([
      {
        id: "sec-cse-2a",
        name: "A",
        batchId: "batch-cse-2025",
        yearId: "yr-cse-2",
        yearNumber: 2,
        label: "Section A",
      },
      {
        id: "sec-cse-2b",
        name: "B",
        batchId: "batch-cse-2025",
        yearId: "yr-cse-2",
        yearNumber: 2,
        label: "Section B",
      },
    ]);
  });

  it("forces faculty forms to start unselected while preselecting student section", () => {
    expect(
      getInitialFormAcademicScope(SAMPLE_SECTIONS, {
        requireExplicitSelection: true,
        defaultSectionId: "sec-cse-2a",
      })
    ).toEqual({ batchId: "", yearId: "", sectionId: "" });

    expect(
      getInitialFormAcademicScope(SAMPLE_SECTIONS, {
        requireExplicitSelection: false,
        defaultSectionId: "sec-cse-2b",
      })
    ).toEqual({
      batchId: "batch-cse-2025",
      yearId: "yr-cse-2",
      sectionId: "sec-cse-2b",
    });
  });

  it("handles cascading updates in form and filter modes", () => {
    const afterBatchForm = updateCascadingAcademicScope(
      SAMPLE_SECTIONS,
      { batchId: "batch-cse-2025", yearId: "yr-cse-2", sectionId: "sec-cse-2a" },
      "batchId",
      "batch-cse-2026",
      "form"
    );
    expect(afterBatchForm).toEqual({
      batchId: "batch-cse-2026",
      yearId: "",
      sectionId: "",
    });

    const afterSectionFilter = updateCascadingAcademicScope(
      SAMPLE_SECTIONS,
      { batchId: "", yearId: "", sectionId: "" },
      "sectionId",
      "sec-cse-2b",
      "filter"
    );
    expect(afterSectionFilter).toEqual({
      batchId: "batch-cse-2025",
      yearId: "yr-cse-2",
      sectionId: "sec-cse-2b",
    });
  });

  it("filters resources accurately by batch, year, and section", () => {
    const pptIn2A = { sectionId: "sec-cse-2a" };
    const pptIn1A = { sectionId: "sec-cse-1a" };

    expect(
      matchesAcademicScopeFilter(SAMPLE_SECTIONS, pptIn2A, {
        batchId: "batch-cse-2025",
        yearId: "",
        sectionId: "",
      })
    ).toBe(true);
    expect(
      matchesAcademicScopeFilter(SAMPLE_SECTIONS, pptIn1A, {
        batchId: "batch-cse-2025",
        yearId: "",
        sectionId: "",
      })
    ).toBe(false);
    expect(
      matchesAcademicScopeFilter(SAMPLE_SECTIONS, pptIn2A, {
        batchId: "batch-cse-2025",
        yearId: "yr-cse-2",
        sectionId: "sec-cse-2b",
      })
    ).toBe(false);
  });

  it("supports cascading Department -> Batch -> Year -> Section choices and filters", () => {
    const multiDeptSections: SectionHierarchyOption[] = [
      ...SAMPLE_SECTIONS.map((s) => ({ ...s, departmentId: "dept-cse" })),
      {
        id: "sec-csm-1a",
        name: "A",
        label: "R25 → CSM → 2025-2029 → 1st Year → A",
        yearId: "yr-csm-1",
        yearNumber: 1,
        yearLabel: "1st Year",
        batchId: "batch-csm-2025",
        batchName: "2025-2029",
        departmentId: "dept-csm",
        departmentCode: "CSM",
        regulationName: "R25",
      },
    ];

    expect(getDepartmentOptions(multiDeptSections)).toEqual([
      { id: "dept-cse", code: "CSE", label: "CSE" },
      { id: "dept-csm", code: "CSM", label: "CSM" },
    ]);

    expect(getBatchOptions(multiDeptSections, "dept-csm")).toEqual([
      { id: "batch-csm-2025", name: "2025-2029", label: "2025-2029" },
    ]);

    const afterDeptForm = updateCascadingAcademicScope(
      multiDeptSections,
      {
        departmentId: "dept-cse",
        batchId: "batch-cse-2025",
        yearId: "yr-cse-2",
        sectionId: "sec-cse-2a",
      },
      "departmentId",
      "dept-csm",
      "form"
    );
    expect(afterDeptForm).toEqual({
      departmentId: "dept-csm",
      batchId: "",
      yearId: "",
      sectionId: "",
    });

    const afterSecFilter = updateCascadingAcademicScope(
      multiDeptSections,
      { departmentId: "", batchId: "", yearId: "", sectionId: "" },
      "sectionId",
      "sec-csm-1a",
      "filter"
    );
    expect(afterSecFilter).toEqual({
      departmentId: "dept-csm",
      batchId: "batch-csm-2025",
      yearId: "yr-csm-1",
      sectionId: "sec-csm-1a",
    });

    expect(
      matchesAcademicScopeFilter(
        multiDeptSections,
        { sectionId: "sec-csm-1a" },
        { departmentId: "dept-cse", batchId: "", yearId: "", sectionId: "" }
      )
    ).toBe(false);
    expect(
      matchesAcademicScopeFilter(
        multiDeptSections,
        { sectionId: "sec-csm-1a" },
        { departmentId: "dept-csm", batchId: "", yearId: "", sectionId: "" }
      )
    ).toBe(true);

    const facultyList = [
      { id: "org-owner", scopeType: "ORG", departmentIds: [] },
      { id: "cse-fac", scopeType: "DEPARTMENT", departmentIds: ["dept-cse"] },
      { id: "csm-fac", scopeType: "DEPARTMENT", departmentIds: ["dept-csm"] },
    ];
    expect(
      getEligibleFacultyForDepartments(facultyList, ["dept-csm"]).map(
        (f) => f.id
      )
    ).toEqual(["org-owner", "csm-fac"]);
    expect(
      getEligibleFacultyForDepartments(facultyList, ["dept-cse", "dept-csm"]).map(
        (f) => f.id
      )
    ).toEqual(["org-owner"]);
  });
});
