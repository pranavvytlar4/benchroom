import { describe, expect, it } from "vitest";
import type { SectionHierarchyOption } from "@/lib/academic-hierarchy";
import {
  buildChecklistAutoFillRecords,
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
    expect(
      csv.startsWith(
        "\uFEFFRoll Number,Student Name,Role,Email,Username,Regulation,Department,Batch,Year,Section,Submission Status"
      )
    ).toBe(true);
    expect(csv).toContain(
      "22CSE02,Arun Rao,CR,arun@college.edu,'@arun,R25,CSE,2025-2029,2nd Year,A,Submitted,1,ML Notes"
    );
    expect(csv).toContain(
      "22CSE10,Zoya Khan,Student,zoya@college.edu,'@zoya,R25,CSE,2025-2029,2nd Year,A,Not Submitted,0"
    );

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

  it("builds PPT and deduplicated Project records for document auto-fill", () => {
    const pptSummary = buildSectionSubmissionChecklist({
      students: STUDENTS.slice(1, 3),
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
            submissionId: "ppt-10",
            title: "Neural Networks Seminar",
            sectionId: "sec-a",
            detailLabel: "nn.pptx (v1)",
            statusLabel: "Active",
            createdAt: "2026-12-10T09:30:00.000Z",
            href: "/ppt/ppt-10",
          },
        },
      ],
    });

    const pptSubmittedOnly = buildChecklistAutoFillRecords({
      kind: "PPT",
      rows: pptSummary.rows,
      onlySubmitted: true,
    });
    expect(pptSubmittedOnly).toHaveLength(1);
    expect(pptSubmittedOnly[0]).toMatchObject({
      sno: 1,
      name: "Meera Nair",
      rollNo: "22CSE01",
      title: "Neural Networks Seminar",
      status: "Submitted",
      regulation: "R25",
      department: "CSE",
      batch: "2025-2029",
      year: "2nd Year",
      section: "A",
    });
    expect(pptSubmittedOnly[0].submittedDate).toContain("2026");

    const pptWithMissing = buildChecklistAutoFillRecords({
      kind: "PPT",
      rows: pptSummary.rows,
      onlySubmitted: false,
    });
    expect(pptWithMissing).toHaveLength(2);
    expect(pptWithMissing[1]).toMatchObject({
      name: "Arun Rao",
      rollNo: "22CSE02",
      title: "",
      submittedDate: "",
      status: "Not Submitted",
    });

    const projectSummary = buildSectionSubmissionChecklist({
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
            submissionId: "proj-team-1",
            title: "Smart Grid Monitor",
            sectionId: "sec-a",
            detailLabel: "IoT · Team of 2",
            statusLabel: "SUBMITTED",
            createdAt: "2026-12-11T10:15:00.000Z",
            href: "/projects/proj-team-1",
            githubUrl: "https://github.com/org/smart-grid",
            websiteUrl: "https://smart-grid.example.com",
            teamMembersLabel: "Meera Nair (22CSE01), Zoya Khan (22CSE10)",
          },
        },
        {
          participantUserIds: ["u-2"],
          teamRolesByUserId: { "u-2": "LEAD" },
          match: {
            submissionId: "proj-cli-2",
            title: "Compiler Pass CLI",
            sectionId: "sec-a",
            detailLabel: "Systems · Team of 1",
            statusLabel: "APPROVED",
            createdAt: "2026-12-12T08:00:00.000Z",
            href: "/projects/proj-cli-2",
            githubUrl: "https://github.com/org/compiler-cli",
            websiteUrl: null,
            teamMembersLabel: "Arun Rao (22CSE02)",
          },
        },
      ],
    });

    const projectRecords = buildChecklistAutoFillRecords({
      kind: "PROJECT",
      rows: projectSummary.rows,
      onlySubmitted: true,
      groupProjectsByTeam: true,
    });

    // Meera + Zoya share proj-team-1, so grouped output has 2 projects rather than 3 student rows.
    expect(projectRecords).toHaveLength(2);
    expect(projectRecords[0]).toMatchObject({
      teamName: "Meera Nair (22CSE01), Zoya Khan (22CSE10)",
      title: "Smart Grid Monitor",
      githubUrl: "https://github.com/org/smart-grid",
      websiteUrl: "https://smart-grid.example.com",
    });
    expect(projectRecords[1]).toMatchObject({
      teamName: "Arun Rao (22CSE02)",
      title: "Compiler Pass CLI",
      githubUrl: "https://github.com/org/compiler-cli",
      websiteUrl: "",
    });

    const projectCsv = buildSubmissionChecklistCsv({
      kind: "PROJECT",
      rows: projectSummary.rows,
    });
    expect(projectCsv).toContain(
      "Regulation,Department,Batch,Year,Section,Submission Status,Team Role,Project Count,Team Members,Latest Project Title,GitHub Link,Website Link"
    );
    expect(projectCsv).toContain(",R25,CSE,2025-2029,2nd Year,A,Submitted,LEAD,1,");
    expect(projectCsv).toContain("https://github.com/org/smart-grid");
    expect(projectCsv).toContain("https://smart-grid.example.com");
  });
});
