import type { Prisma } from "@/generated/prisma/client";
import {
  isDepartmentWideRole,
  isFacultyOrStaffRole,
  isPlatformOwnerEmail,
  isSectionRestrictedStudentRole,
  mergeDepartmentPermissions,
  OWNER_EMAIL,
  resolveEffectiveMemberScope,
  scopeCoversTarget,
  type DepartmentRoleGrant,
  type ScopeHierarchy,
} from "@/lib/rbac";
import {
  buildMembershipScopeWhere,
  buildSectionNodeWhere,
  getAllowedDepartmentIds,
  pruneStructureTreeForScope,
  type MemberScopeProfile,
} from "@/lib/scope-filters";
import { getDefaultSemesterPair } from "@/lib/semesters";
import type { SectionStudentRosterEntry } from "@/lib/submission-roster";
import { getPrisma } from "@/lib/prisma";
import { AppError } from "@/server/errors";

export async function getOrganizationSections(
  organizationId: string,
  scopeProfile?: MemberScopeProfile
) {
  const prisma = getPrisma();
  const sections = await prisma.section.findMany({
    where: {
      AND: [
        {
          archivedAt: null,
          year: {
            archivedAt: null,
            batch: {
              archivedAt: null,
              department: {
                archivedAt: null,
                regulation: { archivedAt: null, organizationId },
              },
            },
          },
        },
        ...(scopeProfile ? [buildSectionNodeWhere(scopeProfile)] : []),
      ],
    },
    orderBy: [
      { year: { batch: { department: { regulation: { name: "asc" } } } } },
      { year: { batch: { department: { code: "asc" } } } },
      { year: { batch: { name: "asc" } } },
      { year: { yearNumber: "asc" } },
      { name: "asc" },
    ],
    include: {
      year: {
        include: {
          batch: {
            include: {
              department: {
                include: { regulation: true },
              },
            },
          },
        },
      },
    },
  });

  return sections.map((sec) => ({
    id: sec.id,
    name: sec.name,
    yearId: sec.year.id,
    yearNumber: sec.year.yearNumber,
    yearLabel: sec.year.label,
    batchId: sec.year.batch.id,
    batchName: sec.year.batch.name,
    departmentId: sec.year.batch.department.id,
    departmentCode: sec.year.batch.department.code,
    departmentName: sec.year.batch.department.name,
    regulationId: sec.year.batch.department.regulation.id,
    regulationName: sec.year.batch.department.regulation.name,
    label: `${sec.year.batch.department.regulation.name} → ${sec.year.batch.department.code} → ${sec.year.batch.name} → ${sec.year.label} → ${sec.name}`,
  }));
}

