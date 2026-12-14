import { Suspense } from "react";
import { ContentLibrary } from "@/components/content-library";
import { PageSkeleton } from "@/components/page-skeleton";
import { WorkspaceShell } from "@/components/workspace-shell";
import { isFacultyOrStaffRole } from "@/lib/rbac";
import {
  buildHierarchicalResourceWhere,
  buildSectionResourceWhere,
  scopeProfileFromActiveMembership,
} from "@/lib/scope-filters";
import { getPrisma } from "@/lib/prisma";
import {
  getOrganizationSections,
  getScopedDepartments,
} from "@/server/org-queries";
import { formatSemesterLabel } from "@/server/semesters";

async function ContentView() {
  return (
    <WorkspaceShell>
      {async ({ activeMembership, organizationSettings, permissions }) => {
        const prisma = getPrisma();
        const orgId = activeMembership.organization.id;
        const scope = scopeProfileFromActiveMembership(activeMembership);
        const isFaculty = isFacultyOrStaffRole(
          activeMembership.role.name,
          permissions
        );

        const [items, sections, departments, subjects] = await Promise.all([
          prisma.contentItem.findMany({
            where: {
              AND: [buildHierarchicalResourceWhere(scope), { archivedAt: null }],
            },
            orderBy: { createdAt: "desc" },
            include: {
              uploader: { select: { name: true } },
              subject: { select: { name: true } },
              semester: { select: { label: true } },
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
          getOrganizationSections(orgId, scope),
          getScopedDepartments(orgId, scope),
          prisma.subject.findMany({
            where: {
              AND: [buildSectionResourceWhere(scope), { archivedAt: null }],
            },
            orderBy: { name: "asc" },
            select: { id: true, name: true, sectionId: true, semesterNumber: true },
          }),
        ]);

        return (
          <ContentLibrary
            organizationId={orgId}
            initialItems={items.map((i) => ({
              id: i.id,
              type: i.type,
              title: i.title,
              description: i.description,
              fileName: i.fileName,
              fileSizeBytes: i.fileSizeBytes,
              unitTag: i.unitTag,
              category: i.category,
              tags: i.tags,
              version: i.version,
              downloadCount: i.downloadCount,
              allowDownload: i.allowDownload,
              subjectId: i.subjectId,
              subjectName: i.subject?.name ?? null,
              semesterNumber: i.semesterNumber,
              semesterLabel:
                i.semester?.label ?? formatSemesterLabel(i.semesterNumber),
              sectionId: i.sectionId,
              sectionLabel: i.section
                ? `${i.section.year.batch.department.regulation.name} → ${i.section.year.batch.department.code} → ${i.section.year.batch.name} → ${i.section.year.label} → ${i.section.name}`
                : null,
              uploaderName: i.uploader.name,
              createdAt: i.createdAt.toISOString(),
              updatedAt: i.updatedAt.toISOString(),
            }))}
            sections={sections.map((s) => ({
              id: s.id,
              label: s.label,
              yearNumber: s.yearNumber,
            }))}
            departments={departments.map((d) => ({
              id: d.id,
              code: d.code,
              regulationName: d.regulationName,
              label: d.label,
            }))}
            subjects={subjects}
            canUpload={
              permissions.includes("UPLOAD_CONTENT") &&
              (isFaculty
                ? sections.length > 0 ||
                  departments.length > 0 ||
                  scope.scopeType === "ORG"
                : sections.length > 0)
            }
            isFaculty={isFaculty}
            canPublishOrgWide={scope.scopeType === "ORG"}
            allowPublicShareLinks={organizationSettings.allowPublicShareLinks}
            maxUploadMb={organizationSettings.maxUploadMb}
          />
        );
      }}
    </WorkspaceShell>
  );
}

export default function ContentPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ContentView />
    </Suspense>
  );
}
