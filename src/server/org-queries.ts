import {
  buildSectionNodeWhere,
  type MemberScopeProfile,
} from "@/lib/scope-filters";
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
