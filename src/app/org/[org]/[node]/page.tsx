import { Suspense } from "react";
import { redirect } from "next/navigation";
import { PageSkeleton } from "@/components/page-skeleton";
import { StructureBrowser } from "@/components/structure-browser";
import { WorkspaceShell } from "@/components/workspace-shell";
import { scopeProfileFromActiveMembership } from "@/lib/scope-filters";
import { getPrisma } from "@/lib/prisma";
import { getScopedStructureTree } from "@/server/org-queries";

async function OrgNodeContent({
  params,
}: {
  params: Promise<{ org: string; node: string }>;
}) {
  const { org, node } = await params;
  const prisma = getPrisma();
  const orgRecord = await prisma.organization.findFirst({
    where: { OR: [{ slug: org }, { id: org }] },
    select: { id: true },
  });

  return (
    <WorkspaceShell preferredOrgId={orgRecord?.id}>
      {async ({ activeMembership, permissions }) => {
        if (!permissions.includes("MANAGE_STRUCTURE")) {
          redirect("/dashboard");
        }
        const orgId = activeMembership.organization.id;
        const scope = scopeProfileFromActiveMembership(activeMembership);
        const serialized = await getScopedStructureTree(orgId, scope);

        return (
          <StructureBrowser
            organizationId={orgId}
            organizationSlug={activeMembership.organization.slug}
            initialRegulations={serialized}
            canManageStructure={permissions.includes("MANAGE_STRUCTURE")}
            canManageOrgRoot={scope.scopeType === "ORG"}
            canInviteMembers={
              permissions.includes("INVITE_MEMBERS") ||
              permissions.includes("MANAGE_MEMBERS") ||
              permissions.includes("MANAGE_STRUCTURE")
            }
            focusNodeId={node}
          />
        );
      }}
    </WorkspaceShell>
  );
}

export default function OrgNodePage({
  params,
}: {
  params: Promise<{ org: string; node: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <OrgNodeContent params={params} />
    </Suspense>
  );
}
