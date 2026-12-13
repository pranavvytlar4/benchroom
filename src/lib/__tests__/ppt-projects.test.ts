import zlib from "node:zlib";
import { describe, expect, it } from "vitest";
import { extractPptxSlides } from "@/lib/pptx-preview";
import {
  canDownloadContentRecord,
  canEditProjectRecord,
  canReportSubmissionRecord,
  canSubmitPptRecord,
  DEFAULT_ROLES,
  isFacultyOrStaffRole,
  isSectionRestrictedStudentRole,
  resolveEffectiveMemberScope,
  scopeCoversTarget,
} from "@/lib/rbac";
import {
  getGithubZipDownloadUrl,
  validateContentUpload,
} from "@/lib/upload-rules";

function createTestZip(entries: Array<{ name: string; content: string }>): Buffer {
  const localChunks: Buffer[] = [];
  const centralChunks: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, "utf8");
    const uncompressed = Buffer.from(entry.content, "utf8");
    const compressed = zlib.deflateRawSync(uncompressed);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(8, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(0, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(uncompressed.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localChunks.push(localHeader, nameBuf, compressed);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(0, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(uncompressed.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralChunks.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralDir = Buffer.concat(centralChunks);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localChunks, centralDir, eocd]);
}

describe("PPT and Project RBAC, upload validation, and PPTX preview", () => {
  it("allows students and faculty to submit PPTs while restricting Guest", () => {
    const student = DEFAULT_ROLES.find((r) => r.name === "Student")!;
    const faculty = DEFAULT_ROLES.find((r) => r.name === "Faculty")!;
    const guest = DEFAULT_ROLES.find((r) => r.name === "Guest")!;
    const cr = DEFAULT_ROLES.find((r) => r.name === "CR")!;

    const target = { organizationId: "org_1", sectionId: "sec_a" };

    expect(
      canSubmitPptRecord(
        {
          organizationId: "org_1",
          scopeType: "SECTION",
          scopeId: "sec_a",
          permissions: student.permissions,
        },
        target
      )
    ).toBe(true);

    expect(
      canSubmitPptRecord(
        {
          organizationId: "org_1",
          scopeType: "SECTION",
          scopeId: "sec_a",
          permissions: faculty.permissions,
        },
        target
      )
    ).toBe(true);

    expect(
      canSubmitPptRecord(
        {
          organizationId: "org_1",
          scopeType: "SECTION",
          scopeId: "sec_a",
          permissions: guest.permissions,
        },
        target
      )
    ).toBe(false);

    expect(isFacultyOrStaffRole("Faculty", faculty.permissions)).toBe(true);
    expect(isFacultyOrStaffRole("Student", student.permissions)).toBe(false);
    expect(isFacultyOrStaffRole("CR", cr.permissions)).toBe(false);
  });

  it("lets faculty always download and report within scope while blocking students from reporting", () => {
    const student = DEFAULT_ROLES.find((r) => r.name === "Student")!;
    const faculty = DEFAULT_ROLES.find((r) => r.name === "Faculty")!;
    const target = { organizationId: "org_1", sectionId: "sec_a" };

    const facultyAuth = {
      organizationId: "org_1",
      scopeType: "SECTION" as const,
      scopeId: "sec_a",
      permissions: faculty.permissions,
    };
    const studentAuth = {
      organizationId: "org_1",
      scopeType: "SECTION" as const,
      scopeId: "sec_a",
      permissions: student.permissions,
    };

    expect(
      canDownloadContentRecord({
        userId: "fac_1",
        uploaderId: "stu_1",
        allowDownload: false,
        roleName: "Faculty",
        authority: facultyAuth,
        target,
      })
    ).toBe(true);

    expect(
      canDownloadContentRecord({
        userId: "stu_2",
        uploaderId: "stu_1",
        allowDownload: false,
        roleName: "Student",
        authority: studentAuth,
        target,
      })
    ).toBe(false);

    expect(
      canReportSubmissionRecord({
        roleName: "Faculty",
        authority: facultyAuth,
        target,
      })
    ).toBe(true);

    expect(
      canReportSubmissionRecord({
        roleName: "Student",
        authority: studentAuth,
        target,
      })
    ).toBe(false);

    expect(
      canEditProjectRecord({
        userId: "stu_2",
        createdById: "stu_1",
        members: [{ userId: "stu_2", status: "ACCEPTED" }],
      })
    ).toBe(true);
  });

  it("validates project ZIP/PPT/Report uploads and builds GitHub archive download links", () => {
    expect(
      validateContentUpload({
        contentType: "PROJECT_FILE",
        fileName: "campus-project.zip",
        mimeType: "application/zip",
        sizeBytes: 2 * 1024 * 1024,
        maxUploadMb: 25,
      }).valid
    ).toBe(true);

    expect(
      validateContentUpload({
        contentType: "PROJECT_PPT",
        fileName: "final-review.pptx",
        mimeType:
          "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        sizeBytes: 1024 * 1024,
        maxUploadMb: 25,
      }).valid
    ).toBe(true);

    expect(
      validateContentUpload({
        contentType: "PROJECT_REPORT",
        fileName: "malware.zip",
        mimeType: "application/zip",
        sizeBytes: 1024,
        maxUploadMb: 25,
      }).valid
    ).toBe(false);

    expect(getGithubZipDownloadUrl("https://github.com/vercel/next.js")).toBe(
      "https://github.com/vercel/next.js/archive/HEAD.zip"
    );
    expect(getGithubZipDownloadUrl(null)).toBeNull();
  });

  it("extracts slides and speaker notes from PPTX archives", () => {
    const pptxBuffer = createTestZip([
      {
        name: "ppt/slides/slide1.xml",
        content: `<p:sld><p:cSld><p:spTree><p:sp><p:nvSpPr><p:nvPr><p:ph type="ctrTitle"/></p:nvPr></p:nvSpPr><p:txBody><a:p><a:r><a:t>AI Attendance System</a:t></a:r></a:p></p:txBody></p:sp><p:sp><p:txBody><a:p><a:r><a:t>Team Alpha &amp; Beta</a:t></a:r></a:p><a:p><a:r><a:t>CSE Section A</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>`,
      },
      {
        name: "ppt/slides/slide2.xml",
        content: `<p:sld><p:cSld><p:spTree><p:sp><p:nvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:txBody><a:p><a:r><a:t>Architecture</a:t></a:r></a:p></p:txBody></p:sp><p:sp><p:txBody><a:p><a:r><a:t>Next.js App Router</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>`,
      },
      {
        name: "ppt/notesSlides/notesSlide1.xml",
        content: `<p:notes><p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>Introduce the team members first.</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:notes>`,
      },
    ]);

    const slides = extractPptxSlides(pptxBuffer);
    expect(slides).toEqual([
      {
        slideNumber: 1,
        title: "AI Attendance System",
        lines: ["Team Alpha & Beta", "CSE Section A"],
        notes: "Introduce the team members first.",
      },
      {
        slideNumber: 2,
        title: "Architecture",
        lines: ["Next.js App Router"],
        notes: null,
      },
    ]);
  });

  it("clamps student role scopes to SECTION and evaluates extraSectionIds when primary scopeId is null", () => {
    expect(isSectionRestrictedStudentRole("Student")).toBe(true);
    expect(isSectionRestrictedStudentRole("CR")).toBe(true);
    expect(isSectionRestrictedStudentRole("Faculty")).toBe(false);
    expect(isSectionRestrictedStudentRole("Admin")).toBe(false);

    expect(
      resolveEffectiveMemberScope({
        roleName: "Student",
        scopeType: "ORG",
        scopeId: "org_1",
        sectionId: "sec_a",
      })
    ).toEqual({
      scopeType: "SECTION",
      scopeId: "sec_a",
    });

    expect(
      resolveEffectiveMemberScope({
        roleName: "CR",
        scopeType: "DEPARTMENT",
        scopeId: "dept_1",
        sectionId: null,
      })
    ).toEqual({
      scopeType: "SECTION",
      scopeId: null,
    });

    const multiExtraAuthority = {
      organizationId: "org_1",
      scopeType: "SECTION" as const,
      scopeId: null,
      extraSectionIds: ["sec_b"],
    };
    expect(
      scopeCoversTarget(multiExtraAuthority, {
        organizationId: "org_1",
        sectionId: "sec_b",
      })
    ).toBe(true);
    expect(
      scopeCoversTarget(multiExtraAuthority, {
        organizationId: "org_1",
        sectionId: "sec_a",
      })
    ).toBe(false);
  });
});
