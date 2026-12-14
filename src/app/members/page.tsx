import { Suspense } from "react";
import { MembersManager } from "@/components/members-manager";
import { PageSkeleton } from "@/components/page-skeleton";
import { WorkspaceShell } from "@/components/workspace-shell";
import { isPlatformOwnerEmail } from "@/lib/rbac";
import {
  buildMembershipScopeWhere,
  scopeProfileFromActiveMembership,
} from "@/lib/scope-filters";
import { getPrisma } from "@/lib/prisma";
import {
  getOrganizationSections,
  getOrgEmailInvitesWithStatus,
  getScopedDepartments,
} from "@/server/org-queries";

async function MembersView({
  searchParams,
}: {
  searchParams: Promise<{ sectionId?: string; tab?: string }>;
}) {
  const { sectionId, tab } = await searchParams;

  return (
    <WorkspaceShell>
      {async ({ user, activeMembership, permissions }) => {
        const prisma = getPrisma();
        const orgId = activeMembership.organization.id;
        const scope = scopeProfileFromActiveMembership(activeMembership);
        const canInvite = permissions.includes("INVITE_MEMBERS");

        const [members, roles, sections, departments, inviteLinks, emailInvites] =
          await Promise.all([
            prisma.membership.findMany({
              where: buildMembershipScopeWhere(scope),
              orderBy: { createdAt: "asc" },
              include: {
                user: {
                  select: {
                    id: true,
                    name: true,
                    username: true,
                    email: true,
                  },
                },
                role: { select: { id: true, name: true } },
                section: {
                  include: {
                    year: {
                      include: {
                        batch: {
                          include: {
                            department: { include: { regulation: true } },
                          },
                        },
                      },
                    },
                  },
                },
              },
            }),
            prisma.role.findMany({
              where: { organizationId: orgId },
              orderBy: [{ isDefault: "desc" }, { name: "asc" }],
              select: { id: true, name: true, scopeType: true },
            }),
            getOrganizationSections(orgId, scope),
            getScopedDepartments(orgId, scope),
            canInvite
              ? prisma.inviteLink.findMany({
                  where: { organizationId: orgId },
                  orderBy: { createdAt: "desc" },
                  include: { role: { select: { name: true } } },
                })
              : Promise.resolve([]),
            canInvite
              ? getOrgEmailInvitesWithStatus(orgId)
              : Promise.resolve([]),
          ]);

        const sectionIds = new Set(sections.map((s) => s.id));
        const deptMap = new Map(departments.map((d) => [d.id, d]));

        const visibleInviteLinks =
          scope.scopeType === "ORG"
            ? inviteLinks
            : inviteLinks.filter(
                (l) =>
                  (l.scopeType === "DEPARTMENT" &&
                    Boolean(l.scopeId && deptMap.has(l.scopeId))) ||
                  (l.scopeType === "SECTION" &&
                    Boolean(l.scopeId && sectionIds.has(l.scopeId)))
              );

        const visibleEmailInvites =
          scope.scopeType === "ORG"
            ? emailInvites
            : emailInvites.filter(
                (inv) =>
                  (inv.scopeType === "DEPARTMENT" &&
                    Boolean(inv.scopeId && deptMap.has(inv.scopeId))) ||
                  (inv.scopeType === "SECTION" &&
                    Boolean(inv.scopeId && sectionIds.has(inv.scopeId)))
              );

        const defaultTab =
          tab === "students" || tab === "links" || tab === "emails"
            ? tab
            : "members";

        return (
          <MembersManager
            organizationId={orgId}
            initialMembers={members.map((m) => ({
              id: m.id,
              userId: m.userId,
              name: m.user.name,
              username: m.user.username,
              email: m.user.email,
              roleId: m.role.id,
              roleName: m.role.name,
              scopeType: m.scopeType,
              scopeId: m.scopeId,
              departmentId:
                m.scopeType === "DEPARTMENT" && m.scopeId
                  ? m.scopeId
                  : (m.section?.year.batch.department.id ?? null),
              batchId: m.section?.year.batchId ?? null,
              yearId: m.section?.yearId ?? null,
              sectionId: m.sectionId,
              departmentLabel:
                m.scopeType === "DEPARTMENT" && m.scopeId
                  ? (deptMap.get(m.scopeId)?.label ?? m.scopeId)
                  : m.section
                    ? `${m.section.year.batch.department.regulation.name} → ${m.section.year.batch.department.code} — ${m.section.year.batch.department.name}`
                    : null,
              rollNumber: m.rollNumber,
              employeeId: m.employeeId,
              status: m.status,
              sectionLabel: m.section
                ? `${m.section.year.batch.department.regulation.name} → ${m.section.year.batch.department.code} → ${m.section.year.batch.name} → ${m.section.year.label} → ${m.section.name}`
                : null,
            }))}
            roles={roles}
            departments={departments}
            viewerScopeType={scope.scopeType}
            sections={sections.map((s) => ({
              id: s.id,
              name: s.name,
              label: s.label,
              yearId: s.yearId,
              yearNumber: s.yearNumber,
              yearLabel: s.yearLabel,
              batchId: s.batchId,
              batchName: s.batchName,
              departmentId: s.departmentId,
              departmentCode: s.departmentCode,
              regulationName: s.regulationName,
            }))}
            initialInviteLinks={visibleInviteLinks.map((l) => ({
              id: l.id,
              token: l.token,
              label: l.label,
              roleName: l.role.name,
              scopeType: l.scopeType,
              expiresAt: l.expiresAt ? l.expiresAt.toISOString() : null,
              maxUses: l.maxUses,
              usedCount: l.usedCount,
              active: l.active,
            }))}
            initialEmailInvites={visibleEmailInvites}
            canInvite={canInvite}
            canManageMembers={permissions.includes("MANAGE_MEMBERS")}
            isPlatformOwner={isPlatformOwnerEmail(user.email)}
            defaultTab={defaultTab}
            defaultSectionFilter={
              sectionId && sections.some((s) => s.id === sectionId)
                ? sectionId
                : ""
            }
          />
        );
      }}
    </WorkspaceShell>
  );
}

export default function MembersPage({
  searchParams,
}: {
  searchParams: Promise<{ sectionId?: string; tab?: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <MembersView searchParams={searchParams} />
    </Suspense>
  );
}
