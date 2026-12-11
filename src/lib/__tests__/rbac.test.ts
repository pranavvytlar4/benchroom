import { describe, expect, it } from "vitest";
import {
  DEFAULT_ROLES,
  hasScopedPermission,
  isBroaderOrEqualScope,
} from "@/lib/rbac";

describe("RBAC default roles and scoped permission evaluation", () => {
  it("defines all 8 default college roles", () => {
    const names = DEFAULT_ROLES.map((r) => r.name);
    expect(names).toEqual([
      "Owner / Admin",
      "Principal / Dean",
      "HOD",
      "Faculty",
      "Class Teacher / Coordinator",
      "CR",
      "Student",
      "Guest",
    ]);
  });

  it("grants Admin organization-wide access across any department or section", () => {
    const admin = DEFAULT_ROLES.find((r) => r.name === "Owner / Admin")!;
    expect(
      hasScopedPermission(
        {
          organizationId: "org_1",
          scopeType: "ORG",
          scopeId: "org_1",
          permissions: admin.permissions,
        },
        "MANAGE_ROLES",
        {
          organizationId: "org_1",
          departmentId: "dept_cse",
          sectionId: "sec_a",
        }
      )
    ).toBe(true);
  });

  it("restricts HOD DELETE_OTHERS_CONTENT to own department only", () => {
    const hod = DEFAULT_ROLES.find((r) => r.name === "HOD")!;
    const hodAuthority = {
      organizationId: "org_1",
      scopeType: "DEPARTMENT" as const,
      scopeId: "dept_cse",
      permissions: hod.permissions,
    };

    expect(
      hasScopedPermission(hodAuthority, "DELETE_OTHERS_CONTENT", {
        organizationId: "org_1",
        departmentId: "dept_cse",
        sectionId: "sec_a",
      })
    ).toBe(true);

    expect(
      hasScopedPermission(hodAuthority, "DELETE_OTHERS_CONTENT", {
        organizationId: "org_1",
        departmentId: "dept_ece",
        sectionId: "sec_b",
      })
    ).toBe(false);

    expect(
      hasScopedPermission(hodAuthority, "MANAGE_ROLES", {
        organizationId: "org_1",
        departmentId: "dept_cse",
      })
    ).toBe(false);
  });

  it("supports multi-section assignment for Faculty via extraSectionIds", () => {
    const faculty = DEFAULT_ROLES.find((r) => r.name === "Faculty")!;
    const authority = {
      organizationId: "org_1",
      scopeType: "SECTION" as const,
      scopeId: "sec_cse_a",
      extraSectionIds: ["sec_cse_b", "sec_ece_a"],
      permissions: faculty.permissions,
    };

    expect(
      hasScopedPermission(authority, "UPLOAD_CONTENT", {
        organizationId: "org_1",
        sectionId: "sec_ece_a",
      })
    ).toBe(true);

    expect(
      hasScopedPermission(authority, "UPLOAD_CONTENT", {
        organizationId: "org_1",
        sectionId: "sec_mech_a",
      })
    ).toBe(false);
  });

  it("blocks cross-organization access even with ORG scope", () => {
    const admin = DEFAULT_ROLES.find((r) => r.name === "Owner / Admin")!;
    expect(
      hasScopedPermission(
        {
          organizationId: "org_1",
          scopeType: "ORG",
          scopeId: "org_1",
          permissions: admin.permissions,
        },
        "VIEW_CONTENT",
        { organizationId: "org_2", sectionId: "sec_a" }
      )
    ).toBe(false);
  });

  it("orders scope hierarchy correctly", () => {
    expect(isBroaderOrEqualScope("ORG", "DEPARTMENT")).toBe(true);
    expect(isBroaderOrEqualScope("REGULATION", "DEPARTMENT")).toBe(true);
    expect(isBroaderOrEqualScope("DEPARTMENT", "BATCH")).toBe(true);
    expect(isBroaderOrEqualScope("BATCH", "YEAR")).toBe(true);
    expect(isBroaderOrEqualScope("YEAR", "SECTION")).toBe(true);
    expect(isBroaderOrEqualScope("SECTION", "DEPARTMENT")).toBe(false);
    expect(isBroaderOrEqualScope("YEAR", "BATCH")).toBe(false);
    expect(isBroaderOrEqualScope("BATCH", "DEPARTMENT")).toBe(false);
  });
});
