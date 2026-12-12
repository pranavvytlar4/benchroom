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

        const [members, roles, sections, inviteLinks, emailInvites] =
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

        const defaultTab =
          tab === "links" || tab === "emails" ? tab : "members";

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
              rollNumber: m.rollNumber,
              employeeId: m.employeeId,
              status: m.status,
              sectionLabel: m.section
                ? `${m.section.year.batch.department.regulation.name} → ${m.section.year.batch.department.code} → ${m.section.year.batch.name} → ${m.section.year.label} → ${m.section.name}`
                : null,
            }))}
            roles={roles}
            sections={sections.map((s) => ({
              id: s.id,
              label: s.label,
              departmentId: s.departmentId,
              departmentCode: s.departmentCode,
              yearId: s.yearId,
              regulationId: s.regulationId,
            }))}
            initialInviteLinks={inviteLinks.map((l) => ({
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
            initialEmailInvites={emailInvites}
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
