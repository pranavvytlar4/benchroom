import { describe, expect, it } from "vitest";
import { parseBulkEmails } from "@/lib/email-parser";
import { buildGoogleCalendarUrl, buildScheduleIcs } from "@/lib/ics";
import { checkRateLimit, resetRateLimitStore } from "@/lib/rate-limit";
import {
  generateRandomToken,
  hashSharePassword,
  signLocalStoragePayload,
  verifyLocalStoragePayload,
  verifySharePassword,
} from "@/lib/tokens";
import {
  isValidGithubUrl,
  sanitizeFileName,
  validateContentUpload,
} from "@/lib/upload-rules";

describe("Security tokens, passwords, and rate limiting", () => {
  it("generates unique non-sequential tokens and verifies scrypt password hashes", () => {
    const t1 = generateRandomToken();
    const t2 = generateRandomToken();
    expect(t1).not.toBe(t2);
    expect(t1.length).toBeGreaterThanOrEqual(20);

    const hash = hashSharePassword("secret-123");
    expect(verifySharePassword("secret-123", hash)).toBe(true);
    expect(verifySharePassword("wrong-pass", hash)).toBe(false);
  });

  it("signs and verifies local storage payloads", () => {
    const sig = signLocalStoragePayload("PUT:orgs/1/file.pdf:9999999");
    expect(
      verifyLocalStoragePayload("PUT:orgs/1/file.pdf:9999999", sig)
    ).toBe(true);
    expect(
      verifyLocalStoragePayload("PUT:orgs/1/other.pdf:9999999", sig)
    ).toBe(false);
  });

  it("enforces sliding-window rate limits", () => {
    resetRateLimitStore();
    const t0 = 1_000_000;
    expect(checkRateLimit("k", 2, 10_000, t0).allowed).toBe(true);
    expect(checkRateLimit("k", 2, 10_000, t0 + 100).allowed).toBe(true);
    const blocked = checkRateLimit("k", 2, 10_000, t0 + 200);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
    expect(checkRateLimit("k", 2, 10_000, t0 + 10_500).allowed).toBe(true);
  });
});

describe("Bulk email parser, file validation, GitHub URLs, and ICS export", () => {
  it("parses, validates, and deduplicates mixed email batches", () => {
    const parsed = parseBulkEmails(
      "email\nAlice@College.edu, bob@gmail.com; alice@college.edu\ninvalid-email carol@edu.org"
    );
    expect(parsed.validEmails).toEqual([
      "alice@college.edu",
      "bob@gmail.com",
      "carol@edu.org",
    ]);
    expect(parsed.duplicateCount).toBe(1);
    expect(parsed.invalidEntries).toEqual(["invalid-email"]);
  });

  it("validates allowed file extensions, MIME types, and size limits", () => {
    expect(
      validateContentUpload({
        contentType: "NOTE",
        fileName: "unit1.pdf",
        mimeType: "application/pdf",
        sizeBytes: 1024 * 1024,
        maxUploadMb: 25,
      }).valid
    ).toBe(true);

    expect(
      validateContentUpload({
        contentType: "PPT",
        fileName: "script.exe",
        mimeType: "application/x-msdownload",
        sizeBytes: 500,
        maxUploadMb: 25,
      }).valid
    ).toBe(false);

    expect(
      validateContentUpload({
        contentType: "DOCUMENT",
        fileName: "large.pdf",
        mimeType: "application/pdf",
        sizeBytes: 26 * 1024 * 1024,
        maxUploadMb: 25,
      }).valid
    ).toBe(false);

    expect(sanitizeFileName("../../evil file?.pdf")).toBe("evil_file_.pdf");
  });

  it("validates GitHub repository URLs strictly", () => {
    expect(isValidGithubUrl("https://github.com/vercel/next.js")).toBe(true);
    expect(isValidGithubUrl("https://github.com/only-owner")).toBe(false);
    expect(isValidGithubUrl("https://gitlab.com/org/repo")).toBe(false);
  });

  it("builds valid RFC 5545 ICS and Google Calendar links", () => {
    const ics = buildScheduleIcs("Midterm Exams", [
      {
        uid: "ev-1",
        title: "Data Structures Exam",
        location: "Hall A",
        startIso: "2026-12-20T09:00:00.000Z",
        endIso: "2026-12-20T12:00:00.000Z",
      },
    ]);
    expect(ics).toContain("BEGIN:VCALENDAR");
    expect(ics).toContain("SUMMARY:Data Structures Exam");
    expect(ics).toContain("LOCATION:Hall A");
    expect(ics).toContain("END:VCALENDAR");

    const gcal = buildGoogleCalendarUrl({
      uid: "ev-1",
      title: "Data Structures Exam",
      startIso: "2026-12-20T09:00:00.000Z",
    });
    expect(gcal).toContain("https://calendar.google.com/calendar/render?");
    expect(gcal).toContain("text=Data+Structures+Exam");
  });
});
