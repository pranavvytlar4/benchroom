import { describe, expect, it } from "vitest";
import type { SectionHierarchyOption } from "@/lib/academic-hierarchy";
import { isFacultyOrStaffRole } from "@/lib/rbac";
import {
  buildSectionStudentsCsv,
  buildSectionStudentsCsvFilename,
  describeStudentDirectoryScope,
  filterSectionStudentDirectory,
  getInitialSectionStudentScope,
} from "@/lib/section-students";
import type { SectionStudentRosterEntry } from "@/lib/submission-roster";

const SECTIONS: SectionHierarchyOption[] = [
  {
    id: "sec-csd-a",
    name: "CSD-A",
    label: "R25 → CSD → 2026-2030 → 1st Year → CSD-A",
    yearId: "yr-csd-1",
    yearNumber: 1,
    yearLabel: "1st Year",
    batchId: "batch-csd-2026",
    batchName: "2026-2030",
    departmentId: "dept-csd",
    departmentCode: "CSD",
    regulationName: "R25",
  },
  {
    id: "sec-csd-b",
    name: "CSD-B",
    label: "R25 → CSD → 2026-2030 → 1st Year → CSD-B",
    yearId: "yr-csd-1",
    yearNumber: 1,
    yearLabel: "1st Year",
    batchId: "batch-csd-2026",
    batchName: "2026-2030",
    departmentId: "dept-csd",
    departmentCode: "CSD",
    regulationName: "R25",
  },
  {
    id: "sec-cse-a",
    name: "CSE-A",
    label: "R25 → CSE → 2026-2030 → 1st Year → CSE-A",
    yearId: "yr-cse-1",
    yearNumber: 1,
    yearLabel: "1st Year",
    batchId: "batch-cse-2026",
    batchName: "2026-2030",
    departmentId: "dept-cse",
    departmentCode: "CSE",
    regulationName: "R25",
  },
];

const STUDENTS: SectionStudentRosterEntry[] = [
  {
    id: "mem-2",
    userId: "u-2",
    name: "Bharath Kumar",
    email: "bharath@college.edu",
    username: "bharath",
    rollNumber: "26CSD02",
    roleName: "Student",
    isPendingInvite: false,
    sectionIds: ["sec-csd-a"],
  },
  {
    id: "mem-1",
    userId: "u-1",
    name: "Ananya Rao",
    email: "ananya@college.edu",
    username: "ananya",
    rollNumber: "26CSD01",
    roleName: "CR",
    isPendingInvite: false,
    sectionIds: ["sec-csd-a"],
  },
  {
    id: "inv-3",
    userId: null,
    name: "Charan Patel",
    email: "charan@college.edu",
    username: null,
    rollNumber: "26CSD03",
    roleName: "Student",
    isPendingInvite: true,
    sectionIds: ["sec-csd-a", "sec-csd-b"],
  },
  {
    id: "mem-4",
    userId: "u-4",
    name: "Divya Nair",
    email: "divya@college.edu",
    username: "divya",
    rollNumber: "26CSE01",
    roleName: "Student",
    isPendingInvite: false,
    sectionIds: ["sec-cse-a"],
  },
];

