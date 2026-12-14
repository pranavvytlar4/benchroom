import { Suspense } from "react";
import { redirect } from "next/navigation";
import { PageSkeleton } from "@/components/page-skeleton";
import { StructureBrowser } from "@/components/structure-browser";
import { WorkspaceShell } from "@/components/workspace-shell";
import { scopeProfileFromActiveMembership } from "@/lib/scope-filters";
import { collectArchivedStructureNodes } from "@/lib/undo-history";
import { getScopedStructureTree } from "@/server/org-queries";

async function StructureView({
  preferredOrgId,
  focusNodeId,
}: {
  preferredOrgId?: string;
  focusNodeId?: string;
}) {
  return (
    <WorkspaceShell preferredOrgId={preferredOrgId}>
      {async ({ activeMembership, permissions }) => {
        if (!permissions.includes("MANAGE_STRUCTURE")) {
          redirect("/dashboard");
        }
        const orgId = activeMembership.organization.id;
        const scope = scopeProfileFromActiveMembership(activeMembership);
        const [serialized, withArchived] = await Promise.all([
          getScopedStructureTree(orgId, scope, false),
          getScopedStructureTree(orgId, scope, true),
        ]);
        const initialArchivedNodes =
          collectArchivedStructureNodes(withArchived);

        return (
          <StructureBrowser
            organizationId={orgId}
            organizationSlug={activeMembership.organization.slug}
            initialRegulations={serialized}
            initialArchivedNodes={initialArchivedNodes}
            canManageStructure={permissions.includes("MANAGE_STRUCTURE")}
            canManageOrgRoot={scope.scopeType === "ORG"}
            canInviteMembers={
              permissions.includes("INVITE_MEMBERS") ||
              permissions.includes("MANAGE_MEMBERS") ||
              permissions.includes("MANAGE_STRUCTURE")
            }
            focusNodeId={focusNodeId}
          />
        );
      }}
    </WorkspaceShell>
  );
}

export default function StructurePage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <StructureView />
    </Suspense>
  );
}
