import { describe, expect, it } from "vitest";
import { hasScopedPermission } from "@/lib/rbac";
import {
  buildHierarchicalResourceWhere,
  buildMembershipScopeWhere,
  buildSectionNodeWhere,
  buildSectionResourceWhere,
  canAccessScopedResource,
  canMemberAccessContentItem,
  canMemberAccessProjectRecord,
  filterScopedInvites,
  getAllowedDepartmentIds,
  getAllowedSectionIds,
  memberAuthorityFromActiveMembership,
  pruneStructureTreeForScope,
  scopeProfileFromActiveMembership,
  scopeProfileFromMemberCtx,
  type MemberScopeProfile,
} from "@/lib/scope-filters";

const secAStudent: MemberScopeProfile = {
  organizationId: "org-1",
  scopeType: "SECTION",
  scopeId: "sec-csm-a",
  primarySectionId: "sec-csm-a",
  extraSectionIds: [],
};

const multiSectionFaculty: MemberScopeProfile = {
  organizationId: "org-1",
  scopeType: "SECTION",
  scopeId: "sec-csm-a",
  primarySectionId: "sec-csm-a",
  extraSectionIds: ["sec-csm-a", "sec-csm-b"],
};

const batchCoordinator: MemberScopeProfile = {
  organizationId: "org-1",
  scopeType: "BATCH",
  scopeId: "batch-2025-2029",
};

const csmHod: MemberScopeProfile = {
  organizationId: "org-1",
  scopeType: "DEPARTMENT",
  scopeId: "dept-csm",
};

const orgAdmin: MemberScopeProfile = {
  organizationId: "org-1",
  scopeType: "ORG",
  scopeId: "org-1",
};

