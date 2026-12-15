export const OWNER_EMAIL = "vytlapranav@gmail.com";

export function isPlatformOwnerEmail(email?: string | null): boolean {
  return email?.trim().toLowerCase() === OWNER_EMAIL;
}

/**
 * Returns true when a role or member record belongs to the hidden Developer / Platform Owner tier.
 * College members should never see these records in roles, member directories, audit logs, or pickers.
 */
export function isPlatformOwnerOnlyRecord(params: {
  roleName?: string | null;
  email?: string | null;
}): boolean {
  return params.roleName === "Owner" || isPlatformOwnerEmail(params.email);
}

export const PERMISSION_KEYS = [
  "MANAGE_STRUCTURE",
  "MANAGE_ROLES",
  "INVITE_MEMBERS",
  "MANAGE_MEMBERS",
  "UPLOAD_CONTENT",
  "MANAGE_SCHEDULES",
  "ADD_PROJECT",
  "DELETE_OTHERS_CONTENT",
  "CREATE_SHARE_LINKS",
  "APPROVE_CONTENT",
  "VIEW_CONTENT",
] as const;

export type PermissionKey = (typeof PERMISSION_KEYS)[number];

export type ScopeLevel =
  | "ORG"
  | "REGULATION"
  | "DEPARTMENT"
  | "BATCH"
  | "YEAR"
  | "SECTION";

export interface DefaultRoleDefinition {
  name: string;
  description: string;
  scopeType: ScopeLevel;
  sortOrder: number;
  permissions: PermissionKey[];
}

/**
 * Default degree-college roles ordered by institutional hierarchy position (Owner → Guest).
 */
export const DEFAULT_ROLES: DefaultRoleDefinition[] = [
  {
    name: "Owner",
    description:
      "Exclusive owner role reserved solely for vytlapranav@gmail.com",
    scopeType: "ORG",
    sortOrder: 0,
    permissions: [...PERMISSION_KEYS],
  },
  {
    name: "Director",
    description: "View everything across the organization and approve content",
    scopeType: "ORG",
    sortOrder: 1,
    permissions: [
      "VIEW_CONTENT",
      "APPROVE_CONTENT",
      "ADD_PROJECT",
      "CREATE_SHARE_LINKS",
    ],
  },
  {
    name: "Dean",
    description:
      "Oversee academics, departments, and content approval across the organization",
    scopeType: "ORG",
    sortOrder: 2,
    permissions: [
      "VIEW_CONTENT",
      "APPROVE_CONTENT",
      "ADD_PROJECT",
      "CREATE_SHARE_LINKS",
    ],
  },
  {
    name: "Admin",
    description: "Full control, roles, regulations, and members across the organization",
    scopeType: "ORG",
    sortOrder: 3,
    permissions: [...PERMISSION_KEYS],
  },
  {
    name: "HOD",
    description: "Manage own department, faculty, sections, and department content",
    scopeType: "DEPARTMENT",
    sortOrder: 4,
    permissions: [
      "MANAGE_STRUCTURE",
      "INVITE_MEMBERS",
      "MANAGE_MEMBERS",
      "UPLOAD_CONTENT",
      "MANAGE_SCHEDULES",
      "ADD_PROJECT",
      "DELETE_OTHERS_CONTENT",
      "CREATE_SHARE_LINKS",
      "APPROVE_CONTENT",
      "VIEW_CONTENT",
    ],
  },
  {
    name: "Coordinator",
    description: "Coordinate department/batch schedules, events, and submissions",
    scopeType: "DEPARTMENT",
    sortOrder: 5,
    permissions: [
      "INVITE_MEMBERS",
      "MANAGE_MEMBERS",
      "UPLOAD_CONTENT",
      "MANAGE_SCHEDULES",
      "ADD_PROJECT",
      "CREATE_SHARE_LINKS",
      "VIEW_CONTENT",
    ],
  },
  {
    name: "Class Teacher",
    description: "Manage class section members, schedules, and section content",
    scopeType: "SECTION",
    sortOrder: 6,
    permissions: [
      "INVITE_MEMBERS",
      "MANAGE_MEMBERS",
      "UPLOAD_CONTENT",
      "MANAGE_SCHEDULES",
      "ADD_PROJECT",
      "CREATE_SHARE_LINKS",
      "VIEW_CONTENT",
    ],
  },
  {
    name: "Faculty",
    description: "Upload notes, PPTs, schedules, invite section members, and review projects",
    scopeType: "SECTION",
    sortOrder: 7,
    permissions: [
      "INVITE_MEMBERS",
      "UPLOAD_CONTENT",
      "MANAGE_SCHEDULES",
      "ADD_PROJECT",
      "CREATE_SHARE_LINKS",
      "VIEW_CONTENT",
    ],
  },
  {
    name: "CR",
    description: "Class Representative: post announcements, schedules, and add notes",
    scopeType: "SECTION",
    sortOrder: 8,
    permissions: [
      "UPLOAD_CONTENT",
      "MANAGE_SCHEDULES",
      "ADD_PROJECT",
      "CREATE_SHARE_LINKS",
      "VIEW_CONTENT",
    ],
  },
  {
    name: "Student",
    description: "View section content, add projects, and join project teams",
    scopeType: "SECTION",
    sortOrder: 9,
    permissions: ["VIEW_CONTENT", "ADD_PROJECT", "CREATE_SHARE_LINKS"],
  },
  {
    name: "Guest",
    description: "Read-only access through shared links",
    scopeType: "SECTION",
    sortOrder: 10,
    permissions: ["VIEW_CONTENT"],
  },
];

