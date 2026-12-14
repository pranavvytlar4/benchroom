import { describe, expect, it } from "vitest";
import {
  formatCsvTimestamp,
  formatUploadTimestamp,
  toIsoTimestamp,
} from "@/lib/date-format";

describe("upload timestamp formatting helpers", () => {
  const sampleIso = "2026-12-14T09:27:00.000Z";

  it("converts valid Dates and ISO strings to ISO timestamps and rejects invalid inputs", () => {
    expect(toIsoTimestamp(sampleIso)).toBe(sampleIso);
    expect(toIsoTimestamp(new Date(sampleIso))).toBe(sampleIso);
    expect(toIsoTimestamp("")).toBe("");
    expect(toIsoTimestamp("not-a-date")).toBe("");
    expect(toIsoTimestamp(null)).toBe("");
  });

  it("formats upload dates with and without time deterministically", () => {
    expect(
      formatUploadTimestamp(sampleIso, {
        timeZone: "Asia/Kolkata",
        includeTime: false,
      })
    ).toBe("14 Dec 2026");

    const withTime = formatUploadTimestamp(sampleIso, {
      timeZone: "Asia/Kolkata",
      includeTime: true,
    });
    expect(withTime).toContain("14 Dec 2026");
    expect(withTime.toLowerCase()).toContain("2:57 pm");
  });

  it("formats CSV timestamps as YYYY-MM-DD HH:mm including midnight h23 hours", () => {
    expect(formatCsvTimestamp(sampleIso, "Asia/Kolkata")).toBe(
      "2026-12-14 14:57"
    );
    expect(formatCsvTimestamp("2026-12-14T18:35:00.000Z", "Asia/Kolkata")).toBe(
      "2026-12-15 00:05"
    );
    expect(formatCsvTimestamp(undefined)).toBe("");
  });
});