describe("Section scope filtering (5-tier batch hierarchy)", () => {
  it("deduplicates allowed section IDs cleanly", () => {
    expect(getAllowedSectionIds(secAStudent)).toEqual(["sec-csm-a"]);
    expect(getAllowedSectionIds(multiSectionFaculty)).toEqual([
      "sec-csm-a",
      "sec-csm-b",
    ]);
    expect(
      getAllowedSectionIds({
        organizationId: "org-1",
        scopeType: "SECTION",
        scopeId: null,
        primarySectionId: null,
        extraSectionIds: [],
      })
    ).toEqual([]);
  });

  it("restricts SECTION-scoped students strictly to their own section", () => {
    expect(
      canAccessScopedResource(secAStudent, {
        organizationId: "org-1",
        regulationId: "reg-r25",
        departmentId: "dept-csm",
        batchId: "batch-2025-2029",
        yearId: "yr-1",
        sectionId: "sec-csm-a",
      })
    ).toBe(true);

    expect(
      canAccessScopedResource(secAStudent, {
        organizationId: "org-1",
        regulationId: "reg-r25",
        departmentId: "dept-csm",
        batchId: "batch-2025-2029",
        yearId: "yr-1",
        sectionId: "sec-csm-b",
      })
    ).toBe(false);

    expect(
      canAccessScopedResource(secAStudent, {
        organizationId: "org-1",
        regulationId: "reg-r25",
        departmentId: "dept-csm",
        batchId: "batch-2025-2029",
        yearId: "yr-1",
        sectionId: null,
      })
    ).toBe(false);

    expect(
      canAccessScopedResource(secAStudent, {
        organizationId: "org-other",
        sectionId: "sec-csm-a",
      })
    ).toBe(false);
  });

  it("permits BATCH and DEPARTMENT scopes across child nodes inside their branch", () => {
    expect(
      canAccessScopedResource(batchCoordinator, {
        organizationId: "org-1",
        departmentId: "dept-csm",
        batchId: "batch-2025-2029",
        yearId: "yr-1",
        sectionId: "sec-csm-a",
      })
    ).toBe(true);

    expect(
      canAccessScopedResource(batchCoordinator, {
        organizationId: "org-1",
        departmentId: "dept-csm",
        batchId: "batch-2024-2028",
        yearId: "yr-2",
        sectionId: "sec-csm-2a",
      })
    ).toBe(false);

    expect(
      canAccessScopedResource(csmHod, {
        organizationId: "org-1",
        departmentId: "dept-csm",
        batchId: "batch-2024-2028",
        sectionId: "sec-csm-2a",
      })
    ).toBe(true);

    expect(
      canAccessScopedResource(csmHod, {
        organizationId: "org-1",
        departmentId: "dept-cse",
        batchId: "batch-2025-2029-cse",
        sectionId: "sec-cse-a",
      })
    ).toBe(false);

    expect(
      canAccessScopedResource(orgAdmin, {
        organizationId: "org-1",
        departmentId: "dept-cse",
        sectionId: null,
      })
    ).toBe(true);
  });

  it("builds strict Prisma where filters across all 5 levels", () => {
    expect(buildSectionResourceWhere(secAStudent)).toEqual({
      organizationId: "org-1",
      sectionId: { in: ["sec-csm-a"] },
    });

    expect(buildHierarchicalResourceWhere(secAStudent)).toEqual({
      organizationId: "org-1",
      sectionId: { in: ["sec-csm-a"] },
    });

    expect(buildHierarchicalResourceWhere(batchCoordinator)).toEqual({
      organizationId: "org-1",
      OR: [
        { batchId: "batch-2025-2029" },
        { section: { year: { batchId: "batch-2025-2029" } } },
      ],
    });

    expect(buildSectionNodeWhere(csmHod)).toEqual({
      year: { batch: { departmentId: "dept-csm" } },
    });

    expect(buildMembershipScopeWhere(secAStudent)).toEqual({
      organizationId: "org-1",
      OR: [
        { sectionId: { in: ["sec-csm-a"] } },
        { memberSections: { some: { sectionId: { in: ["sec-csm-a"] } } } },
      ],
    });
  });

  it("prunes Regulation -> Department -> Batch -> Year -> Section tree to viewer scope", () => {
    const tree = [
      {
        id: "reg-r25",
        departments: [
          {
            id: "dept-csm",
            batches: [
              {
                id: "batch-2025-2029",
                years: [
                  {
                    id: "yr-1",
                    sections: [{ id: "sec-csm-a" }, { id: "sec-csm-b" }],
                  },
                ],
              },
              {
                id: "batch-2024-2028",
                years: [
                  {
                    id: "yr-2",
                    sections: [{ id: "sec-csm-2a" }],
                  },
                ],
              },
            ],
          },
          {
            id: "dept-cse",
            batches: [
              {
                id: "batch-cse-2025",
                years: [
                  {
                    id: "yr-cse-1",
                    sections: [{ id: "sec-cse-a" }],
                  },
                ],
              },
            ],
          },
        ],
      },
    ];

    expect(pruneStructureTreeForScope(tree, secAStudent)).toEqual([
      {
        id: "reg-r25",
        departments: [
          {
            id: "dept-csm",
            batches: [
              {
                id: "batch-2025-2029",
                years: [
                  {
                    id: "yr-1",
                    sections: [{ id: "sec-csm-a" }],
                  },
                ],
              },
            ],
          },
        ],
      },
    ]);

    expect(pruneStructureTreeForScope(tree, batchCoordinator)).toEqual([
      {
        id: "reg-r25",
        departments: [
          {
            id: "dept-csm",
            batches: [
              {
                id: "batch-2025-2029",
                years: [
                  {
                    id: "yr-1",
                    sections: [{ id: "sec-csm-a" }, { id: "sec-csm-b" }],
                  },
                ],
              },
            ],
          },
        ],
      },
    ]);

    expect(pruneStructureTreeForScope(tree, orgAdmin)).toEqual(tree);
  });

  it("clamps Student and CR memberships strictly to assigned section(s) even when membership metadata says ORG or DEPARTMENT", () => {
    const legacyStudent = scopeProfileFromActiveMembership({
      scopeType: "ORG",
      scopeId: "org-1",
      organization: { id: "org-1" },
      role: { name: "Student" },
      section: { id: "sec-csm-a" },
      memberSections: [],
    });

    expect(legacyStudent.scopeType).toBe("SECTION");
    expect(legacyStudent.scopeId).toBe("sec-csm-a");
    expect(getAllowedSectionIds(legacyStudent)).toEqual(["sec-csm-a"]);
    expect(
      canAccessScopedResource(legacyStudent, {
        organizationId: "org-1",
        sectionId: "sec-csm-a",
      })
    ).toBe(true);
    expect(
      canAccessScopedResource(legacyStudent, {
        organizationId: "org-1",
        sectionId: "sec-csm-b",
      })
    ).toBe(false);
    expect(
      canAccessScopedResource(legacyStudent, {
        organizationId: "org-1",
        sectionId: null,
      })
    ).toBe(false);
    expect(buildHierarchicalResourceWhere(legacyStudent)).toEqual({
      organizationId: "org-1",
      sectionId: { in: ["sec-csm-a"] },
    });
    expect(buildSectionResourceWhere(legacyStudent)).toEqual({
      organizationId: "org-1",
      sectionId: { in: ["sec-csm-a"] },
    });

    const unassignedCr = scopeProfileFromMemberCtx({
      organizationId: "org-1",
      sectionId: null,
      roleName: "CR",
      authority: {
        scopeType: "DEPARTMENT",
        scopeId: "dept-csm",
        extraSectionIds: [],
      },
    });
    expect(unassignedCr.scopeType).toBe("SECTION");
    expect(unassignedCr.scopeId).toBeNull();
    expect(getAllowedSectionIds(unassignedCr)).toEqual([]);
    expect(
      canAccessScopedResource(unassignedCr, {
        organizationId: "org-1",
        sectionId: "sec-csm-a",
      })
    ).toBe(false);
    expect(
      canAccessScopedResource(unassignedCr, {
        organizationId: "org-1",
        sectionId: null,
      })
    ).toBe(false);

    const legacyUnassignedFaculty = scopeProfileFromActiveMembership({
      scopeType: "ORG",
      scopeId: "org-1",
      organization: { id: "org-1" },
      role: { name: "Faculty" },
      section: null,
      memberSections: [],
      memberDepartments: [],
    });
    expect(legacyUnassignedFaculty.scopeType).toBe("DEPARTMENT");
    expect(legacyUnassignedFaculty.scopeId).toBeNull();
    expect(
      canAccessScopedResource(legacyUnassignedFaculty, {
        organizationId: "org-1",
        departmentId: "dept-csm",
        sectionId: "sec-csm-b",
      })
    ).toBe(false);

    const orgGovernanceAdmin = scopeProfileFromActiveMembership({
      scopeType: "ORG",
      scopeId: "org-1",
      organization: { id: "org-1" },
      role: { name: "Admin" },
      section: null,
      memberSections: [],
    });
    expect(orgGovernanceAdmin.scopeType).toBe("ORG");
    expect(
      canAccessScopedResource(orgGovernanceAdmin, {
        organizationId: "org-1",
        sectionId: "sec-csm-b",
      })
    ).toBe(true);
  });

  it("denies students access to out-of-section items/projects even if they previously uploaded or joined them", () => {
    const secBStudent = scopeProfileFromActiveMembership({
      scopeType: "SECTION",
      scopeId: "sec-csm-b",
      organization: { id: "org-1" },
      role: { name: "Student" },
      section: { id: "sec-csm-b" },
      memberSections: [],
    });

    expect(
      canMemberAccessContentItem({
        scope: secBStudent,
        target: { organizationId: "org-1", sectionId: "sec-csm-a" },
        userId: "user-1",
        uploaderId: "user-1",
        isFacultyOrStaff: false,
      })
    ).toBe(false);

    expect(
      canMemberAccessContentItem({
        scope: secBStudent,
        target: { organizationId: "org-1", sectionId: "sec-csm-b" },
        userId: "user-1",
        uploaderId: "user-2",
        isFacultyOrStaff: false,
      })
    ).toBe(true);

    expect(
      canMemberAccessProjectRecord({
        scope: secBStudent,
        target: { organizationId: "org-1", sectionId: "sec-csm-a" },
        isTeamMember: true,
        isFacultyOrMentor: false,
      })
    ).toBe(false);

    expect(
      canMemberAccessProjectRecord({
        scope: secBStudent,
        target: { organizationId: "org-1", sectionId: "sec-csm-b" },
        isTeamMember: true,
        isFacultyOrMentor: false,
      })
    ).toBe(true);
  });

  it("restricts department-scoped faculty strictly to their assigned department across resources and memberships", () => {
    const csmFaculty = scopeProfileFromActiveMembership({
      scopeType: "DEPARTMENT",
      scopeId: "dept-csm",
      organization: { id: "org-1" },
      role: { name: "Faculty" },
      section: null,
      memberSections: [],
    });

    expect(csmFaculty.scopeType).toBe("DEPARTMENT");
    expect(csmFaculty.scopeId).toBe("dept-csm");

    expect(
      canAccessScopedResource(csmFaculty, {
        organizationId: "org-1",
        departmentId: "dept-csm",
        sectionId: "sec-csm-a",
      })
    ).toBe(true);
    expect(
      canAccessScopedResource(csmFaculty, {
        organizationId: "org-1",
        departmentId: "dept-cse",
        sectionId: "sec-cse-a",
      })
    ).toBe(false);
    expect(
      canAccessScopedResource(csmFaculty, {
        organizationId: "org-1",
        departmentId: null,
        sectionId: null,
      })
    ).toBe(false);

    expect(
      canMemberAccessContentItem({
        scope: csmFaculty,
        target: { organizationId: "org-1", departmentId: "dept-cse", sectionId: "sec-cse-a" },
        userId: "fac-1",
        uploaderId: "fac-1",
        isFacultyOrStaff: true,
      })
    ).toBe(false);

    expect(
      canMemberAccessProjectRecord({
        scope: csmFaculty,
        target: { organizationId: "org-1", departmentId: "dept-cse", sectionId: "sec-cse-a" },
        isTeamMember: true,
        isFacultyOrMentor: true,
      })
    ).toBe(false);

    expect(buildMembershipScopeWhere(csmFaculty)).toEqual({
      organizationId: "org-1",
      OR: [
        { scopeType: "DEPARTMENT", scopeId: "dept-csm" },
        { memberDepartments: { some: { departmentId: "dept-csm" } } },
        { section: { year: { batch: { departmentId: "dept-csm" } } } },
        {
          memberSections: {
            some: {
              section: { year: { batch: { departmentId: "dept-csm" } } },
            },
          },
        },
      ],
    });

    const tree = [
      {
        id: "reg-r25",
        departments: [
          {
            id: "dept-csm",
            batches: [{ id: "b-csm", years: [{ id: "y-1", sections: [{ id: "sec-csm-a" }] }] }],
          },
          {
            id: "dept-cse",
            batches: [{ id: "b-cse", years: [{ id: "y-2", sections: [{ id: "sec-cse-a" }] }] }],
          },
        ],
      },
    ];
    expect(pruneStructureTreeForScope(tree, csmFaculty)).toEqual([
      {
        id: "reg-r25",
        departments: [
          {
            id: "dept-csm",
            batches: [{ id: "b-csm", years: [{ id: "y-1", sections: [{ id: "sec-csm-a" }] }] }],
          },
        ],
      },
    ]);

    expect(buildHierarchicalResourceWhere(csmFaculty)).toEqual({
      organizationId: "org-1",
      OR: [
        { departmentId: "dept-csm" },
        { batch: { departmentId: "dept-csm" } },
        { year: { batch: { departmentId: "dept-csm" } } },
        { section: { year: { batch: { departmentId: "dept-csm" } } } },
      ],
    });

    const filteredInvites = filterScopedInvites(
      [
        { id: "org", scopeType: "ORG", scopeId: "org-1" },
        { id: "reg", scopeType: "REGULATION", scopeId: "reg-r25" },
        { id: "csm", scopeType: "DEPARTMENT", scopeId: "dept-csm" },
        { id: "cse", scopeType: "DEPARTMENT", scopeId: "dept-cse" },
        { id: "csm-sec", scopeType: "SECTION", scopeId: "sec-csm-a" },
        { id: "cse-sec", scopeType: "SECTION", scopeId: "sec-cse-a" },
      ],
      csmFaculty,
      [{ id: "dept-csm", regulationId: "reg-r25" }],
      [
        {
          id: "sec-csm-a",
          yearId: "y-1",
          batchId: "b-csm",
          departmentId: "dept-csm",
          regulationId: "reg-r25",
        },
      ]
    );
    expect(filteredInvites.map((inv) => inv.id)).toEqual(["csm", "csm-sec"]);
  });

  it("grants multi-department faculty access strictly to all assigned departments and blocks unassigned ones", () => {
    const multiDeptFaculty = scopeProfileFromActiveMembership({
      scopeType: "DEPARTMENT",
      scopeId: "dept-csm",
      organization: { id: "org-1" },
      role: { name: "Faculty" },
      section: null,
      memberSections: [],
      memberDepartments: [
        { department: { id: "dept-csm" } },
        { department: { id: "dept-csd" } },
      ],
    });

    expect(getAllowedDepartmentIds(multiDeptFaculty)).toEqual([
      "dept-csm",
      "dept-csd",
    ]);

    expect(
      canMemberAccessContentItem({
        scope: multiDeptFaculty,
        target: { organizationId: "org-1", departmentId: "dept-csd", sectionId: "sec-csd-a" },
        userId: "fac-1",
        uploaderId: "student-1",
        isFacultyOrStaff: true,
      })
    ).toBe(true);
    expect(
      canMemberAccessProjectRecord({
        scope: multiDeptFaculty,
        target: { organizationId: "org-1", departmentId: "dept-cse", sectionId: "sec-cse-a" },
        isTeamMember: false,
        isFacultyOrMentor: true,
      })
    ).toBe(false);
    expect(
      canAccessScopedResource(multiDeptFaculty, {
        organizationId: "org-1",
        departmentId: null,
        sectionId: null,
      })
    ).toBe(false);

    expect(buildHierarchicalResourceWhere(multiDeptFaculty)).toEqual({
      organizationId: "org-1",
      OR: [
        { departmentId: { in: ["dept-csm", "dept-csd"] } },
        { batch: { departmentId: { in: ["dept-csm", "dept-csd"] } } },
        { year: { batch: { departmentId: { in: ["dept-csm", "dept-csd"] } } } },
        {
          section: {
            year: { batch: { departmentId: { in: ["dept-csm", "dept-csd"] } } },
          },
        },
      ],
    });

    const authority = memberAuthorityFromActiveMembership(
      {
        scopeType: "ORG",
        scopeId: "org-1",
        organization: { id: "org-1" },
        role: { name: "Faculty" },
        section: null,
        memberSections: [],
        memberDepartments: [
          { department: { id: "dept-csm" } },
          { department: { id: "dept-csd" } },
        ],
      },
      ["UPLOAD_CONTENT", "VIEW_CONTENT"],
      "faculty@college.edu"
    );
    expect(authority.scopeType).toBe("DEPARTMENT");
    expect(authority.scopeId).toBe("dept-csm");
    expect(authority.extraDepartmentIds).toEqual(["dept-csm", "dept-csd"]);

    // HOD promoted from a Section still resolves DEPARTMENT-wide visibility over every section in their department
    const hodFromSection = scopeProfileFromActiveMembership({
      scopeType: "SECTION",
      scopeId: "sec-csd-a",
      organization: { id: "org-1" },
      role: {
        name: "HOD",
        permissions: [
          { permissionKey: "MANAGE_STRUCTURE" },
          { permissionKey: "MANAGE_MEMBERS" },
          { permissionKey: "MANAGE_ROLES" },
        ],
      },
      section: {
        id: "sec-csd-a",
        year: { batch: { departmentId: "dept-csd", department: { id: "dept-csd" } } },
      },
      memberSections: [{ section: { id: "sec-csd-a" } }],
      memberDepartments: [],
    });

    expect(hodFromSection.scopeType).toBe("DEPARTMENT");
    expect(hodFromSection.scopeId).toBe("dept-csd");
    expect(
      canAccessScopedResource(hodFromSection, {
        organizationId: "org-1",
        departmentId: "dept-csd",
        batchId: "batch-csd-2026",
        yearId: "yr-csd-2",
        sectionId: "sec-csd-d",
      })
    ).toBe(true);
    expect(
      canAccessScopedResource(hodFromSection, {
        organizationId: "org-1",
        departmentId: "dept-cse",
        sectionId: "sec-cse-a",
      })
    ).toBe(false);

    // Per-department roles attached to memberDepartments are preserved on authority and enforced per target department
    const crossDeptAuthority = memberAuthorityFromActiveMembership(
      {
        scopeType: "DEPARTMENT",
        scopeId: "dept-csm",
        organization: { id: "org-1" },
        role: { name: "HOD" },
        section: null,
        memberSections: [],
        memberDepartments: [
          {
            department: { id: "dept-csm" },
            role: {
              id: "r-hod",
              name: "HOD",
              permissions: [
                { permissionKey: "MANAGE_MEMBERS" },
                { permissionKey: "UPLOAD_CONTENT" },
                { permissionKey: "VIEW_CONTENT" },
              ],
            },
          },
          {
            department: { id: "dept-cse" },
            role: {
              id: "r-fac",
              name: "Faculty",
              permissions: [
                { permissionKey: "UPLOAD_CONTENT" },
                { permissionKey: "VIEW_CONTENT" },
              ],
            },
          },
        ],
      },
      ["MANAGE_MEMBERS", "UPLOAD_CONTENT", "VIEW_CONTENT"],
      "faculty@college.edu"
    );

    expect(crossDeptAuthority.departmentGrants).toHaveLength(2);
    expect(
      hasScopedPermission(crossDeptAuthority, "MANAGE_MEMBERS", {
        organizationId: "org-1",
        departmentId: "dept-csm",
        sectionId: "sec-csm-a",
      })
    ).toBe(true);
    expect(
      hasScopedPermission(crossDeptAuthority, "MANAGE_MEMBERS", {
        organizationId: "org-1",
        departmentId: "dept-cse",
        sectionId: "sec-cse-a",
      })
    ).toBe(false);
  });
});