const DEFAULT_ROLE_SORT_ORDER_MAP = new Map(
  DEFAULT_ROLES.map((r) => [r.name, r.sortOrder])
);

export function getDefaultRoleSortOrder(roleName: string): number {
  return DEFAULT_ROLE_SORT_ORDER_MAP.get(roleName) ?? 100;
}

/**
 * Sorts roles by persisted position (sortOrder ascending), using hierarchy default rank
 * then alphabetical name as deterministic tie-breakers.
 */
export function sortRolesByPosition<
  T extends { name: string; sortOrder?: number | null },
>(roles: ReadonlyArray<T>): T[] {
  return [...roles].sort((a, b) => {
    const orderA = a.sortOrder ?? getDefaultRoleSortOrder(a.name);
    const orderB = b.sortOrder ?? getDefaultRoleSortOrder(b.name);
    if (orderA !== orderB) {
      return orderA - orderB;
    }
    const defaultA = getDefaultRoleSortOrder(a.name);
    const defaultB = getDefaultRoleSortOrder(b.name);
    if (defaultA !== defaultB) {
      return defaultA - defaultB;
    }
    return a.name.localeCompare(b.name);
  });
}

/**
 * Reorders an array of roles by moving `roleId` to `targetIndex` (0-based),
 * keeping fixed roles (e.g. Owner) anchored at their locked slots if requested.
 */
export function reorderRoleList<T extends { id: string }>(
  roles: ReadonlyArray<T>,
  roleId: string,
  targetIndex: number
): T[] {
  const fromIndex = roles.findIndex((r) => r.id === roleId);
  if (fromIndex < 0) return [...roles];
  const clampedTarget = Math.max(0, Math.min(roles.length - 1, targetIndex));
  if (fromIndex === clampedTarget) return [...roles];

  const copy = [...roles];
  const [moved] = copy.splice(fromIndex, 1);
  copy.splice(clampedTarget, 0, moved);
  return copy;
}

const SCOPE_RANK: Record<ScopeLevel, number> = {
  ORG: 6,
  REGULATION: 5,
  DEPARTMENT: 4,
  BATCH: 3,
  YEAR: 2,
  SECTION: 1,
};

export interface ScopeHierarchy {
  organizationId: string;
  regulationId?: string | null;
  departmentId?: string | null;
  batchId?: string | null;
  yearId?: string | null;
  sectionId?: string | null;
}

export interface DepartmentRoleGrant {
  departmentId: string;
  roleId?: string | null;
  roleName: string;
  permissions: readonly string[];
}

export interface MembershipAuthority {
  organizationId: string;
  scopeType: ScopeLevel;
  scopeId?: string | null;
  extraDepartmentIds?: string[];
  extraSectionIds?: string[];
  permissions: readonly string[];
  departmentGrants?: readonly DepartmentRoleGrant[];
}

/**
 * Merges base membership permissions with all department-specific role permissions
 * so navigation and multi-department checks reflect every grant held by a faculty member.
 */
