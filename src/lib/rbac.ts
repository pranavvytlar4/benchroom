export const OWNER_EMAIL = "vytlapranav@gmail.com";

export function isPlatformOwnerEmail(email?: string | null): boolean {
  return email?.trim().toLowerCase() === OWNER_EMAIL;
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
  permissions: PermissionKey[];
}

/**
 * Default degree-college roles and permission matrix from Requirements Doc (Pages 1-2).
 */
export const DEFAULT_ROLES: DefaultRoleDefinition[] = [
  {
    name: "Owner",
    description:
      "Exclusive owner role reserved solely for vytlapranav@gmail.com",
    scopeType: "ORG",
    permissions: [...PERMISSION_KEYS],
  },
  {
    name: "Admin",
    description: "Full control, roles, regulations, and members across the organization",
    scopeType: "ORG",
    permissions: [...PERMISSION_KEYS],
  },
  {
    name: "Principal / Dean",
    description: "View everything across the organization and approve content",
    scopeType: "ORG",
    permissions: [
      "VIEW_CONTENT",
      "APPROVE_CONTENT",
      "ADD_PROJECT",
      "CREATE_SHARE_LINKS",
    ],
  },
  {
    name: "HOD",
    description: "Manage own department, faculty, sections, and department content",
    scopeType: "DEPARTMENT",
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
    name: "Faculty",
    description: "Upload notes, PPTs, schedules, invite section members, and review projects",
    scopeType: "SECTION",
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
    name: "Class Teacher / Coordinator",
    description: "Manage section members, schedules, and section content",
    scopeType: "SECTION",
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
    name: "CR",
    description: "Class Representative: post announcements, schedules, and add notes",
    scopeType: "SECTION",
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
    permissions: ["VIEW_CONTENT", "ADD_PROJECT", "CREATE_SHARE_LINKS"],
  },
  {
    name: "Guest",
    description: "Read-only access through shared links",
    scopeType: "SECTION",
    permissions: ["VIEW_CONTENT"],
  },
];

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

export interface MembershipAuthority {
  organizationId: string;
  scopeType: ScopeLevel;
  scopeId?: string | null;
  extraSectionIds?: string[];
  permissions: readonly string[];
}

/**
 * Checks whether a membership's scope covers a target node in the organization tree.
 */
export function scopeCoversTarget(
  authority: Pick<
    MembershipAuthority,
    "organizationId" | "scopeType" | "scopeId" | "extraSectionIds"
  >,
  target: ScopeHierarchy
): boolean {
  if (authority.organizationId !== target.organizationId) {
    return false;
  }

  if (authority.scopeType === "ORG") {
    return true;
  }

  if (!authority.scopeId) {
    return false;
  }

  switch (authority.scopeType) {
    case "REGULATION":
      return target.regulationId === authority.scopeId;
    case "DEPARTMENT":
      return target.departmentId === authority.scopeId;
    case "BATCH":
      return target.batchId === authority.scopeId;
    case "YEAR":
      return target.yearId === authority.scopeId;
    case "SECTION":
      return (
        target.sectionId === authority.scopeId ||
        Boolean(
          target.sectionId &&
            authority.extraSectionIds?.includes(target.sectionId)
        )
      );
    default:
      return false;
  }
}

/**
 * Evaluates both permission key ownership and scope containment on the server.
 */
export function hasScopedPermission(
  authority: MembershipAuthority,
  permission: PermissionKey,
  target: ScopeHierarchy
): boolean {
  if (!authority.permissions.includes(permission)) {
    return false;
  }
  return scopeCoversTarget(authority, target);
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
