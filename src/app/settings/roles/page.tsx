import { Suspense } from "react";
import { redirect } from "next/navigation";
import { PageSkeleton } from "@/components/page-skeleton";
import { RolesManager } from "@/components/roles-manager";
import { WorkspaceShell } from "@/components/workspace-shell";
import { getPrisma } from "@/lib/prisma";
import { resolveOrgBrandingDisplayUrl } from "@/lib/org-branding";
import {
  canDeleteOrganizationRecord,
  isPlatformOwnerEmail,
  isPlatformOwnerOnlyRecord,
  PERMISSION_KEYS,
  sortRolesByPosition,
} from "@/lib/rbac";
import { memberAuthorityFromActiveMembership } from "@/lib/scope-filters";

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
            orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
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
          authority: memberAuthorityFromActiveMembership(
            activeMembership,
            permissions,
            user.email
          ),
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
            organizationName={activeMembership.organization.name}
            initialLogoUrl={activeMembership.organization.logoUrl ?? ""}
            initialBannerUrl={activeMembership.organization.bannerUrl ?? ""}
            initialLogoDisplayUrl={resolveOrgBrandingDisplayUrl(
              activeMembership.organization.id,
              activeMembership.organization.logoUrl,
              "logo"
            )}
            initialBannerDisplayUrl={resolveOrgBrandingDisplayUrl(
              activeMembership.organization.id,
              activeMembership.organization.bannerUrl,
              "banner"
            )}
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
            initialSettings={organizationSettings}
            canDeleteOrganization={canDeleteOrganization}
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