export function mergeDepartmentPermissions(
  basePermissions: readonly string[],
  departmentGrants?: readonly DepartmentRoleGrant[]
): string[] {
  if (!departmentGrants || departmentGrants.length === 0) {
    return Array.from(new Set(basePermissions));
  }
  const set = new Set(basePermissions);
  for (const grant of departmentGrants) {
    for (const key of grant.permissions) {
      set.add(key);
    }
  }
  return Array.from(set);
}

/**
 * Resolves the highest-authority role among assigned departments (lowest sortOrder)
 * to serve as the primary summary role on a multi-department Membership.
 */
export function pickPrimaryDepartmentRole<
  T extends { id: string; name: string; sortOrder?: number | null },
>(deptRoles: ReadonlyArray<T>, fallback: T): T {
  const valid = deptRoles.filter((r) => !isSectionRestrictedStudentRole(r.name) && r.name !== "Owner");
  if (valid.length === 0) return fallback;
  return sortRolesByPosition(valid)[0] ?? fallback;
}

/**
 * Checks whether a membership's scope covers a target node in the organization tree.
 */
export function scopeCoversTarget(
  authority: Pick<
    MembershipAuthority,
    | "organizationId"
    | "scopeType"
    | "scopeId"
    | "extraDepartmentIds"
    | "extraSectionIds"
  >,
  target: ScopeHierarchy
): boolean {
  if (authority.organizationId !== target.organizationId) {
    return false;
  }

  if (authority.scopeType === "ORG") {
    return true;
  }

  if (authority.scopeType === "DEPARTMENT") {
    return Boolean(
      target.departmentId &&
        (target.departmentId === authority.scopeId ||
          authority.extraDepartmentIds?.includes(target.departmentId))
    );
  }

  if (authority.scopeType === "SECTION") {
    return Boolean(
      target.sectionId &&
        (target.sectionId === authority.scopeId ||
          authority.extraSectionIds?.includes(target.sectionId))
    );
  }

  if (!authority.scopeId) {
    return false;
  }

  switch (authority.scopeType) {
    case "REGULATION":
      return target.regulationId === authority.scopeId;
    case "BATCH":
      return target.batchId === authority.scopeId;
    case "YEAR":
      return target.yearId === authority.scopeId;
    default:
      return false;
  }
}

/**
 * Evaluates both permission key ownership and scope containment on the server.
 * When a member holds department-specific role grants, checks the exact role assigned
 * to `target.departmentId`.
 */
export function hasScopedPermission(
  authority: MembershipAuthority,
  permission: PermissionKey,
  target: ScopeHierarchy
): boolean {
  if (!scopeCoversTarget(authority, target)) {
    return false;
  }
  if (
    authority.scopeType !== "ORG" &&
    authority.departmentGrants &&
    authority.departmentGrants.length > 0 &&
    target.departmentId
  ) {
    const deptGrant = authority.departmentGrants.find(
      (g) => g.departmentId === target.departmentId
    );
    if (deptGrant) {
      return deptGrant.permissions.includes(permission);
    }
  }
  return authority.permissions.includes(permission);
}

export function isBroaderOrEqualScope(
  actorScope: ScopeLevel,
  targetScope: ScopeLevel
): boolean {
  return SCOPE_RANK[actorScope] >= SCOPE_RANK[targetScope];
}

/**
 * Checks whether an authenticated member may permanently delete an organization.
 */
export function canDeleteOrganizationRecord(params: {
  userId: string;
  orgOwnerId: string | null | undefined;
  authority: MembershipAuthority;
}): boolean {
  if (params.orgOwnerId && params.orgOwnerId === params.userId) {
    return true;
  }
  return (
    params.authority.scopeType === "ORG" &&
    hasScopedPermission(params.authority, "MANAGE_ROLES", {
      organizationId: params.authority.organizationId,
    })
  );
}

/**
 * Checks whether an authenticated member may delete/archive a project.
 */
export function canDeleteProjectRecord(params: {
  userId: string;
  createdById: string;
  members: ReadonlyArray<{ userId: string; role: string; status: string }>;
  authority: MembershipAuthority;
  target: ScopeHierarchy;
}): boolean {
  if (params.createdById === params.userId) {
    return true;
  }
  const isAcceptedLead = params.members.some(
    (m) =>
      m.userId === params.userId &&
      m.role === "LEAD" &&
      m.status === "ACCEPTED"
  );
  if (isAcceptedLead) {
    return true;
  }
  return hasScopedPermission(
    params.authority,
    "DELETE_OTHERS_CONTENT",
    params.target
  );
}

