import { Suspense } from "react";
import { redirect } from "next/navigation";
import { PageSkeleton } from "@/components/page-skeleton";
import { RolesManager } from "@/components/roles-manager";
import { WorkspaceShell } from "@/components/workspace-shell";
import { getPrisma } from "@/lib/prisma";
import {
  isPlatformOwnerEmail,
  isPlatformOwnerOnlyRecord,
  PERMISSION_KEYS,
  sortRolesByPosition,
} from "@/lib/rbac";

async function RolesView() {
  return (
    <WorkspaceShell>
      {async ({ user, activeMembership, permissions }) => {
        if (!permissions.includes("MANAGE_ROLES")) {
          redirect("/dashboard");
        }

        const prisma = getPrisma();
        const roles = await prisma.role.findMany({
          where: { organizationId: activeMembership.organization.id },
          orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
          include: {
            permissions: { select: { permissionKey: true } },
            _count: { select: { memberships: true } },
          },
        });

        const viewerIsOwner = isPlatformOwnerEmail(user.email);
        const orderedRoles = sortRolesByPosition(
          viewerIsOwner
            ? roles
            : roles.filter((r) => !isPlatformOwnerOnlyRecord({ roleName: r.name }))
        );

        return (
          <RolesManager
            organizationId={activeMembership.organization.id}
            initialRoles={orderedRoles.map((r) => ({
              id: r.id,
              name: r.name,
              description: r.description,
              scopeType: r.scopeType,
              sortOrder: r.sortOrder,
              isDefault: r.isDefault,
              memberCount: r._count.memberships,
              permissions: r.permissions.map((p) => p.permissionKey),
            }))}
            availablePermissions={PERMISSION_KEYS}
            isPlatformOwner={viewerIsOwner}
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
