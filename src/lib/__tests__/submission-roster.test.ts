import { describe, expect, it } from "vitest";
import type { SectionHierarchyOption } from "@/lib/academic-hierarchy";
import {
  buildRosterCsvFilename,
  buildSectionSubmissionChecklist,
  buildSubmissionChecklistCsv,
  escapeCsvCell,
  type SectionStudentRosterEntry,
} from "@/lib/submission-roster";

const SECTIONS: SectionHierarchyOption[] = [
  {
    id: "sec-a",
    name: "A",
    label: "R25 → CSE → 2025-2029 → 2nd Year → A",
    yearId: "yr-2",
    yearNumber: 2,
    yearLabel: "2nd Year",
    batchId: "batch-2025",
    batchName: "2025-2029",
    departmentCode: "CSE",
    regulationName: "R25",
  },
  {
    id: "sec-b",
    name: "B",
    label: "R25 → CSE → 2025-2029 → 2nd Year → B",
    yearId: "yr-2",
    yearNumber: 2,
    yearLabel: "2nd Year",
    batchId: "batch-2025",
    batchName: "2025-2029",
    departmentCode: "CSE",
    regulationName: "R25",
  },
];

const STUDENTS: SectionStudentRosterEntry[] = [
  {
    id: "mem-10",
    userId: "u-10",
    name: "Zoya Khan",
    email: "zoya@college.edu",
    username: "zoya",
    rollNumber: "22CSE10",
    roleName: "Student",
    isPendingInvite: false,
    sectionIds: ["sec-a"],
  },
  {
    id: "mem-2",
    userId: "u-2",
    name: "Arun Rao",
    email: "arun@college.edu",
    username: "arun",
    rollNumber: "22CSE02",
    roleName: "CR",
    isPendingInvite: false,
    sectionIds: ["sec-a"],
  },
  {
    id: "mem-1",
    userId: "u-1",
    name: "Meera Nair",
    email: "meera@college.edu",
    username: "meera",
    rollNumber: "22CSE01",
    roleName: "Student",
    isPendingInvite: false,
    sectionIds: ["sec-a"],
  },
  {
    id: "mem-b1",
    userId: "u-b1",
    name: "Kiran Verma",
    email: "kiran@college.edu",
    username: "kiran",
    rollNumber: "22CSE51",
    roleName: "Student",
    isPendingInvite: false,
    sectionIds: ["sec-b"],
  },
  {
    id: "invite:inv-1",
    userId: null,
    name: "pending22cse99",
    email: "pending22cse99@college.edu",
    username: null,
    rollNumber: null,
    roleName: "Student",
    isPendingInvite: true,
    sectionIds: ["sec-a"],
  },
];

describe("section submission roster and CSV export", () => {
  it("tracks submitted vs not submitted students within the chosen section for PPTs", () => {
    const summary = buildSectionSubmissionChecklist({
      students: STUDENTS,
      sections: SECTIONS,
      scopeFilter: {
        batchId: "batch-2025",
        yearId: "yr-2",
        sectionId: "sec-a",
      },
      submissions: [
        {
          participantUserIds: ["u-1"],
          match: {
            submissionId: "ppt-1",
            title: "AI Compiler Deck",
            sectionId: "sec-a",
            detailLabel: "ai-compiler.pptx (v1)",
            statusLabel: "Active",
            createdAt: "2026-12-01T10:00:00.000Z",
            href: "/ppt/ppt-1",
          },
        },
        {
          participantUserIds: ["u-b1"],
          match: {
            submissionId: "ppt-b1",
            title: "Other Section Deck",
            sectionId: "sec-b",
            detailLabel: "other.pptx (v1)",
            statusLabel: "Active",
            createdAt: "2026-12-01T11:00:00.000Z",
            href: "/ppt/ppt-b1",
          },
        },
      ],
    });

    expect(summary.totalStudents).toBe(4);
    expect(summary.submittedCount).toBe(1);
    expect(summary.notSubmittedCount).toBe(3);
    expect(summary.completionPercent).toBe(25);
    expect(summary.rows.map((r) => r.student.rollNumber ?? r.student.email)).toEqual([
      "22CSE01",
      "22CSE02",
      "22CSE10",
      "pending22cse99@college.edu",
    ]);
    expect(summary.rows[0].submitted).toBe(true);
    expect(summary.rows[1].submitted).toBe(false);
    expect(summary.rows[3].student.isPendingInvite).toBe(true);
  });

  it("marks both Lead and accepted Member teammates as submitted on Projects", () => {
    const summary = buildSectionSubmissionChecklist({
      students: STUDENTS,
      sections: SECTIONS,
      scopeFilter: {
        batchId: "batch-2025",
        yearId: "yr-2",
        sectionId: "sec-a",
      },
      submissions: [
        {
          participantUserIds: ["u-1", "u-10"],
          teamRolesByUserId: { "u-1": "LEAD", "u-10": "MEMBER" },
          match: {
            submissionId: "proj-1",
            title: "Campus Routing",
            sectionId: "sec-a",
            detailLabel: "Web",
            statusLabel: "SUBMITTED",
            createdAt: "2026-12-05T12:00:00.000Z",
            href: "/projects/proj-1",
          },
        },
      ],
    });

    expect(summary.submittedCount).toBe(2);
    expect(summary.notSubmittedCount).toBe(2);
    const meera = summary.rows.find((r) => r.student.userId === "u-1");
    const zoya = summary.rows.find((r) => r.student.userId === "u-10");
    expect(meera?.latestSubmission?.teamRole).toBe("LEAD");
    expect(zoya?.latestSubmission?.teamRole).toBe("MEMBER");
  });

  it("escapes CSV formula characters and builds section-scoped filenames", () => {
    expect(escapeCsvCell('=CMD("calc")')).toBe('"\'=CMD(""calc"")"');
    expect(escapeCsvCell("Normal, Title")).toBe('"Normal, Title"');

    const checklist = buildSectionSubmissionChecklist({
      students: STUDENTS.slice(0, 2),
      sections: SECTIONS,
      scopeFilter: {
        batchId: "batch-2025",
        yearId: "yr-2",
        sectionId: "sec-a",
      },
      submissions: [
        {
          participantUserIds: ["u-2"],
          match: {
            submissionId: "ppt-2",
            title: "ML Notes",
            sectionId: "sec-a",
            detailLabel: "ml.pptx (v1)",
            statusLabel: "Active",
            createdAt: "2026-12-10T09:30:00.000Z",
            href: "/ppt/ppt-2",
          },
        },
      ],
    });

    const csv = buildSubmissionChecklistCsv({
      kind: "PPT",
      rows: checklist.rows,
    });
    expect(csv.startsWith("\uFEFFRoll Number,Student Name,Role")).toBe(true);
    expect(csv).toContain("22CSE02,Arun Rao,CR");
    expect(csv).toContain("Submitted,1,ML Notes");
    expect(csv).toContain("22CSE10,Zoya Khan,Student");
    expect(csv).toContain("Not Submitted,0");

    expect(
      buildRosterCsvFilename({
        kind: "PROJECT",
        sections: SECTIONS,
        scopeFilter: {
          batchId: "batch-2025",
          yearId: "yr-2",
          sectionId: "sec-a",
        },
        statusFilter: "NOT_SUBMITTED",
      })
    ).toBe("project-submissions-2025-2029-2nd-year-a-not_submitted.csv");
  });
});
