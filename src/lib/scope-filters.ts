import {
  isDepartmentWideRole,
  isPlatformOwnerEmail,
  isSectionRestrictedStudentRole,
  mergeDepartmentPermissions,
  resolveEffectiveMemberScope,
  type DepartmentRoleGrant,
  type MembershipAuthority,
  type ScopeLevel,
} from "@/lib/rbac";

export interface MemberScopeProfile {
  organizationId: string;
  scopeType: ScopeLevel;
  scopeId?: string | null;
  primarySectionId?: string | null;
  extraDepartmentIds?: string[];
  extraSectionIds?: string[];
  departmentGrants?: DepartmentRoleGrant[];
}

export interface ScopedTargetHierarchy {
  organizationId: string;
  regulationId?: string | null;
  departmentId?: string | null;
  batchId?: string | null;
  yearId?: string | null;
  sectionId?: string | null;
}

/**
 * Extracts all unique Section IDs assigned to a membership (primary + MemberSection rows).
 */
export function getAllowedSectionIds(profile: MemberScopeProfile): string[] {
  const ids = new Set<string>();
  if (profile.primarySectionId) {
    ids.add(profile.primarySectionId);
  }
  if (profile.scopeType === "SECTION" && profile.scopeId) {
    ids.add(profile.scopeId);
  }
  for (const extra of profile.extraSectionIds ?? []) {
    if (extra) {
      ids.add(extra);
    }
  }
  return Array.from(ids);
}

/**
 * Extracts all unique Department IDs assigned to a DEPARTMENT-scoped membership.
 */
export function getAllowedDepartmentIds(profile: MemberScopeProfile): string[] {
  const ids = new Set<string>();
  if (profile.scopeType === "DEPARTMENT" && profile.scopeId) {
    ids.add(profile.scopeId);
  }
  if (profile.scopeType === "DEPARTMENT") {
    for (const extra of profile.extraDepartmentIds ?? []) {
      if (extra) {
        ids.add(extra);
      }
    }
  }
  return Array.from(ids);
}

function deptFilterClause(deptIds: readonly string[]) {
  return deptIds.length === 1 ? deptIds[0] : { in: [...deptIds] };
}

/**
 * Builds a MemberScopeProfile from WorkspaceShell / getDashboardContext `activeMembership`.
 */
export function scopeProfileFromActiveMembership(activeMembership: {
  scopeType: ScopeLevel;
  scopeId: string | null;
  organization: { id: string };
  role?: {
    name: string;
    permissions?: readonly { permissionKey: string }[];
  } | null;
  section: {
    id: string;
    year?: {
      batch?: {
        departmentId?: string;
        department?: { id: string };
      };
    };
  } | null;
  memberSections: { section: { id: string } }[];
  memberDepartments?: {
    department: { id: string };
    role?: {
      id?: string;
      name: string;
      permissions?: readonly { permissionKey: string }[];
    } | null;
  }[];
}): MemberScopeProfile {
  const primarySectionId = activeMembership.section?.id ?? null;
  const sectionDepartmentId =
    activeMembership.section?.year?.batch?.department?.id ??
    activeMembership.section?.year?.batch?.departmentId ??
    null;
  const rawExtraDeptIds = (activeMembership.memberDepartments ?? []).map(
    (md) => md.department.id
  );
  const permissions = (activeMembership.role?.permissions ?? []).map(
    (p) => p.permissionKey
  );
  const hasDepartmentWideGrant = (activeMembership.memberDepartments ?? []).some(
    (md) => isDepartmentWideRole(md.role?.name)
  );
  const effective = resolveEffectiveMemberScope({
    roleName: activeMembership.role?.name,
    permissions,
    scopeType: activeMembership.scopeType,
    scopeId: activeMembership.scopeId,
    sectionId: primarySectionId,
    sectionDepartmentId,
    extraDepartmentIds: rawExtraDeptIds,
    hasDepartmentWideGrant,
    organizationId: activeMembership.organization.id,
  });
  const restrictExtraDepts =
    isSectionRestrictedStudentRole(activeMembership.role?.name) ||
    effective.scopeType === "ORG";
  const departmentGrants: DepartmentRoleGrant[] = restrictExtraDepts
    ? []
    : (activeMembership.memberDepartments ?? []).map((md) => {
        const effectiveRole = md.role ?? activeMembership.role;
        return {
          departmentId: md.department.id,
          roleId: md.role?.id ?? null,
          roleName: effectiveRole?.name ?? "",
          permissions: (effectiveRole?.permissions ?? []).map(
            (p) => p.permissionKey
          ),
        };
      });
  return {
    organizationId: activeMembership.organization.id,
    scopeType: effective.scopeType,
    scopeId: effective.scopeId,
    primarySectionId,
    extraDepartmentIds: restrictExtraDepts ? [] : rawExtraDeptIds,
    extraSectionIds: activeMembership.memberSections.map((ms) => ms.section.id),
    departmentGrants,
  };
}

