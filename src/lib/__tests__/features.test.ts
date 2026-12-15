import { describe, expect, it } from "vitest";
import { parseBulkEmails } from "@/lib/email-parser";
import { buildGoogleCalendarUrl, buildScheduleIcs } from "@/lib/ics";
import { checkRateLimit, resetRateLimitStore } from "@/lib/rate-limit";
import {
  generateNumericOtp,
  generateRandomToken,
  hashOtpCode,
  hashPassword,
  hashSharePassword,
  signLocalStoragePayload,
  verifyLocalStoragePayload,
  verifyOtpCode,
  verifyPassword,
  verifySharePassword,
} from "@/lib/tokens";
import {
  isValidGithubUrl,
  sanitizeFileName,
  validateContentUpload,
} from "@/lib/upload-rules";
import {
  getActiveEmailProvider,
  getAppBaseUrl,
  sendInviteEmail,
  sendPasswordOtpEmail,
  sendSectionAddedEmail,
  sendTeamInviteEmail,
  summarizeEmailDeliveries,
} from "@/server/email";

describe("Security tokens, passwords, and rate limiting", () => {
  it("generates unique non-sequential tokens and verifies scrypt password hashes", () => {
    const t1 = generateRandomToken();
    const t2 = generateRandomToken();
    expect(t1).not.toBe(t2);
    expect(t1.length).toBeGreaterThanOrEqual(20);

    const hash = hashSharePassword("secret-123");
    expect(verifySharePassword("secret-123", hash)).toBe(true);
    expect(verifySharePassword("wrong-pass", hash)).toBe(false);

    const userHash1 = hashPassword("CampusNotes2026");
    const userHash2 = hashPassword("CampusNotes2026");
    expect(userHash1).not.toBe(userHash2);
    expect(verifyPassword("CampusNotes2026", userHash1)).toBe(true);
    expect(verifyPassword("CampusNotes2026", userHash2)).toBe(true);
    expect(verifyPassword("WrongPassword1", userHash1)).toBe(false);
    expect(verifyPassword("CampusNotes2026", "malformed-hash")).toBe(false);
    expect(verifyPassword("", userHash1)).toBe(false);

    const otp = generateNumericOtp(6);
    expect(otp).toMatch(/^\d{6}$/);
    const otpHash1 = hashOtpCode(otp);
    const otpHash2 = hashOtpCode(otp);
    expect(otpHash1).not.toBe(otpHash2);
    expect(verifyOtpCode(otp, otpHash1)).toBe(true);
    expect(verifyOtpCode("000000", otpHash1)).toBe(otp === "000000");
    expect(verifyOtpCode("bad", "invalid-format")).toBe(false);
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
      "email\n<Alice@College.edu>, 'bob@gmail.com'; alice@college.edu\ninvalid-email \"carol@edu.org\""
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

  it("handles invite, section, and team email helpers and summarizes delivery counts", async () => {
    const origResend = process.env.RESEND_API_KEY;
    const origUser = process.env.SMTP_USER;
    const origPass = process.env.SMTP_PASS;
    delete process.env.RESEND_API_KEY;
    delete process.env.SMTP_USER;
    delete process.env.SMTP_PASS;

    try {
      expect(getActiveEmailProvider()).toBe("dev-preview");
      const [invRes, secRes, teamRes, otpRes] = await Promise.all([
        sendInviteEmail({
          to: "student@example.com",
          organizationName: "CMR Tech",
          roleName: "Student",
          joinUrl: "https://example.com/join/abc",
          invitedByName: "Admin",
          customMessage: "Welcome to CSE-A",
        }),
        sendSectionAddedEmail({
          to: "student@example.com",
          studentName: "Pranav",
          organizationName: "CMR Tech",
          sectionPath: "R25 → CSM → A",
          openUrl: "https://example.com/subjects",
          addedByName: "HOD",
        }),
        sendTeamInviteEmail({
          to: "mate@example.com",
          recipientName: "Teammate",
          organizationName: "CMR Tech",
          projectTitle: "AI Lab Hub",
          projectDomain: "AI / ML",
          inviterName: "Lead",
          acceptUrl: "https://example.com/projects/1/team",
        }),
        sendPasswordOtpEmail({
          to: "student@example.com",
          code: "654321",
          purpose: "RESET_PASSWORD",
          expiresMinutes: 10,
        }),
      ]);

      expect(invRes).toEqual({ ok: true, provider: "dev-preview" });
      expect(secRes).toEqual({ ok: true, provider: "dev-preview" });
      expect(teamRes).toEqual({ ok: true, provider: "dev-preview" });
      expect(otpRes).toEqual({ ok: true, provider: "dev-preview" });

      expect(
        summarizeEmailDeliveries([
          { ok: true, provider: "smtp" },
          { ok: false, provider: "smtp", error: "550 Bad recipient" },
        ])
      ).toEqual({
        sentCount: 1,
        previewCount: 0,
        failedCount: 1,
        provider: "smtp",
        firstError: "550 Bad recipient",
      });
    } finally {
      if (origResend !== undefined) process.env.RESEND_API_KEY = origResend;
      if (origUser !== undefined) process.env.SMTP_USER = origUser;
      if (origPass !== undefined) process.env.SMTP_PASS = origPass;
    }
  });

  it("prefers public HTTPS origins over localhost when resolving email links", () => {
    const origAuthUrl = process.env.AUTH_URL;
    const origNextAuthUrl = process.env.NEXTAUTH_URL;
    const origPublicUrl = process.env.NEXT_PUBLIC_APP_URL;
    const origEmailUrl = process.env.EMAIL_APP_URL;

    try {
      process.env.AUTH_URL = "http://localhost:3000";
      delete process.env.NEXTAUTH_URL;
      delete process.env.NEXT_PUBLIC_APP_URL;
      delete process.env.EMAIL_APP_URL;

      const req = new Request("http://localhost:3000/api/org/1/invites/emails", {
        headers: {
          "x-forwarded-host": "campus.benchroom.app",
          "x-forwarded-proto": "https",
        },
      });
      expect(getAppBaseUrl(req)).toBe("https://campus.benchroom.app");

      process.env.EMAIL_APP_URL = "https://portal.cmrtc.ac.in/";
      expect(getAppBaseUrl(req)).toBe("https://portal.cmrtc.ac.in");
    } finally {
      if (origAuthUrl !== undefined) process.env.AUTH_URL = origAuthUrl;
      else delete process.env.AUTH_URL;
      if (origNextAuthUrl !== undefined) process.env.NEXTAUTH_URL = origNextAuthUrl;
      if (origPublicUrl !== undefined) process.env.NEXT_PUBLIC_APP_URL = origPublicUrl;
      if (origEmailUrl !== undefined) process.env.EMAIL_APP_URL = origEmailUrl;
      else delete process.env.EMAIL_APP_URL;
    }
  });
});
