import { describe, expect, it } from "vitest";
import {
  isEmailAllowedForOrg,
  normalizeRollNumber,
  normalizeUsername,
  onboardingPayloadSchema,
  slugifyOrgName,
} from "@/lib/validators";

describe("Validators and onboarding schemas", () => {
  it("normalizes usernames and roll numbers", () => {
    expect(normalizeUsername("  Ananya_22 ")).toBe("ananya_22");
    expect(normalizeRollNumber(" 22 cse 104 ")).toBe("22CSE104");
    expect(slugifyOrgName("Horizon Institute of Tech!")).toBe(
      "horizon-institute-of-tech"
    );
  });

  it("enforces institutional email domains when configured", () => {
    expect(isEmailAllowedForOrg("student@gmail.com", [])).toBe(true);
    expect(isEmailAllowedForOrg("student@horizon.edu", ["horizon.edu"])).toBe(
      true
    );
    expect(isEmailAllowedForOrg("student@gmail.com", ["horizon.edu"])).toBe(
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
});
