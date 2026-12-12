import { Suspense } from "react";
import { redirect } from "next/navigation";
import { PageSkeleton } from "@/components/page-skeleton";
import { RolesManager } from "@/components/roles-manager";
import { WorkspaceShell } from "@/components/workspace-shell";
import { getPrisma } from "@/lib/prisma";
import {
  canDeleteOrganizationRecord,
  isPlatformOwnerEmail,
  PERMISSION_KEYS,
} from "@/lib/rbac";

async function RolesView() {
  return (
    <WorkspaceShell>
      {async ({ user, activeMembership, organizationSettings, permissions }) => {
        if (!permissions.includes("MANAGE_ROLES")) {
          redirect("/dashboard");
        }

        const prisma = getPrisma();
        const [roles, org] = await Promise.all([
          prisma.role.findMany({
            where: { organizationId: activeMembership.organization.id },
            orderBy: [{ isDefault: "desc" }, { name: "asc" }],
            include: {
              permissions: { select: { permissionKey: true } },
              _count: { select: { memberships: true } },
            },
          }),
          prisma.organization.findUnique({
            where: { id: activeMembership.organization.id },
            select: { ownerId: true },
          }),
        ]);

        const canDeleteOrganization = canDeleteOrganizationRecord({
          userId: user.id,
          orgOwnerId: org?.ownerId,
          authority: {
            organizationId: activeMembership.organization.id,
            scopeType: activeMembership.scopeType,
            scopeId: activeMembership.scopeId,
            extraSectionIds: activeMembership.memberSections.map(
              (ms) => ms.section.id
            ),
            permissions,
          },
        });

        return (
          <RolesManager
            organizationId={activeMembership.organization.id}
            organizationName={activeMembership.organization.name}
            initialRoles={roles.map((r) => ({
              id: r.id,
              name: r.name,
              description: r.description,
              scopeType: r.scopeType,
              isDefault: r.isDefault,
              memberCount: r._count.memberships,
              permissions: r.permissions.map((p) => p.permissionKey),
            }))}
            availablePermissions={PERMISSION_KEYS}
            initialSettings={organizationSettings}
            canDeleteOrganization={canDeleteOrganization}
            isPlatformOwner={isPlatformOwnerEmail(user.email)}
          />
        );
      }}
    </WorkspaceShell>
  );
}

export default function RolesSettingsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <RolesView />
    </Suspense>
  );
}