export async function getScopedStructureTree(
  organizationId: string,
  scope: MemberScopeProfile,
  includeArchived = false
) {
  const prisma = getPrisma();
  const archiveFilter = includeArchived ? {} : { archivedAt: null };

  const regulations = await prisma.regulation.findMany({
    where: { organizationId, ...archiveFilter },
    orderBy: { name: "asc" },
    include: {
      departments: {
        where: archiveFilter,
        orderBy: { code: "asc" },
        include: {
          batches: {
            where: archiveFilter,
            orderBy: [{ startYear: "desc" }, { name: "asc" }],
            include: {
              years: {
                where: archiveFilter,
                orderBy: { yearNumber: "asc" },
                include: {
                  semesters: {
                    where: archiveFilter,
                    orderBy: { semesterNumber: "asc" },
                    include: {
                      _count: {
                        select: {
                          subjects: true,
                          contentItems: true,
                          schedules: true,
                        },
                      },
                    },
                  },
                  sections: {
                    where: archiveFilter,
                    orderBy: { name: "asc" },
                    include: {
                      subjects: {
                        where: { archivedAt: null },
                        select: { semesterNumber: true },
                      },
                      _count: {
                        select: {
                          memberships: true,
                          subjects: true,
                          contentItems: true,
                          projects: true,
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  });

  const pruned = pruneStructureTreeForScope(regulations, scope);
  return pruned.map((r) => ({
    id: r.id,
    name: r.name,
    archivedAt: r.archivedAt ? r.archivedAt.toISOString() : null,
    departments: r.departments.map((d) => ({
      id: d.id,
      name: d.name,
      code: d.code,
      archivedAt: d.archivedAt ? d.archivedAt.toISOString() : null,
      batches: d.batches.map((b) => ({
        id: b.id,
        name: b.name,
        startYear: b.startYear,
        endYear: b.endYear,
        archivedAt: b.archivedAt ? b.archivedAt.toISOString() : null,
        years: b.years.map((y) => {
          const [firstSem, secondSem] = getDefaultSemesterPair(y.yearNumber);
          return {
            id: y.id,
            yearNumber: y.yearNumber,
            label: y.label,
            archivedAt: y.archivedAt ? y.archivedAt.toISOString() : null,
            semesters: y.semesters.map((sem) => ({
              id: sem.id,
              semesterNumber: sem.semesterNumber,
              label: sem.label,
              archivedAt: sem.archivedAt ? sem.archivedAt.toISOString() : null,
              _count: sem._count,
            })),
            sections: y.sections.map((s) => ({
              id: s.id,
              name: s.name,
              archivedAt: s.archivedAt ? s.archivedAt.toISOString() : null,
              semesterLinks: [
                {
                  number: firstSem,
                  subjects: s.subjects.filter(
                    (sub) => sub.semesterNumber === firstSem
                  ).length,
                },
                {
                  number: secondSem,
                  subjects: s.subjects.filter(
                    (sub) => sub.semesterNumber === secondSem
                  ).length,
                },
              ],
              _count: s._count,
            })),
          };
        }),
      })),
    })),
  }));
}

export async function getOrgEmailInvitesWithStatus(organizationId: string) {
  const prisma = getPrisma();
  const rows = await prisma.emailInvite.findMany({
    where: { organizationId },
    orderBy: { createdAt: "desc" },
    include: { role: { select: { name: true } } },
  });
  const now = Date.now();
  return rows.map((inv) => ({
    id: inv.id,
    email: inv.email,
    roleName: inv.role.name,
    scopeType: inv.scopeType,
    scopeId: inv.scopeId,
    effectiveStatus:
      inv.status === "PENDING" && inv.expiresAt.getTime() < now
        ? "EXPIRED"
        : inv.status,
    expiresAt: inv.expiresAt.toISOString(),
    errorMessage: inv.errorMessage,
  }));
}

/**
 * Loads active students (Student / CR) plus pending section-invited student emails
 * across the caller's authorized section IDs for faculty submission tracking.
 */
export async function getScopedSectionStudents(
  organizationId: string,
  sectionIds: ReadonlyArray<string>
): Promise<SectionStudentRosterEntry[]> {
  const uniqueSectionIds = Array.from(new Set(sectionIds.filter(Boolean)));
  if (uniqueSectionIds.length === 0) {
    return [];
  }

  const sectionIdSet = new Set(uniqueSectionIds);
  const prisma = getPrisma();
  const [memberships, pendingInvites] = await Promise.all([
    prisma.membership.findMany({
      where: {
        organizationId,
        status: "ACTIVE",
        OR: [
          { sectionId: { in: uniqueSectionIds } },
          { memberSections: { some: { sectionId: { in: uniqueSectionIds } } } },
        ],
      },
      orderBy: [{ rollNumber: "asc" }, { createdAt: "asc" }],
      select: {
        id: true,
        rollNumber: true,
        sectionId: true,
        role: { select: { name: true } },
        memberSections: { select: { sectionId: true } },
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            username: true,
          },
        },
      },
    }),
    prisma.emailInvite.findMany({
      where: {
        organizationId,
        scopeType: "SECTION",
        scopeId: { in: uniqueSectionIds },
        status: { in: ["PENDING", "FAILED"] },
      },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        email: true,
        scopeId: true,
        role: { select: { name: true } },
      },
    }),
  ]);

  const activeEmailSectionKeys = new Set<string>();
  const roster: SectionStudentRosterEntry[] = [];

  for (const m of memberships) {
    if (!isSectionRestrictedStudentRole(m.role.name)) {
      continue;
    }
    const matchedSectionIds = Array.from(
      new Set(
        [
          m.sectionId,
          ...m.memberSections.map((ms) => ms.sectionId),
        ].filter((id): id is string => Boolean(id && sectionIdSet.has(id)))
      )
    );
    if (matchedSectionIds.length === 0) {
      continue;
    }
    const normalizedEmail = m.user.email.trim().toLowerCase();
    for (const secId of matchedSectionIds) {
      activeEmailSectionKeys.add(`${normalizedEmail}:${secId}`);
    }
    roster.push({
      id: m.id,
      userId: m.user.id,
      name: m.user.name,
      email: m.user.email,
      username: m.user.username,
      rollNumber: m.rollNumber,
      roleName: m.role.name,
      isPendingInvite: false,
      sectionIds: matchedSectionIds,
    });
  }

  const pendingByEmail = new Map<
    string,
    {
      id: string;
      email: string;
      roleName: string;
      sectionIds: Set<string>;
    }
  >();

  for (const inv of pendingInvites) {
    if (!inv.scopeId || !sectionIdSet.has(inv.scopeId)) continue;
    if (!isSectionRestrictedStudentRole(inv.role.name)) continue;
    const normalizedEmail = inv.email.trim().toLowerCase();
    if (activeEmailSectionKeys.has(`${normalizedEmail}:${inv.scopeId}`)) {
      continue;
    }
    const existing = pendingByEmail.get(normalizedEmail);
    if (existing) {
      existing.sectionIds.add(inv.scopeId);
    } else {
      pendingByEmail.set(normalizedEmail, {
        id: `invite:${inv.id}`,
        email: inv.email,
        roleName: inv.role.name,
        sectionIds: new Set([inv.scopeId]),
      });
    }
  }

  for (const pending of pendingByEmail.values()) {
    const emailLocal = pending.email.split("@")[0] || pending.email;
    roster.push({
      id: pending.id,
      userId: null,
      name: emailLocal,
      email: pending.email,
      username: null,
      rollNumber: null,
      roleName: pending.roleName,
      isPendingInvite: true,
      sectionIds: Array.from(pending.sectionIds),
    });
  }

  return roster;
}

/**
 * Lists authorized Departments visible inside the caller's scope.
 */
export async function getScopedDepartments(
  organizationId: string,
  scope: MemberScopeProfile
) {
  const prisma = getPrisma();
  const departments = await prisma.department.findMany({
    where: {
      archivedAt: null,
      regulation: {
        archivedAt: null,
        organizationId,
        ...(scope.scopeType === "REGULATION" && scope.scopeId
          ? { id: scope.scopeId }
          : {}),
      },
      ...(scope.scopeType === "DEPARTMENT"
        ? { id: { in: getAllowedDepartmentIds(scope) } }
        : {}),
      ...(scope.scopeType === "BATCH" && scope.scopeId
        ? { batches: { some: { id: scope.scopeId, archivedAt: null } } }
        : {}),
      ...(scope.scopeType === "YEAR" && scope.scopeId
        ? { batches: { some: { years: { some: { id: scope.scopeId, archivedAt: null } } } } }
        : {}),
      ...(scope.scopeType === "SECTION"
        ? {
            batches: {
              some: {
                years: {
                  some: {
                    sections: {
                      some: buildSectionNodeWhere(scope),
                    },
                  },
                },
              },
            },
          }
        : {}),
    },
    orderBy: [{ regulation: { name: "asc" } }, { code: "asc" }],
    select: {
      id: true,
      code: true,
      name: true,
      regulation: { select: { id: true, name: true } },
    },
  });

  return departments.map((d) => ({
    id: d.id,
    code: d.code,
    name: d.name,
    regulationId: d.regulation.id,
    regulationName: d.regulation.name,
    label: `${d.regulation.name} → ${d.code} — ${d.name}`,
  }));
}

/**
 * Returns active Faculty / Coordinator / HOD / Admin mentors scoped to the viewer's department or org.
 */
export async function getScopedFacultyOptions(
  organizationId: string,
  scope: MemberScopeProfile,
  departmentIds: ReadonlyArray<string> = [],
  viewerEmail?: string | null
) {
  const prisma = getPrisma();
  const viewerIsOwner = isPlatformOwnerEmail(viewerEmail);
  let scopeWhere: Prisma.MembershipWhereInput = buildMembershipScopeWhere(scope);

  if (scope.scopeType === "SECTION") {
    const uniqueDepts = Array.from(new Set(departmentIds.filter(Boolean)));
    if (uniqueDepts.length === 0) {
      return [];
    }
    scopeWhere = {
      organizationId,
      OR: [
        { scopeType: "DEPARTMENT", scopeId: { in: uniqueDepts } },
        { memberDepartments: { some: { departmentId: { in: uniqueDepts } } } },
        { section: { year: { batch: { departmentId: { in: uniqueDepts } } } } },
        {
          memberSections: {
            some: {
              section: { year: { batch: { departmentId: { in: uniqueDepts } } } },
            },
          },
        },
      ],
    };
  }

  const rows = await prisma.membership.findMany({
    where: {
      AND: [
        scopeWhere,
        {
          organizationId,
          status: "ACTIVE",
          ...(!viewerIsOwner
            ? {
                user: { email: { not: OWNER_EMAIL, mode: "insensitive" } },
              }
            : {}),
          role: {
            name: {
              in: [
                ...(viewerIsOwner ? ["Owner"] : []),
                "Admin",
                "HOD",
                "Faculty",
                "Class Teacher",
                "Coordinator",
                "Class Teacher / Coordinator",
              ],
            },
          },
        },
      ],
    },
    orderBy: { user: { name: "asc" } },
    select: {
      scopeType: true,
      scopeId: true,
      sectionId: true,
      section: {
        select: {
          year: { select: { batch: { select: { departmentId: true } } } },
        },
      },
      memberDepartments: {
        select: { departmentId: true },
      },
      memberSections: {
        select: {
          sectionId: true,
          section: {
            select: {
              year: { select: { batch: { select: { departmentId: true } } } },
            },
          },
        },
      },
      user: { select: { id: true, name: true, username: true } },
    },
  });

  return rows.map((r) => {
    const deptIds = new Set<string>();
    const sectionIds = new Set<string>();
    if (r.scopeType === "SECTION" && r.scopeId) {
      sectionIds.add(r.scopeId);
    }
    if (r.sectionId) {
      sectionIds.add(r.sectionId);
    }
    if (r.scopeType === "DEPARTMENT" && r.scopeId) {
      deptIds.add(r.scopeId);
    }
    for (const md of r.memberDepartments) {
      deptIds.add(md.departmentId);
    }
    if (r.section?.year.batch.departmentId) {
      deptIds.add(r.section.year.batch.departmentId);
    }
    for (const ms of r.memberSections) {
      if (ms.sectionId) {
        sectionIds.add(ms.sectionId);
      }
      if (ms.section?.year.batch.departmentId) {
        deptIds.add(ms.section.year.batch.departmentId);
      }
    }
    return {
      id: r.user.id,
      name: r.user.name,
      username: r.user.username,
      scopeType: r.scopeType,
      scopeId: r.scopeId,
      departmentIds: Array.from(deptIds),
      sectionIds: Array.from(sectionIds),
    };
  });
}

/**
 * Validates that every assigned subject faculty member is an active staff member
 * in the organization whose scope covers the target section hierarchy(ies).
 */
export async function validateAssignedSubjectFaculty(
  organizationId: string,
  facultyUserIds: ReadonlyArray<string>,
  targetHierarchies: ReadonlyArray<ScopeHierarchy>
): Promise<string[]> {
  const uniqueIds = Array.from(new Set(facultyUserIds.filter(Boolean)));
  if (uniqueIds.length === 0) {
    return [];
  }

  const prisma = getPrisma();
  const memberships = await prisma.membership.findMany({
    where: {
      organizationId,
      status: "ACTIVE",
      userId: { in: uniqueIds },
    },
    select: {
      userId: true,
      scopeType: true,
      scopeId: true,
      sectionId: true,
      user: { select: { name: true, email: true } },
      role: {
        select: {
          id: true,
          name: true,
          permissions: { select: { permissionKey: true } },
        },
      },
      section: {
        select: {
          year: {
            select: {
              batch: { select: { departmentId: true } },
            },
          },
        },
      },
      memberSections: { select: { sectionId: true } },
      memberDepartments: {
        select: {
          departmentId: true,
          role: {
            select: {
              id: true,
              name: true,
              permissions: { select: { permissionKey: true } },
            },
          },
        },
      },
    },
  });

  const byUserId = new Map(memberships.map((m) => [m.userId, m]));
  for (const userId of uniqueIds) {
    const m = byUserId.get(userId);
    if (!m) {
      throw new AppError(
        400,
        "One or more selected faculty members do not belong to this organization."
      );
    }
    const basePerms = m.role.permissions.map((p) => p.permissionKey);
    const departmentGrants: DepartmentRoleGrant[] = m.memberDepartments.map(
      (md) => {
        const deptRole = md.role ?? m.role;
        return {
          departmentId: md.departmentId,
          roleId: deptRole.id,
          roleName: deptRole.name,
          permissions: deptRole.permissions.map((p) => p.permissionKey),
        };
      }
    );
    const permKeys = mergeDepartmentPermissions(basePerms, departmentGrants);
    const hasStaffDeptRole = departmentGrants.some((g) =>
      isFacultyOrStaffRole(g.roleName, g.permissions)
    );
    if (!isFacultyOrStaffRole(m.role.name, basePerms) && !hasStaffDeptRole) {
      throw new AppError(
        400,
        `${m.user.name} does not hold a faculty or staff role.`
      );
    }
    const extraDeptIds = m.memberDepartments.map((md) => md.departmentId);
    const hasDepartmentWideGrant = departmentGrants.some((g) =>
      isDepartmentWideRole(g.roleName)
    );
    const effective = resolveEffectiveMemberScope({
      email: m.user.email,
      roleName: m.role.name,
      permissions: permKeys,
      scopeType: m.scopeType,
      scopeId: m.scopeId,
      sectionId: m.sectionId,
      sectionDepartmentId: m.section?.year.batch.departmentId ?? null,
      extraDepartmentIds: extraDeptIds,
      hasDepartmentWideGrant,
      organizationId,
    });
    const authority = {
      organizationId,
      scopeType: effective.scopeType,
      scopeId: effective.scopeId,
      extraDepartmentIds: effective.scopeType === "DEPARTMENT" ? extraDeptIds : [],
      extraSectionIds: m.memberSections.map((ms) => ms.sectionId),
      permissions: permKeys,
      departmentGrants:
        effective.scopeType === "DEPARTMENT" ? departmentGrants : [],
    };
    for (const target of targetHierarchies) {
      if (!scopeCoversTarget(authority, target)) {
        throw new AppError(
          403,
          `${m.user.name} is scoped outside the selected department or section.`
        );
      }
    }
  }

  return uniqueIds;
}