/**
 * Builds a MembershipAuthority from WorkspaceShell `activeMembership` and resolved permissions.
 */
export function memberAuthorityFromActiveMembership(
  activeMembership: {
    scopeType: ScopeLevel;
    scopeId: string | null;
    organization: { id: string };
    role?: {
      name: string;
      permissions?: readonly { permissionKey: string }[];
    } | null;
    section: { id: string } | null;
    memberSections: { section: { id: string } }[];
    memberDepartments?: {
      department: { id: string };
      role?: {
        id?: string;
        name: string;
        permissions?: readonly { permissionKey: string }[];
      } | null;
    }[];
  },
  permissions: readonly string[],
  userEmail?: string | null
): MembershipAuthority {
  const scope = scopeProfileFromActiveMembership(activeMembership);
  if (isPlatformOwnerEmail(userEmail)) {
    return {
      organizationId: activeMembership.organization.id,
      scopeType: "ORG",
      scopeId: activeMembership.organization.id,
      extraDepartmentIds: [],
      extraSectionIds: [],
      permissions,
      departmentGrants: [],
    };
  }
  const mergedPermissions = mergeDepartmentPermissions(
    permissions,
    scope.departmentGrants
  );
  return {
    organizationId: activeMembership.organization.id,
    scopeType: scope.scopeType,
    scopeId: scope.scopeId,
    extraDepartmentIds: scope.extraDepartmentIds ?? [],
    extraSectionIds: scope.extraSectionIds ?? [],
    permissions: mergedPermissions,
    departmentGrants: scope.departmentGrants ?? [],
  };
}

/**
 * Builds a MemberScopeProfile from RBAC `ResolvedMemberContext`.
 */
export function scopeProfileFromMemberCtx(memberCtx: {
  organizationId: string;
  sectionId: string | null;
  sectionDepartmentId?: string | null;
  roleName?: string | null;
  authority: {
    scopeType: ScopeLevel;
    scopeId?: string | null;
    extraDepartmentIds?: string[];
    extraSectionIds?: string[];
    permissions?: readonly string[];
    departmentGrants?: readonly DepartmentRoleGrant[];
  };
}): MemberScopeProfile {
  const rawExtraDeptIds = memberCtx.authority.extraDepartmentIds ?? [];
  const hasDepartmentWideGrant = Boolean(
    memberCtx.authority.departmentGrants?.some((g) =>
      isDepartmentWideRole(g.roleName)
    )
  );
  const effective = resolveEffectiveMemberScope({
    roleName: memberCtx.roleName,
    permissions: memberCtx.authority.permissions,
    scopeType: memberCtx.authority.scopeType,
    scopeId: memberCtx.authority.scopeId,
    sectionId: memberCtx.sectionId,
    sectionDepartmentId: memberCtx.sectionDepartmentId ?? null,
    extraDepartmentIds: rawExtraDeptIds,
    hasDepartmentWideGrant,
    organizationId: memberCtx.organizationId,
  });
  const restrictExtraDepts =
    isSectionRestrictedStudentRole(memberCtx.roleName) ||
    effective.scopeType === "ORG";
  return {
    organizationId: memberCtx.organizationId,
    scopeType: effective.scopeType,
    scopeId: effective.scopeId,
    primarySectionId: memberCtx.sectionId,
    extraDepartmentIds: restrictExtraDepts ? [] : rawExtraDeptIds,
    extraSectionIds: memberCtx.authority.extraSectionIds ?? [],
  };
}