export const FACULTY_AND_STAFF_ROLES = new Set([
  "Owner",
  "Admin",
  "Director",
  "Dean",
  "Principal / Dean",
  "HOD",
  "Faculty",
  "Class Teacher",
  "Coordinator",
  "Class Teacher / Coordinator",
]);

/**
 * Identifies Student and CR roles whose visibility and actions must remain
 * strictly bounded to their assigned section(s).
 */
export function isSectionRestrictedStudentRole(
  roleName?: string | null
): boolean {
  if (!roleName) {
    return false;
  }
  if (FACULTY_AND_STAFF_ROLES.has(roleName)) {
    return false;
  }
  const normalized = roleName.trim().toLowerCase();
  return (
    normalized === "student" ||
    normalized === "cr" ||
    normalized.includes("student")
  );
}

export const ORG_GOVERNANCE_ROLES = new Set([
  "Owner",
  "Admin",
  "Director",
  "Dean",
  "Principal / Dean",
]);

export const DEPARTMENT_WIDE_ROLES = new Set(["HOD", "Coordinator"]);

const EXPLICIT_SUB_ORG_ROLES = new Set([
  "HOD",
  "Coordinator",
  "Class Teacher / Coordinator",
  "Class Teacher",
  "Faculty",
  "Project Mentor",
  "Student",
  "CR",
  "Guest",
]);

/**
 * Returns true when a role naturally operates across entire Department(s) rather than a single section.
 */
export function isDepartmentWideRole(roleName?: string | null): boolean {
  return Boolean(roleName && DEPARTMENT_WIDE_ROLES.has(roleName));
}

/**
 * Returns true when a role is allowed institution-wide (ORG / REGULATION) governance scope.
 * Faculty, Coordinators, HODs, Class Teachers, Students, CRs, and Guests remain bound to assigned Department(s) / Section(s).
 */
export function isOrgGovernanceRole(
  roleName?: string | null,
  permissions: readonly string[] = []
): boolean {
  if (roleName && ORG_GOVERNANCE_ROLES.has(roleName)) {
    return true;
  }
  if (roleName && EXPLICIT_SUB_ORG_ROLES.has(roleName)) {
    return false;
  }
  return permissions.includes("MANAGE_ROLES");
}

/**
 * Clamps Student and CR roles to strictly SECTION scope, ensures HOD/Coordinator roles operate
 * at DEPARTMENT scope across all assigned departments, clamps Faculty out of ORG/REGULATION scope,
 * and keeps the platform Owner email permanently bound to ORG scope.
 */
export function resolveEffectiveMemberScope(params: {
  email?: string | null;
  roleName?: string | null;
  permissions?: readonly string[];
  scopeType: ScopeLevel;
  scopeId?: string | null;
  sectionId?: string | null;
  sectionDepartmentId?: string | null;
  extraDepartmentIds?: readonly string[];
  hasDepartmentWideGrant?: boolean;
  organizationId?: string | null;
}): { scopeType: ScopeLevel; scopeId: string | null } {
  if (isPlatformOwnerEmail(params.email)) {
    return {
      scopeType: "ORG",
      scopeId:
        params.organizationId ??
        (params.scopeType === "ORG" ? (params.scopeId ?? null) : null),
    };
  }
  if (isSectionRestrictedStudentRole(params.roleName)) {
    return {
      scopeType: "SECTION",
      scopeId:
        params.sectionId ??
        (params.scopeType === "SECTION" ? (params.scopeId ?? null) : null),
    };
  }
  const primaryDeptId =
    params.scopeType === "DEPARTMENT"
      ? (params.scopeId ??
        params.extraDepartmentIds?.[0] ??
        params.sectionDepartmentId ??
        null)
      : (params.extraDepartmentIds?.[0] ?? params.sectionDepartmentId ?? null);

  if (isDepartmentWideRole(params.roleName) || params.hasDepartmentWideGrant) {
    if (params.scopeType === "DEPARTMENT") {
      return { scopeType: "DEPARTMENT", scopeId: primaryDeptId };
    }
    if (
      primaryDeptId ||
      params.scopeType === "ORG" ||
      params.scopeType === "REGULATION"
    ) {
      return { scopeType: "DEPARTMENT", scopeId: primaryDeptId };
    }
  }

  if (params.roleName && !isOrgGovernanceRole(params.roleName, params.permissions)) {
    if (params.scopeType === "ORG" || params.scopeType === "REGULATION") {
      if (primaryDeptId) {
        return { scopeType: "DEPARTMENT", scopeId: primaryDeptId };
      }
      if (params.sectionId) {
        return { scopeType: "SECTION", scopeId: params.sectionId };
      }
      return { scopeType: "DEPARTMENT", scopeId: null };
    }
    if (params.scopeType === "DEPARTMENT") {
      return { scopeType: "DEPARTMENT", scopeId: primaryDeptId };
    }
  }
  if (params.scopeType === "DEPARTMENT") {
    return { scopeType: "DEPARTMENT", scopeId: primaryDeptId };
  }
  return {
    scopeType: params.scopeType,
    scopeId: params.scopeId ?? null,
  };
}

