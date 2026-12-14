import { Suspense } from "react";
import { redirect } from "next/navigation";
import { PageSkeleton } from "@/components/page-skeleton";
import { StudentsDirectory } from "@/components/students-directory";
import { WorkspaceShell } from "@/components/workspace-shell";
import { isFacultyOrStaffRole } from "@/lib/rbac";
import { scopeProfileFromActiveMembership } from "@/lib/scope-filters";
import {
  getOrganizationSections,
  getScopedSectionStudents,
} from "@/server/org-queries";

async function StudentsView() {
  return (
    <WorkspaceShell>
      {async ({ activeMembership, permissions }) => {
        const isFaculty = isFacultyOrStaffRole(
          activeMembership.role.name,
          permissions
        );
        if (!isFaculty) {
          redirect("/dashboard");
        }

        const orgId = activeMembership.organization.id;
        const scope = scopeProfileFromActiveMembership(activeMembership);
        const sections = await getOrganizationSections(orgId, scope);
        const students = await getScopedSectionStudents(
          orgId,
          sections.map((section) => section.id)
        );

        const canManageMembers =
          permissions.includes("MANAGE_MEMBERS") ||
          permissions.includes("INVITE_MEMBERS");
        const canManageStructure = permissions.includes("MANAGE_STRUCTURE");

        return (
          <StudentsDirectory
            sections={sections}
            students={students}
            defaultSectionId={activeMembership.section?.id ?? null}
            canManageMembers={canManageMembers}
            canManageStructure={canManageStructure}
          />
        );
      }}
    </WorkspaceShell>
  );
}

export default function StudentsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <StudentsView />
    </Suspense>
  );
}