/**
 * Strictly checks whether a member's scope grants visibility of a single resource.
 * SECTION-scoped members can access ONLY items belonging to their allowed section(s).
 */
export function canAccessScopedResource(
  profile: MemberScopeProfile,
  target: ScopedTargetHierarchy
): boolean {
  if (profile.organizationId !== target.organizationId) {
    return false;
  }

  switch (profile.scopeType) {
    case "ORG":
      return true;
    case "REGULATION":
      return Boolean(profile.scopeId && target.regulationId === profile.scopeId);
    case "DEPARTMENT": {
      const deptIds = getAllowedDepartmentIds(profile);
      return Boolean(target.departmentId && deptIds.includes(target.departmentId));
    }
    case "BATCH":
      return Boolean(profile.scopeId && target.batchId === profile.scopeId);
    case "YEAR":
      return Boolean(profile.scopeId && target.yearId === profile.scopeId);
    case "SECTION": {
      const sectionIds = getAllowedSectionIds(profile);
      return Boolean(target.sectionId && sectionIds.includes(target.sectionId));
    }
    default:
      return false;
  }
}

/**
 * Checks whether a member can access a specific ContentItem.
 * Student/CR roles must strictly match their assigned section(s);
 * faculty/staff can also access items they uploaded directly.
 */
export function canMemberAccessContentItem(params: {
  scope: MemberScopeProfile;
  target: ScopedTargetHierarchy;
  userId?: string;
  uploaderId?: string;
  isFacultyOrStaff?: boolean;
}): boolean {
  return canAccessScopedResource(params.scope, params.target);
}

/**
 * Checks whether a member can access a specific Project.
 * All non-ORG members are strictly bound to their assigned department/batch/year/section scope.
 */
export function canMemberAccessProjectRecord(params: {
  scope: MemberScopeProfile;
  target: ScopedTargetHierarchy;
  isTeamMember?: boolean;
  isFacultyOrMentor?: boolean;
}): boolean {
  return canAccessScopedResource(params.scope, params.target);
}

/**
 * Prisma `where` filter for `Section` rows (e.g. dropdown options and section pickers).
 */
export function buildSectionNodeWhere(profile: MemberScopeProfile) {
  switch (profile.scopeType) {
    case "ORG":
      return {};
    case "REGULATION":
      return profile.scopeId
        ? { year: { batch: { department: { regulationId: profile.scopeId } } } }
        : { id: { in: [] as string[] } };
    case "DEPARTMENT": {
      const deptIds = getAllowedDepartmentIds(profile);
      return deptIds.length > 0
        ? { year: { batch: { departmentId: deptFilterClause(deptIds) } } }
        : { id: { in: [] as string[] } };
    }
    case "BATCH":
      return profile.scopeId
        ? { year: { batchId: profile.scopeId } }
        : { id: { in: [] as string[] } };
    case "YEAR":
      return profile.scopeId
        ? { yearId: profile.scopeId }
        : { id: { in: [] as string[] } };
    case "SECTION":
      return { id: { in: getAllowedSectionIds(profile) } };
    default:
      return { id: { in: [] as string[] } };
  }
}

/**
 * Prisma `where` filter for models anchored strictly to a `Section` (`Subject`, `Project`).
 */
