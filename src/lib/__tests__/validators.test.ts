import { describe, expect, it } from "vitest";
import {
  isEmailAllowedForOrg,
  maskEmailAddress,
  normalizeAllowedEmailDomains,
  normalizeDisplayName,
  normalizeEmailInput,
  normalizeRollNumber,
  normalizeUsername,
  onboardingPayloadSchema,
  otpCodeSchema,
  passwordSchema,
  sanitizeRedirectPath,
  semesterNumberSchema,
  slugifyOrgName,
  validatePasswordStrength,
} from "@/lib/validators";
import {
  formatSemesterLabel,
  getDefaultSemestersForYear,
  SEMESTER_OPTIONS,
} from "@/lib/semesters";

describe("Validators and onboarding schemas", () => {
  it("normalizes usernames and roll numbers", () => {
    expect(normalizeUsername("  Ananya_22 ")).toBe("ananya_22");
    expect(normalizeRollNumber(" 22 cse 104 ")).toBe("22CSE104");
    expect(slugifyOrgName("Horizon Institute of Tech!")).toBe(
      "horizon-institute-of-tech"
    );
  });

  it("deduplicates repeated Google Workspace display names without altering normal names", () => {
    expect(
      normalizeDisplayName(
        "CHIKOTI SAI VISHAL CHIKOTI SAI VISHAL",
        "CHIKOTI SAI VISHAL",
        "CHIKOTI SAI VISHAL"
      )
    ).toBe("CHIKOTI SAI VISHAL");
    expect(
      normalizeDisplayName("CHIKOTI SAI VISHAL CHIKOTI SAI VISHAL")
    ).toBe("CHIKOTI SAI VISHAL");
    expect(normalizeDisplayName("Pranav Vytla Pranav Vytla")).toBe(
      "Pranav Vytla"
    );
    expect(
      normalizeDisplayName("VYTLA PRANAV SRI SAI", "VYTLA", "PRANAV SRI SAI")
    ).toBe("VYTLA PRANAV SRI SAI");
    expect(normalizeDisplayName("Surya aa")).toBe("Surya aa");
  });

  it("enforces institutional email domains when configured", () => {
    expect(isEmailAllowedForOrg("student@gmail.com", [])).toBe(true);
    expect(isEmailAllowedForOrg("student@gmail.com", ["", "  "])).toBe(true);
    expect(isEmailAllowedForOrg("student@horizon.edu", ["horizon.edu"])).toBe(
      true
    );
    expect(isEmailAllowedForOrg("student@gmail.com", ["horizon.edu"])).toBe(
      false
    );
    // Leading @, wildcards, schemes, and subdomains normalize accurately
    expect(
      normalizeAllowedEmailDomains(
        " @CMRTC.AC.IN , https://mail.cmrtc.ac.in/portal ; admin@cmrtc.ac.in , *.edu.in "
      )
    ).toEqual(["cmrtc.ac.in", "mail.cmrtc.ac.in", "edu.in"]);
    expect(
      isEmailAllowedForOrg("24R01A6601@cmrtc.ac.in", ["@cmrtc.ac.in"])
    ).toBe(true);
    expect(
      isEmailAllowedForOrg("student@cs.cmrtc.ac.in", ["cmrtc.ac.in"])
    ).toBe(true);
    expect(
      isEmailAllowedForOrg("attacker@notcmrtc.ac.in", ["cmrtc.ac.in"])
    ).toBe(false);
    expect(isEmailAllowedForOrg("student@gmail.com", "@cmrtc.ac.in")).toBe(
      false
    );
  });

  it("requires section and rollNumber for students joining an org", () => {
    const missingRoll = onboardingPayloadSchema.safeParse({
      mode: "join",
      name: "Ravi Kumar",
      username: "ravi_k",
      accountType: "STUDENT",
      organizationId: "org_1",
      sectionId: "sec_1",
      rollNumber: "",
    });
    expect(missingRoll.success).toBe(false);

    const validStudent = onboardingPayloadSchema.safeParse({
      mode: "join",
      name: "Ravi Kumar",
      username: "ravi_k",
      accountType: "STUDENT",
      organizationId: "org_1",
      sectionId: "sec_1",
      rollNumber: "22cse001",
    });
    expect(validStudent.success).toBe(true);
  });

  it("rejects invalid usernames", () => {
    const res = onboardingPayloadSchema.safeParse({
      mode: "create",
      name: "Dr. Rao",
      username: "ab",
      organizationName: "Horizon Institute",
    });
    expect(res.success).toBe(false);
  });

  it("validates and computes 8 semesters (2 per academic year)", () => {
    expect(semesterNumberSchema.parse("1")).toBe(1);
    expect(semesterNumberSchema.parse(8)).toBe(8);
    expect(semesterNumberSchema.safeParse(0).success).toBe(false);
    expect(semesterNumberSchema.safeParse(13).success).toBe(false);
    expect(semesterNumberSchema.safeParse(1.5).success).toBe(false);

    expect(SEMESTER_OPTIONS).toHaveLength(8);
    expect(getDefaultSemestersForYear(1)).toEqual([
      { semesterNumber: 1, label: "Semester 1" },
      { semesterNumber: 2, label: "Semester 2" },
    ]);
    expect(getDefaultSemestersForYear(2)).toEqual([
      { semesterNumber: 3, label: "Semester 3" },
      { semesterNumber: 4, label: "Semester 4" },
    ]);
    expect(getDefaultSemestersForYear(3)).toEqual([
      { semesterNumber: 5, label: "Semester 5" },
      { semesterNumber: 6, label: "Semester 6" },
    ]);
    expect(getDefaultSemestersForYear(4)).toEqual([
      { semesterNumber: 7, label: "Semester 7" },
      { semesterNumber: 8, label: "Semester 8" },
    ]);
    expect(formatSemesterLabel(7)).toBe("Semester 7");
    expect(formatSemesterLabel(null)).toBeNull();
  });

  it("validates password strength rules and normalizes email & redirect paths", () => {
    expect(validatePasswordStrength("short1").valid).toBe(false);
    expect(validatePasswordStrength("        ").valid).toBe(false);
    expect(validatePasswordStrength("x".repeat(129)).valid).toBe(false);
    expect(validatePasswordStrength("Campus2026!").valid).toBe(true);

    expect(passwordSchema.safeParse("Pass1234").success).toBe(true);
    expect(passwordSchema.safeParse("weak").success).toBe(false);

    expect(normalizeEmailInput("  Student@College.EDU ")).toBe(
      "student@college.edu"
    );

    expect(sanitizeRedirectPath("/notes/cs301", "/dashboard")).toBe(
      "/notes/cs301"
    );
    expect(sanitizeRedirectPath("https://evil.example.com", "/dashboard")).toBe(
      "/dashboard"
    );
    expect(sanitizeRedirectPath("//evil.example.com", "/dashboard")).toBe(
      "/dashboard"
    );
    expect(sanitizeRedirectPath(undefined, "/dashboard")).toBe("/dashboard");

    expect(otpCodeSchema.safeParse("123456").success).toBe(true);
    expect(otpCodeSchema.safeParse("12345").success).toBe(false);
    expect(otpCodeSchema.safeParse("abcdef").success).toBe(false);
    expect(maskEmailAddress("Pranav.Vytla@gmail.com")).toBe("pr****@gmail.com");
    expect(maskEmailAddress("ab@cmrtc.ac.in")).toBe("a***@cmrtc.ac.in");
  });
});
