import { describe, expect, it } from "vitest";
import { DEFAULT_ROLES } from "@/lib/rbac";
import {
  canManageScheduleRecord,
  parseScheduleData,
  serializeScheduleData,
} from "@/lib/schedule-document";
import { validateContentUpload } from "@/lib/upload-rules";

describe("schedule documents and role access", () => {
  it("serializes and parses schedule entries and attached documents cleanly", () => {
    const serialized = serializeScheduleData(
      [{ title: "DBMS Lab", day: "Monday", period: "9:00 - 11:00" }],
      {
        fileUrl: "local://orgs/org_1/timetable.pdf",
        fileName: "CSE_Timetable.pdf",
        mimeType: "application/pdf",
        fileSizeBytes: 245760,
      }
    );

    const parsed = parseScheduleData(serialized);
    expect(parsed.entries).toHaveLength(1);
    expect(parsed.entries[0].title).toBe("DBMS Lab");
    expect(parsed.document).toEqual({
      fileUrl: "local://orgs/org_1/timetable.pdf",
      fileName: "CSE_Timetable.pdf",
      mimeType: "application/pdf",
      fileSizeBytes: 245760,
    });

    expect(parseScheduleData(null)).toEqual({ entries: [], document: null });

    const withTimestamp = serializeScheduleData([], {
      fileUrl: "local://orgs/org_1/exam.pdf",
      fileName: "Exam.pdf",
      mimeType: "application/pdf",
      fileSizeBytes: 12000,
      uploadedAt: "2026-12-14T09:27:00.000Z",
    });
    expect(parseScheduleData(withTimestamp).document?.uploadedAt).toBe(
      "2026-12-14T09:27:00.000Z"
    );
  });

  it("validates allowed schedule document file types", () => {
    expect(
      validateContentUpload({
        contentType: "SCHEDULE_DOCUMENT",
        fileName: "mid1-schedule.pdf",
        mimeType: "application/pdf",
        sizeBytes: 1024 * 100,
        maxUploadMb: 25,
      })
    ).toEqual({ valid: true });

    expect(
      validateContentUpload({
        contentType: "SCHEDULE_DOCUMENT",
        fileName: "timetable.xlsx",
        mimeType:
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        sizeBytes: 1024 * 50,
        maxUploadMb: 25,
      })
    ).toEqual({ valid: true });

    expect(
      validateContentUpload({
        contentType: "SCHEDULE_DOCUMENT",
        fileName: "script.exe",
        mimeType: "application/x-msdownload",
        sizeBytes: 1024,
        maxUploadMb: 25,
      }).valid
    ).toBe(false);
  });

  it("allows scoped faculty to manage schedules while keeping Students and CRs view-only", () => {
    const faculty = DEFAULT_ROLES.find((r) => r.name === "Faculty")!;
    const student = DEFAULT_ROLES.find((r) => r.name === "Student")!;
    const cr = DEFAULT_ROLES.find((r) => r.name === "CR")!;

    expect(
      canManageScheduleRecord({
        roleName: "Faculty",
        authority: {
          organizationId: "org_1",
          scopeType: "DEPARTMENT",
          scopeId: "dept_cse",
          permissions: faculty.permissions,
        },
        target: {
          organizationId: "org_1",
          departmentId: "dept_cse",
          sectionId: "sec_a",
        },
      })
    ).toBe(true);

    expect(
      canManageScheduleRecord({
        roleName: "Faculty",
        authority: {
          organizationId: "org_1",
          scopeType: "DEPARTMENT",
          scopeId: "dept_cse",
          permissions: faculty.permissions,
        },
        target: {
          organizationId: "org_1",
          departmentId: "dept_ece",
          sectionId: "sec_ece_a",
        },
      })
    ).toBe(false);

    expect(
      canManageScheduleRecord({
        roleName: "Student",
        authority: {
          organizationId: "org_1",
          scopeType: "SECTION",
          scopeId: "sec_a",
          permissions: student.permissions,
        },
        target: {
          organizationId: "org_1",
          departmentId: "dept_cse",
          sectionId: "sec_a",
        },
      })
    ).toBe(false);

    expect(
      canManageScheduleRecord({
        roleName: "CR",
        authority: {
          organizationId: "org_1",
          scopeType: "SECTION",
          scopeId: "sec_a",
          permissions: cr.permissions,
        },
        target: {
          organizationId: "org_1",
          departmentId: "dept_cse",
          sectionId: "sec_a",
        },
      })
    ).toBe(false);
  });
});