export function buildSectionResourceWhere(profile: MemberScopeProfile) {
  switch (profile.scopeType) {
    case "ORG":
      return { organizationId: profile.organizationId };
    case "REGULATION":
      return {
        organizationId: profile.organizationId,
        ...(profile.scopeId
          ? {
              section: {
                year: {
                  batch: { department: { regulationId: profile.scopeId } },
                },
              },
            }
          : { id: { in: [] as string[] } }),
      };
    case "DEPARTMENT": {
      const deptIds = getAllowedDepartmentIds(profile);
      return {
        organizationId: profile.organizationId,
        ...(deptIds.length > 0
          ? { section: { year: { batch: { departmentId: deptFilterClause(deptIds) } } } }
          : { id: { in: [] as string[] } }),
      };
    }
    case "BATCH":
      return {
        organizationId: profile.organizationId,
        ...(profile.scopeId
          ? { section: { year: { batchId: profile.scopeId } } }
          : { id: { in: [] as string[] } }),
      };
    case "YEAR":
      return {
        organizationId: profile.organizationId,
        ...(profile.scopeId
          ? { section: { yearId: profile.scopeId } }
          : { id: { in: [] as string[] } }),
      };
    case "SECTION":
      return {
        organizationId: profile.organizationId,
        sectionId: { in: getAllowedSectionIds(profile) },
      };
    default:
      return { organizationId: profile.organizationId, id: { in: [] as string[] } };
  }
}

/**
 * Prisma `where` filter for hierarchical models (`ContentItem`, `Schedule`).
 * Section-scoped users receive ONLY items directly attached to their section(s).
 */
export function buildHierarchicalResourceWhere(profile: MemberScopeProfile) {
  switch (profile.scopeType) {
    case "ORG":
      return { organizationId: profile.organizationId };
    case "REGULATION":
      return {
        organizationId: profile.organizationId,
        ...(profile.scopeId
          ? {
              OR: [
                { regulationId: profile.scopeId },
                {
                  section: {
                    year: {
                      batch: { department: { regulationId: profile.scopeId } },
                    },
                  },
                },
              ],
            }
          : { id: { in: [] as string[] } }),
      };
    case "DEPARTMENT": {
      const deptIds = getAllowedDepartmentIds(profile);
      const deptClause = deptFilterClause(deptIds);
      return {
        organizationId: profile.organizationId,
        ...(deptIds.length > 0
          ? {
              OR: [
                { departmentId: deptClause },
                { batch: { departmentId: deptClause } },
                { year: { batch: { departmentId: deptClause } } },
                { section: { year: { batch: { departmentId: deptClause } } } },
              ],
            }
          : { id: { in: [] as string[] } }),
      };
    }
    case "BATCH":
      return {
        organizationId: profile.organizationId,
        ...(profile.scopeId
          ? {
              OR: [
                { batchId: profile.scopeId },
                { section: { year: { batchId: profile.scopeId } } },
              ],
            }
          : { id: { in: [] as string[] } }),
      };
    case "YEAR":
      return {
        organizationId: profile.organizationId,
        ...(profile.scopeId
          ? {
              OR: [
                { yearId: profile.scopeId },
                { section: { yearId: profile.scopeId } },
              ],
            }
          : { id: { in: [] as string[] } }),
      };
    case "SECTION":
      return {
        organizationId: profile.organizationId,
        sectionId: { in: getAllowedSectionIds(profile) },
      };
    default:
      return { organizationId: profile.organizationId, id: { in: [] as string[] } };
  }
}

/**
 * Prisma `where` filter for listing organization memberships within the viewer's scope.
 */
