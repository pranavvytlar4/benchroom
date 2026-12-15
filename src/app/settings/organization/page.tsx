import { Suspense } from "react";
import { redirect } from "next/navigation";
import { OrgSettingsManager } from "@/components/org-settings-manager";
import { PageSkeleton } from "@/components/page-skeleton";
import { WorkspaceShell } from "@/components/workspace-shell";
import { resolveOrgBrandingDisplayUrl } from "@/lib/org-branding";
import { getPrisma } from "@/lib/prisma";
import { canDeleteOrganizationRecord } from "@/lib/rbac";
import { memberAuthorityFromActiveMembership } from "@/lib/scope-filters";

async function OrganizationSettingsView() {
  return (
    <WorkspaceShell>
      {async ({ user, activeMembership, organizationSettings, permissions }) => {
        if (!permissions.includes("MANAGE_ROLES")) {
          redirect("/dashboard");
        }

        const prisma = getPrisma();
        const org = await prisma.organization.findUnique({
          where: { id: activeMembership.organization.id },
          select: { ownerId: true },
        });

        const canDeleteOrganization = canDeleteOrganizationRecord({
          userId: user.id,
          orgOwnerId: org?.ownerId,
          authority: memberAuthorityFromActiveMembership(
            activeMembership,
            permissions,
            user.email
          ),
        });

        return (
          <OrgSettingsManager
            key={`${activeMembership.organization.id}:${organizationSettings.allowedEmailDomains.join(",")}`}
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
            initialSettings={organizationSettings}
            canDeleteOrganization={canDeleteOrganization}
          />
        );
      }}
    </WorkspaceShell>
  );
}

export default function OrganizationSettingsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <OrganizationSettingsView />
    </Suspense>
  );
}