describe("section student directory helpers", () => {
  it("picks the defaultSectionId or first section for initial scope", () => {
    expect(getInitialSectionStudentScope(SECTIONS, "sec-csd-b")).toEqual({
      departmentId: "dept-csd",
      batchId: "batch-csd-2026",
      yearId: "yr-csd-1",
      sectionId: "sec-csd-b",
    });

    expect(getInitialSectionStudentScope(SECTIONS)).toEqual({
      departmentId: "dept-csd",
      batchId: "batch-csd-2026",
      yearId: "yr-csd-1",
      sectionId: "sec-csd-a",
    });

    expect(getInitialSectionStudentScope([])).toEqual({
      departmentId: "",
      batchId: "",
      yearId: "",
      sectionId: "",
    });
  });

  it("filters every student belonging to the selected section and sorts naturally by roll number", () => {
    const result = filterSectionStudentDirectory({
      students: STUDENTS,
      sections: SECTIONS,
      scopeFilter: {
        departmentId: "dept-csd",
        batchId: "batch-csd-2026",
        yearId: "yr-csd-1",
        sectionId: "sec-csd-a",
      },
    });

    expect(result.scopedTotalCount).toBe(3);
    expect(result.activeCount).toBe(2);
    expect(result.pendingCount).toBe(1);
    expect(result.crCount).toBe(1);
    expect(result.rows.map((r) => r.student.rollNumber)).toEqual([
      "26CSD01",
      "26CSD02",
      "26CSD03",
    ]);
    // Multi-section student only shows the matched section label when filtered to CSD-A
    expect(result.rows[2].sectionLabels).toEqual([
      "R25 → CSD → 2026-2030 → 1st Year → CSD-A",
    ]);
  });

  it("isolates by department filter even when section/year are cleared", () => {
    const result = filterSectionStudentDirectory({
      students: STUDENTS,
      sections: SECTIONS,
      scopeFilter: {
        departmentId: "dept-cse",
        batchId: "",
        yearId: "",
        sectionId: "",
      },
    });

    expect(result.scopedTotalCount).toBe(1);
    expect(result.rows[0].student.name).toBe("Divya Nair");
  });

  it("supports status filter and search query without changing KPI section totals", () => {
    const result = filterSectionStudentDirectory({
      students: STUDENTS,
      sections: SECTIONS,
      scopeFilter: {
        departmentId: "dept-csd",
        batchId: "batch-csd-2026",
        yearId: "yr-csd-1",
        sectionId: "sec-csd-a",
      },
      statusFilter: "PENDING",
      query: "charan",
    });

    expect(result.scopedTotalCount).toBe(3);
    expect(result.pendingCount).toBe(1);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].student.email).toBe("charan@college.edu");
  });

  it("formats readable scope descriptions and safe CSV exports", () => {
    const scope = {
      departmentId: "dept-csd",
      batchId: "batch-csd-2026",
      yearId: "yr-csd-1",
      sectionId: "sec-csd-a",
    };

    expect(describeStudentDirectoryScope(SECTIONS, scope)).toBe(
      "R25 → CSD → 2026-2030 → 1st Year → CSD-A"
    );
    expect(
      buildSectionStudentsCsvFilename({ sections: SECTIONS, scopeFilter: scope })
    ).toBe("students-csd-2026-2030-1st-year-csd-a.csv");

    const filtered = filterSectionStudentDirectory({
      students: STUDENTS,
      sections: SECTIONS,
      scopeFilter: scope,
    });
    const csv = buildSectionStudentsCsv(filtered.rows);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain(
      "Roll Number,Student Name,Role,Username,Email,Regulation,Department,Batch,Year,Section,Account Status"
    );
    expect(csv).toContain(
      "26CSD01,Ananya Rao,CR,'@ananya,ananya@college.edu,R25,CSD,2026-2030,1st Year,CSD-A,Active"
    );
    expect(csv).toContain(
      "26CSD03,Charan Patel,Student,,charan@college.edu,R25,CSD,2026-2030,1st Year,CSD-A,Pending Invite"
    );
  });

  it("grants /students access only to faculty/staff/leadership roles and blocks Student/CR/Guest", () => {
    expect(isFacultyOrStaffRole("Faculty")).toBe(true);
    expect(isFacultyOrStaffRole("Class Teacher")).toBe(true);
    expect(isFacultyOrStaffRole("Coordinator")).toBe(true);
    expect(isFacultyOrStaffRole("HOD")).toBe(true);
    expect(isFacultyOrStaffRole("Director")).toBe(true);
    expect(isFacultyOrStaffRole("Dean")).toBe(true);
    expect(isFacultyOrStaffRole("Admin")).toBe(true);
    expect(isFacultyOrStaffRole("Owner")).toBe(true);

    expect(isFacultyOrStaffRole("Student", ["UPLOAD_CONTENT", "ADD_PROJECT"])).toBe(false);
    expect(isFacultyOrStaffRole("CR", ["UPLOAD_CONTENT", "ADD_PROJECT"])).toBe(false);
    expect(isFacultyOrStaffRole("Guest", [])).toBe(false);
  });
});