export function buildMembershipScopeWhere(profile: MemberScopeProfile) {
  switch (profile.scopeType) {
    case "ORG":
      return { organizationId: profile.organizationId };
    case "REGULATION":
      return {
        organizationId: profile.organizationId,
        ...(profile.scopeId
          ? {
              OR: [
                { scopeType: "REGULATION" as const, scopeId: profile.scopeId },
                {
                  section: {
                    year: {
                      batch: { department: { regulationId: profile.scopeId } },
                    },
                  },
                },
                {
                  memberSections: {
                    some: {
                      section: {
                        year: {
                          batch: { department: { regulationId: profile.scopeId } },
                        },
                      },
                    },
                  },
                },
              ],
            }
          : { id: { in: [] as string[] } }),
      };
    case "DEPARTMENT": {
      const deptIds = getAllowedDepartmentIds(profile);
      const deptClause = deptFilterClause(deptIds);
      return {
        organizationId: profile.organizationId,
        ...(deptIds.length > 0
          ? {
              OR: [
                { scopeType: "DEPARTMENT" as const, scopeId: deptClause },
                {
                  memberDepartments: {
                    some: { departmentId: deptClause },
                  },
                },
                {
                  section: { year: { batch: { departmentId: deptClause } } },
                },
                {
                  memberSections: {
                    some: {
                      section: {
                        year: { batch: { departmentId: deptClause } },
                      },
                    },
                  },
                },
              ],
            }
          : { id: { in: [] as string[] } }),
      };
    }
    case "BATCH":
      return {
        organizationId: profile.organizationId,
        ...(profile.scopeId
          ? {
              OR: [
                { scopeType: "BATCH" as const, scopeId: profile.scopeId },
                { section: { year: { batchId: profile.scopeId } } },
                {
                  memberSections: {
                    some: { section: { year: { batchId: profile.scopeId } } },
                  },
                },
              ],
            }
          : { id: { in: [] as string[] } }),
      };
    case "YEAR":
      return {
        organizationId: profile.organizationId,
        ...(profile.scopeId
          ? {
              OR: [
                { scopeType: "YEAR" as const, scopeId: profile.scopeId },
                { section: { yearId: profile.scopeId } },
                {
                  memberSections: {
                    some: { section: { yearId: profile.scopeId } },
                  },
                },
              ],
            }
          : { id: { in: [] as string[] } }),
      };
    case "SECTION": {
      const sectionIds = getAllowedSectionIds(profile);
      return {
        organizationId: profile.organizationId,
        OR: [
          { sectionId: { in: sectionIds } },
          { memberSections: { some: { sectionId: { in: sectionIds } } } },
        ],
      };
    }
    default:
      return { organizationId: profile.organizationId, id: { in: [] as string[] } };
  }
}

/**
 * Prunes a Regulation -> Department -> Batch -> Year -> Section tree so users only see
 * structural nodes inside their granted scope.
 */
export function pruneStructureTreeForScope<
  TSection extends { id: string },
  TYear extends { id: string; sections: TSection[] },
  TBatch extends { id: string; years: TYear[] },
  TDept extends { id: string; batches: TBatch[] },
  TReg extends { id: string; departments: TDept[] },
>(regulations: TReg[], profile: MemberScopeProfile): TReg[] {
  if (profile.scopeType === "ORG") {
    return regulations;
  }

  return regulations
    .map((reg) => {
      if (profile.scopeType === "REGULATION" && reg.id !== profile.scopeId) {
        return null;
      }

      const deptIds =
        profile.scopeType === "DEPARTMENT"
          ? getAllowedDepartmentIds(profile)
          : [];
      const departments = reg.departments
        .map((dept) => {
          if (profile.scopeType === "DEPARTMENT" && !deptIds.includes(dept.id)) {
            return null;
          }

          const batches = dept.batches
            .map((batch) => {
              if (profile.scopeType === "BATCH" && batch.id !== profile.scopeId) {
                return null;
              }

              const years = batch.years
                .map((yr) => {
                  if (profile.scopeType === "YEAR" && yr.id !== profile.scopeId) {
                    return null;
                  }

                  const sections = yr.sections.filter((sec) =>
                    canAccessScopedResource(profile, {
                      organizationId: profile.organizationId,
                      regulationId: reg.id,
                      departmentId: dept.id,
                      batchId: batch.id,
                      yearId: yr.id,
                      sectionId: sec.id,
                    })
                  );

                  if (profile.scopeType === "SECTION" && sections.length === 0) {
                    return null;
                  }

                  return { ...yr, sections };
                })
                .filter((yr): yr is TYear => yr !== null);

              if (
                (profile.scopeType === "YEAR" || profile.scopeType === "SECTION") &&
                years.length === 0
              ) {
                return null;
              }

              return { ...batch, years };
            })
            .filter((batch): batch is TBatch => batch !== null);

          if (
            (profile.scopeType === "BATCH" ||
              profile.scopeType === "YEAR" ||
              profile.scopeType === "SECTION") &&
            batches.length === 0
          ) {
            return null;
          }

          return { ...dept, batches };
        })
        .filter((dept): dept is TDept => dept !== null);

      if (profile.scopeType !== "REGULATION" && departments.length === 0) {
        return null;
      }

      return { ...reg, departments };
    })
    .filter((reg): reg is TReg => reg !== null);
}

