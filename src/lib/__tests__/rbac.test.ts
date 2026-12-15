import { describe, expect, it } from "vitest";
import {
  canDeleteOrganizationRecord,
  canDeleteProjectRecord,
  canDownloadContentRecord,
  canReportSubmissionRecord,
  DEFAULT_ROLES,
  getDefaultRoleSortOrder,
  hasScopedPermission,
  isBroaderOrEqualScope,
  isDepartmentWideRole,
  isOrgGovernanceRole,
  isPlatformOwnerEmail,
  isPlatformOwnerOnlyRecord,
  mergeDepartmentPermissions,
  OWNER_EMAIL,
  pickPrimaryDepartmentRole,
  reorderRoleList,
  resolveEffectiveMemberScope,
  sortRolesByPosition,
} from "@/lib/rbac";

describe("RBAC default roles and scoped permission evaluation", () => {
  it("defines separate Owner and Admin default college roles in institutional hierarchy order", () => {
    const names = DEFAULT_ROLES.map((r) => r.name);
    expect(names).toEqual([
      "Owner",
      "Director",
      "Dean",
      "Admin",
      "HOD",
      "Coordinator",
      "Class Teacher",
      "Faculty",
      "CR",
      "Student",
      "Guest",
    ]);
    expect(isPlatformOwnerEmail(OWNER_EMAIL)).toBe(true);
    expect(isPlatformOwnerEmail("VytlaPranav@gmail.com ")).toBe(true);
    expect(isPlatformOwnerEmail("other@gmail.com")).toBe(false);

    expect(
      resolveEffectiveMemberScope({
        email: OWNER_EMAIL,
        roleName: "Student",
        scopeType: "SECTION",
        scopeId: "sec_a",
        sectionId: "sec_a",
        organizationId: "org_1",
      })
    ).toEqual({
      scopeType: "ORG",
      scopeId: "org_1",
    });
  });

  it("grants Admin organization-wide access across any department or section", () => {
    const admin = DEFAULT_ROLES.find((r) => r.name === "Admin")!;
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
    const admin = DEFAULT_ROLES.find((r) => r.name === "Admin")!;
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

  it("restricts organization deletion to the owner or org-wide admin", () => {
    const hod = DEFAULT_ROLES.find((r) => r.name === "HOD")!;
    const admin = DEFAULT_ROLES.find((r) => r.name === "Admin")!;

    expect(
      canDeleteOrganizationRecord({
        userId: "user_owner",
        orgOwnerId: "user_owner",
        authority: {
          organizationId: "org_1",
          scopeType: "SECTION",
          scopeId: "sec_a",
          permissions: [],
        },
      })
    ).toBe(true);

    expect(
      canDeleteOrganizationRecord({
        userId: "user_admin",
        orgOwnerId: "user_owner",
        authority: {
          organizationId: "org_1",
          scopeType: "ORG",
          scopeId: "org_1",
          permissions: admin.permissions,
        },
      })
    ).toBe(true);

    expect(
      canDeleteOrganizationRecord({
        userId: "user_hod",
        orgOwnerId: "user_owner",
        authority: {
          organizationId: "org_1",
          scopeType: "DEPARTMENT",
          scopeId: "dept_cse",
          permissions: [...hod.permissions, "MANAGE_ROLES"],
        },
      })
    ).toBe(false);
  });

  it("allows project deletion for creator, accepted lead, or scoped moderator", () => {
    const hod = DEFAULT_ROLES.find((r) => r.name === "HOD")!;
    const student = DEFAULT_ROLES.find((r) => r.name === "Student")!;

    expect(
      canDeleteProjectRecord({
        userId: "user_lead",
        createdById: "user_other",
        members: [{ userId: "user_lead", role: "LEAD", status: "ACCEPTED" }],
        authority: {
          organizationId: "org_1",
          scopeType: "SECTION",
          scopeId: "sec_a",
          permissions: student.permissions,
        },
        target: { organizationId: "org_1", departmentId: "dept_cse", sectionId: "sec_a" },
      })
    ).toBe(true);

    expect(
      canDeleteProjectRecord({
        userId: "user_member",
        createdById: "user_other",
        members: [{ userId: "user_member", role: "MEMBER", status: "ACCEPTED" }],
        authority: {
          organizationId: "org_1",
          scopeType: "SECTION",
          scopeId: "sec_a",
          permissions: student.permissions,
        },
        target: { organizationId: "org_1", departmentId: "dept_cse", sectionId: "sec_a" },
      })
    ).toBe(false);

    expect(
      canDeleteProjectRecord({
        userId: "user_hod",
        createdById: "user_other",
        members: [],
        authority: {
          organizationId: "org_1",
          scopeType: "DEPARTMENT",
          scopeId: "dept_cse",
          permissions: hod.permissions,
        },
        target: { organizationId: "org_1", departmentId: "dept_cse", sectionId: "sec_a" },
      })
    ).toBe(true);
  });

  it("hides Structure (MANAGE_STRUCTURE) from Faculty and Students", () => {
    const allowedRoles = DEFAULT_ROLES.filter((role) =>
      role.permissions.includes("MANAGE_STRUCTURE")
    ).map((role) => role.name);

    expect(allowedRoles).toEqual(["Owner", "Admin", "HOD"]);

    for (const restrictedRoleName of [
      "Director",
      "Dean",
      "Faculty",
      "Class Teacher",
      "Coordinator",
      "CR",
      "Student",
      "Guest",
    ]) {
      const role = DEFAULT_ROLES.find((r) => r.name === restrictedRoleName)!;
      expect(role.permissions.includes("MANAGE_STRUCTURE")).toBe(false);
    }
  });

  it("evaluates multi-department faculty authority and clamps Faculty out of ORG governance scope", () => {
    expect(isOrgGovernanceRole("Owner")).toBe(true);
    expect(isOrgGovernanceRole("Admin")).toBe(true);
    expect(isOrgGovernanceRole("Director")).toBe(true);
    expect(isOrgGovernanceRole("Dean")).toBe(true);
    expect(isOrgGovernanceRole("Faculty")).toBe(false);
    expect(isOrgGovernanceRole("HOD")).toBe(false);
    expect(isOrgGovernanceRole("Class Teacher")).toBe(false);
    expect(isOrgGovernanceRole("Coordinator")).toBe(false);
    expect(isOrgGovernanceRole("Student")).toBe(false);

    expect(
      resolveEffectiveMemberScope({
        roleName: "Faculty",
        scopeType: "ORG",
        scopeId: "org_1",
        extraDepartmentIds: ["dept_csd", "dept_cse"],
        organizationId: "org_1",
      })
    ).toEqual({
      scopeType: "DEPARTMENT",
      scopeId: "dept_csd",
    });

    expect(
      resolveEffectiveMemberScope({
        roleName: "Faculty",
        scopeType: "ORG",
        scopeId: "org_1",
        organizationId: "org_1",
      })
    ).toEqual({
      scopeType: "DEPARTMENT",
      scopeId: null,
    });

    const faculty = DEFAULT_ROLES.find((r) => r.name === "Faculty")!;
    const multiDeptAuth = {
      organizationId: "org_1",
      scopeType: "DEPARTMENT" as const,
      scopeId: "dept_csd",
      extraDepartmentIds: ["dept_csd", "dept_cse"],
      permissions: faculty.permissions,
    };

    expect(
      hasScopedPermission(multiDeptAuth, "UPLOAD_CONTENT", {
        organizationId: "org_1",
        departmentId: "dept_cse",
        sectionId: "sec_cse_a",
      })
    ).toBe(true);
    expect(
      hasScopedPermission(multiDeptAuth, "UPLOAD_CONTENT", {
        organizationId: "org_1",
        departmentId: "dept_csm",
        sectionId: "sec_csm_a",
      })
    ).toBe(false);
  });

  it("keeps HOD strictly bound to all assigned departments and upgrades section-scoped HODs to DEPARTMENT", () => {
    const hod = DEFAULT_ROLES.find((r) => r.name === "HOD")!;
    expect(isDepartmentWideRole("HOD")).toBe(true);
    expect(isDepartmentWideRole("Coordinator")).toBe(true);
    expect(isDepartmentWideRole("Faculty")).toBe(false);

    // Even if a legacy role record carries MANAGE_ROLES, HOD stays department-scoped
    expect(isOrgGovernanceRole("HOD", [...hod.permissions, "MANAGE_ROLES"])).toBe(
      false
    );

    // HOD promoted from a single Section automatically sees full Department
    expect(
      resolveEffectiveMemberScope({
        roleName: "HOD",
        permissions: hod.permissions,
        scopeType: "SECTION",
        scopeId: "sec_csd_a",
        sectionId: "sec_csd_a",
        sectionDepartmentId: "dept_csd",
        organizationId: "org_1",
      })
    ).toEqual({
      scopeType: "DEPARTMENT",
      scopeId: "dept_csd",
    });

    // Multi-department HOD has full view/moderation permissions across assigned departments only
    const hodAuthority = {
      organizationId: "org_1",
      scopeType: "DEPARTMENT" as const,
      scopeId: "dept_csd",
      extraDepartmentIds: ["dept_csd", "dept_csm"],
      permissions: hod.permissions,
    };

    for (const perm of [
      "MANAGE_STRUCTURE",
      "INVITE_MEMBERS",
      "MANAGE_MEMBERS",
      "UPLOAD_CONTENT",
      "MANAGE_SCHEDULES",
      "ADD_PROJECT",
      "DELETE_OTHERS_CONTENT",
      "APPROVE_CONTENT",
      "VIEW_CONTENT",
    ] as const) {
      expect(
        hasScopedPermission(hodAuthority, perm, {
          organizationId: "org_1",
          departmentId: "dept_csm",
          batchId: "batch_2026",
          yearId: "yr_1",
          sectionId: "sec_csm_b",
        })
      ).toBe(true);
    }

    expect(
      hasScopedPermission(hodAuthority, "VIEW_CONTENT", {
        organizationId: "org_1",
        departmentId: "dept_mech",
        sectionId: "sec_mech_a",
      })
    ).toBe(false);
  });

  it("identifies Developer / Platform Owner records for college-member filtering", () => {
    expect(isPlatformOwnerOnlyRecord({ roleName: "Owner", email: "college@edu.in" })).toBe(true);
    expect(isPlatformOwnerOnlyRecord({ roleName: "Admin", email: "  VytlaPranav@gmail.com " })).toBe(true);
    expect(isPlatformOwnerOnlyRecord({ roleName: "Admin", email: "principal@college.edu" })).toBe(false);
    expect(isPlatformOwnerOnlyRecord({ roleName: "Faculty", email: "fac@college.edu" })).toBe(false);
  });

  it("sorts roles by persisted position and reorders positions accurately", () => {
    expect(getDefaultRoleSortOrder("Director")).toBe(1);
    expect(getDefaultRoleSortOrder("Admin")).toBe(3);
    expect(getDefaultRoleSortOrder("Custom Role")).toBe(100);

    const unsorted = [
      { id: "r-stu", name: "Student", sortOrder: 9 },
      { id: "r-hod", name: "HOD", sortOrder: 4 },
      { id: "r-dir", name: "Director", sortOrder: 1 },
      { id: "r-cust", name: "Placement Officer", sortOrder: 2 },
    ];
    expect(sortRolesByPosition(unsorted).map((r) => r.name)).toEqual([
      "Director",
      "Placement Officer",
      "HOD",
      "Student",
    ]);

    const ordered = sortRolesByPosition(unsorted);
    expect(reorderRoleList(ordered, "r-stu", 1).map((r) => r.name)).toEqual([
      "Director",
      "Student",
      "Placement Officer",
      "HOD",
    ]);
    expect(reorderRoleList(ordered, "r-dir", 99).map((r) => r.name)).toEqual([
      "Placement Officer",
      "HOD",
      "Student",
      "Director",
    ]);
  });

  it("enforces different faculty roles across assigned departments independently", () => {
    const hod = DEFAULT_ROLES.find((r) => r.name === "HOD")!;
    const faculty = DEFAULT_ROLES.find((r) => r.name === "Faculty")!;
    const coordinator = DEFAULT_ROLES.find((r) => r.name === "Coordinator")!;

    const primary = pickPrimaryDepartmentRole(
      [
        { id: "role-fac", name: faculty.name, sortOrder: getDefaultRoleSortOrder(faculty.name) },
        { id: "role-hod", name: hod.name, sortOrder: getDefaultRoleSortOrder(hod.name) },
        { id: "role-coord", name: coordinator.name, sortOrder: getDefaultRoleSortOrder(coordinator.name) },
      ],
      { id: "role-fac", name: faculty.name, sortOrder: getDefaultRoleSortOrder(faculty.name) }
    );
    expect(primary.name).toBe("HOD");

    const departmentGrants = [
      {
        departmentId: "dept_csm",
        roleId: "role-hod",
        roleName: "HOD",
        permissions: hod.permissions,
      },
      {
        departmentId: "dept_cse",
        roleId: "role-fac",
        roleName: "Faculty",
        permissions: faculty.permissions,
      },
      {
        departmentId: "dept_aiml",
        roleId: "role-observer",
        roleName: "GuestObserver",
        permissions: ["VIEW_CONTENT"],
      },
    ];

    const multiRoleFacultyAuth = {
      organizationId: "org_1",
      scopeType: "DEPARTMENT" as const,
      scopeId: "dept_csm",
      extraDepartmentIds: ["dept_csm", "dept_cse", "dept_aiml"],
      permissions: mergeDepartmentPermissions(faculty.permissions, departmentGrants),
      departmentGrants,
    };

    // Navigation/union includes HOD permissions, while target checks stay bound to each department's own role
    expect(multiRoleFacultyAuth.permissions).toContain("MANAGE_MEMBERS");

    expect(
      hasScopedPermission(multiRoleFacultyAuth, "MANAGE_MEMBERS", {
        organizationId: "org_1",
        departmentId: "dept_csm",
        sectionId: "sec_csm_a",
      })
    ).toBe(true);
    expect(
      hasScopedPermission(multiRoleFacultyAuth, "MANAGE_MEMBERS", {
        organizationId: "org_1",
        departmentId: "dept_cse",
        sectionId: "sec_cse_a",
      })
    ).toBe(false);
    expect(
      hasScopedPermission(multiRoleFacultyAuth, "UPLOAD_CONTENT", {
        organizationId: "org_1",
        departmentId: "dept_cse",
        sectionId: "sec_cse_a",
      })
    ).toBe(true);
    expect(
      hasScopedPermission(multiRoleFacultyAuth, "UPLOAD_CONTENT", {
        organizationId: "org_1",
        departmentId: "dept_aiml",
        sectionId: "sec_aiml_a",
      })
    ).toBe(false);

    // Staff moderation & restricted download checks also resolve the role held in the target department
    expect(
      canReportSubmissionRecord({
        roleName: "HOD",
        authority: multiRoleFacultyAuth,
        target: { organizationId: "org_1", departmentId: "dept_csm", sectionId: "sec_csm_a" },
      })
    ).toBe(true);
    expect(
      canReportSubmissionRecord({
        roleName: "HOD",
        authority: multiRoleFacultyAuth,
        target: { organizationId: "org_1", departmentId: "dept_aiml", sectionId: "sec_aiml_a" },
      })
    ).toBe(false);
    expect(
      canDownloadContentRecord({
        userId: "fac-1",
        uploaderId: "student-1",
        allowDownload: false,
        roleName: "HOD",
        authority: multiRoleFacultyAuth,
        target: { organizationId: "org_1", departmentId: "dept_aiml", sectionId: "sec_aiml_a" },
      })
    ).toBe(false);
  });
});
