import {
  buildSectionNodeWhere,
  pruneStructureTreeForScope,
  type MemberScopeProfile,
} from "@/lib/scope-filters";
import { getDefaultSemesterPair } from "@/lib/semesters";
import { getPrisma } from "@/lib/prisma";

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
    effectiveStatus:
      inv.status === "PENDING" && inv.expiresAt.getTime() < now
        ? "EXPIRED"
        : inv.status,
    expiresAt: inv.expiresAt.toISOString(),
    errorMessage: inv.errorMessage,
  }));
}