/**
 * Filters invite links / email invites so non-ORG viewers (e.g. Department Faculty or HOD)
 * only see invites targeting scopes inside their own assigned hierarchy.
 */
export function filterScopedInvites<
  T extends { scopeType: ScopeLevel | string; scopeId: string | null },
>(
  records: ReadonlyArray<T>,
  scope: MemberScopeProfile,
  departments: ReadonlyArray<{ id: string; regulationId?: string }>,
  sections: ReadonlyArray<{
    id: string;
    yearId: string;
    batchId: string;
    departmentId?: string;
    regulationId?: string;
  }>
): T[] {
  if (scope.scopeType === "ORG") {
    return [...records];
  }

  const deptRegById = new Map<string, string | undefined>();
  for (const d of departments) {
    deptRegById.set(d.id, d.regulationId);
  }
  const batchById = new Map<
    string,
    { departmentId?: string; regulationId?: string }
  >();
  const yearById = new Map<
    string,
    { batchId: string; departmentId?: string; regulationId?: string }
  >();
  const secById = new Map<
    string,
    {
      yearId: string;
      batchId: string;
      departmentId?: string;
      regulationId?: string;
    }
  >();

  for (const s of sections) {
    if (s.departmentId && !deptRegById.has(s.departmentId)) {
      deptRegById.set(s.departmentId, s.regulationId);
    }
    batchById.set(s.batchId, {
      departmentId: s.departmentId,
      regulationId: s.regulationId,
    });
    yearById.set(s.yearId, {
      batchId: s.batchId,
      departmentId: s.departmentId,
      regulationId: s.regulationId,
    });
    secById.set(s.id, {
      yearId: s.yearId,
      batchId: s.batchId,
      departmentId: s.departmentId,
      regulationId: s.regulationId,
    });
  }

  return records.filter((rec) => {
    const id = rec.scopeId;
    if (!id || rec.scopeType === "ORG") {
      return false;
    }
    if (rec.scopeType === "REGULATION") {
      return canAccessScopedResource(scope, {
        organizationId: scope.organizationId,
        regulationId: id,
      });
    }
    if (rec.scopeType === "DEPARTMENT") {
      return canAccessScopedResource(scope, {
        organizationId: scope.organizationId,
        regulationId: deptRegById.get(id) ?? null,
        departmentId: id,
      });
    }
    if (rec.scopeType === "BATCH") {
      const meta = batchById.get(id);
      if (!meta) return false;
      return canAccessScopedResource(scope, {
        organizationId: scope.organizationId,
        regulationId: meta.regulationId ?? null,
        departmentId: meta.departmentId ?? null,
        batchId: id,
      });
    }
    if (rec.scopeType === "YEAR") {
      const meta = yearById.get(id);
      if (!meta) return false;
      return canAccessScopedResource(scope, {
        organizationId: scope.organizationId,
        regulationId: meta.regulationId ?? null,
        departmentId: meta.departmentId ?? null,
        batchId: meta.batchId,
        yearId: id,
      });
    }
    if (rec.scopeType === "SECTION") {
      const meta = secById.get(id);
      if (!meta) return false;
      return canAccessScopedResource(scope, {
        organizationId: scope.organizationId,
        regulationId: meta.regulationId ?? null,
        departmentId: meta.departmentId ?? null,
        batchId: meta.batchId,
        yearId: meta.yearId,
        sectionId: id,
      });
    }
    return false;
  });
}