/**
 * Checks whether a member holds a faculty, mentor, or academic leadership role
 * (excluding Student, CR, and Guest unless explicitly granted moderation permissions).
 */
export function isFacultyOrStaffRole(
  roleName: string,
  permissions: readonly string[] = []
): boolean {
  if (FACULTY_AND_STAFF_ROLES.has(roleName)) {
    return true;
  }
  return (
    permissions.includes("APPROVE_CONTENT") ||
    permissions.includes("MANAGE_STRUCTURE") ||
    permissions.includes("MANAGE_ROLES") ||
    permissions.includes("DELETE_OTHERS_CONTENT")
  );
}

/**
 * Checks whether a member can submit PPTs within the target scope.
 * Grants access to Students, CRs, Faculty, Coordinators, HODs, Admins, and Owners
 * while keeping read-only Guest accounts excluded.
 */
export function canSubmitPptRecord(
  authority: MembershipAuthority,
  target: ScopeHierarchy
): boolean {
  return (
    hasScopedPermission(authority, "UPLOAD_CONTENT", target) ||
    hasScopedPermission(authority, "ADD_PROJECT", target)
  );
}

/**
 * Checks whether a member can report a PPT or Project for faculty review/moderation.
 */
function resolveTargetStaffCheck(
  params: {
    roleName: string;
    authority: MembershipAuthority;
    target: ScopeHierarchy;
  }
): { roleName: string; permissions: readonly string[] } {
  if (
    params.authority.scopeType !== "ORG" &&
    params.target.departmentId &&
    params.authority.departmentGrants?.length
  ) {
    const grant = params.authority.departmentGrants.find(
      (g) => g.departmentId === params.target.departmentId
    );
    if (grant) {
      return { roleName: grant.roleName, permissions: grant.permissions };
    }
  }
  return {
    roleName: params.roleName,
    permissions: params.authority.permissions,
  };
}

export function canReportSubmissionRecord(params: {
  roleName: string;
  authority: MembershipAuthority;
  target: ScopeHierarchy;
  isAssignedMentor?: boolean;
}): boolean {
  if (params.isAssignedMentor && scopeCoversTarget(params.authority, params.target)) {
    return true;
  }
  const effective = resolveTargetStaffCheck(params);
  if (!isFacultyOrStaffRole(effective.roleName, effective.permissions)) {
    return false;
  }
  return scopeCoversTarget(params.authority, params.target);
}

/**
 * Checks whether a member can download a content item (PPT/Note/Document).
 * Faculty/Staff within scope and the uploader can always download even when view-only is toggled.
 */
export function canDownloadContentRecord(params: {
  userId: string;
  uploaderId: string;
  allowDownload: boolean;
  roleName: string;
  authority: MembershipAuthority;
  target: ScopeHierarchy;
}): boolean {
  if (params.uploaderId === params.userId || params.allowDownload) {
    return true;
  }
  const effective = resolveTargetStaffCheck(params);
  return (
    isFacultyOrStaffRole(effective.roleName, effective.permissions) &&
    scopeCoversTarget(params.authority, params.target)
  );
}

/**
 * Checks whether an authenticated member can edit a project and its uploaded deliverables.
 */
export function canEditProjectRecord(params: {
  userId: string;
  createdById: string;
  members: ReadonlyArray<{ userId: string; status: string }>;
}): boolean {
  if (params.createdById === params.userId) {
    return true;
  }
  return params.members.some(
    (m) => m.userId === params.userId && m.status === "ACCEPTED"
  );
}
