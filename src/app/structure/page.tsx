import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { StructureBrowser } from "@/components/structure-browser";
import { WorkspaceShell } from "@/components/workspace-shell";
import {
  pruneStructureTreeForScope,
  scopeProfileFromActiveMembership,
} from "@/lib/scope-filters";
import { getPrisma } from "@/lib/prisma";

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
        const prisma = getPrisma();
        const orgId = activeMembership.organization.id;

        const regulations = await prisma.regulation.findMany({
          where: { organizationId: orgId, archivedAt: null },
          orderBy: { name: "asc" },
          include: {
            departments: {
              where: { archivedAt: null },
              orderBy: { code: "asc" },
              include: {
                batches: {
                  where: { archivedAt: null },
                  orderBy: [{ startYear: "desc" }, { name: "asc" }],
                  include: {
                    years: {
                      where: { archivedAt: null },
                      orderBy: { yearNumber: "asc" },
                      include: {
                        sections: {
                          where: { archivedAt: null },
                          orderBy: { name: "asc" },
                          include: {
                            _count: {
                              select: {
                                memberships: true,
                                subjects: true,
                                contentItems: true,
                                projects: true,
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        });

        const scope = scopeProfileFromActiveMembership(activeMembership);
        const scopedRegulations = pruneStructureTreeForScope(regulations, scope);

        const serialized = scopedRegulations.map((r) => ({
          id: r.id,
          name: r.name,
          archivedAt: r.archivedAt ? r.archivedAt.toISOString() : null,
          departments: r.departments.map((d) => ({
            id: d.id,
            name: d.name,
            code: d.code,
            archivedAt: d.archivedAt ? d.archivedAt.toISOString() : null,
            batches: d.batches.map((b) => ({
              id: b.id,
              name: b.name,
              startYear: b.startYear,
              endYear: b.endYear,
              archivedAt: b.archivedAt ? b.archivedAt.toISOString() : null,
              years: b.years.map((y) => ({
                id: y.id,
                yearNumber: y.yearNumber,
                label: y.label,
                archivedAt: y.archivedAt ? y.archivedAt.toISOString() : null,
                sections: y.sections.map((s) => ({
                  id: s.id,
                  name: s.name,
                  archivedAt: s.archivedAt ? s.archivedAt.toISOString() : null,
                  _count: s._count,
                })),
              })),
            })),
          })),
        }));

        return (
          <StructureBrowser
            organizationId={orgId}
            organizationSlug={activeMembership.organization.slug}
            initialRegulations={serialized}
            canManageStructure={permissions.includes("MANAGE_STRUCTURE")}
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
