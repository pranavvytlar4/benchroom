import { describe, expect, it } from "vitest";
import {
  buildHierarchicalResourceWhere,
  buildMembershipScopeWhere,
  buildSectionNodeWhere,
  buildSectionResourceWhere,
  canAccessScopedResource,
  getAllowedSectionIds,
  pruneStructureTreeForScope,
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
      batchId: "batch-2025-2029",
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
});
