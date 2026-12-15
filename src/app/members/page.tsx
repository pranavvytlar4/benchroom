import { Suspense } from "react";
import { MembersManager } from "@/components/members-manager";
import { PageSkeleton } from "@/components/page-skeleton";
import { WorkspaceShell } from "@/components/workspace-shell";
import {
  isPlatformOwnerEmail,
  isPlatformOwnerOnlyRecord,
  sortRolesByPosition,
} from "@/lib/rbac";
import {
  buildMembershipScopeWhere,
  filterScopedInvites,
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
                memberDepartments: {
                  include: {
                    department: {
                      include: { regulation: true },
                    },
                    role: {
                      select: { id: true, name: true, sortOrder: true },
                    },
                  },
                },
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
              orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
              select: { id: true, name: true, scopeType: true, sortOrder: true },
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

        const deptMap = new Map(departments.map((d) => [d.id, d]));

        const visibleInviteLinks = filterScopedInvites(
          inviteLinks,
          scope,
          departments,
          sections
        );

        const visibleEmailInvites = filterScopedInvites(
          emailInvites,
          scope,
          departments,
          sections
        );

        const defaultTab =
          tab === "faculty" ||
          tab === "students" ||
          tab === "links" ||
          tab === "emails"
            ? tab
            : "members";

        const viewerIsOwner = isPlatformOwnerEmail(user.email);
        const visibleMembers = viewerIsOwner
          ? members
          : members.filter(
              (m) =>
                !isPlatformOwnerOnlyRecord({
                  roleName: m.role.name,
                  email: m.user.email,
                })
            );
        const visibleRoles = sortRolesByPosition(
          viewerIsOwner
            ? roles
            : roles.filter((r) => !isPlatformOwnerOnlyRecord({ roleName: r.name }))
        );

        return (
          <MembersManager
            organizationId={orgId}
            initialMembers={visibleMembers.map((m) => {
              const assignedDeptIds = Array.from(
                new Set(
                  [
                    ...(m.scopeType === "DEPARTMENT" && m.scopeId
                      ? [m.scopeId]
                      : []),
                    ...m.memberDepartments.map((md) => md.department.id),
                  ].filter(Boolean)
                )
              );
              const assignedDeptLabels = assignedDeptIds.map((deptId) => {
                const matched = deptMap.get(deptId);
                if (matched) return matched.label;
                const fromRel = m.memberDepartments.find(
                  (md) => md.department.id === deptId
                )?.department;
                return fromRel
                  ? `${fromRel.regulation.name} → ${fromRel.code} — ${fromRel.name}`
                  : deptId;
              });

              return {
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
                  assignedDeptIds[0] ??
                  (m.section?.year.batch.department.id ?? null),
                departmentIds: assignedDeptIds,
                departmentRoles: assignedDeptIds.map((deptId) => {
                  const md = m.memberDepartments.find(
                    (entry) => entry.department.id === deptId
                  );
                  const matched = deptMap.get(deptId);
                  return {
                    departmentId: deptId,
                    departmentCode:
                      matched?.code ?? md?.department.code ?? undefined,
                    regulationName:
                      matched?.regulationName ??
                      md?.department.regulation.name ??
                      undefined,
                    roleId: md?.role?.id ?? m.role.id,
                    roleName: md?.role?.name ?? m.role.name,
                  };
                }),
                batchId: m.section?.year.batchId ?? null,
                yearId: m.section?.yearId ?? null,
                sectionId: m.sectionId,
                departmentLabel:
                  assignedDeptLabels.length > 0
                    ? assignedDeptLabels.join(", ")
                    : m.section
                      ? `${m.section.year.batch.department.regulation.name} → ${m.section.year.batch.department.code} — ${m.section.year.batch.department.name}`
                      : null,
                rollNumber: m.rollNumber,
                employeeId: m.employeeId,
                status: m.status,
                sectionLabel: m.section
                  ? `${m.section.year.batch.department.regulation.name} → ${m.section.year.batch.department.code} → ${m.section.year.batch.name} → ${m.section.year.label} → ${m.section.name}`
                  : null,
              };
            })}
            roles={visibleRoles}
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
            isPlatformOwner={viewerIsOwner}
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
