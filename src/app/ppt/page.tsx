import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { PptManager, type PptCardItem } from "@/components/ppt-manager";
import { WorkspaceShell } from "@/components/workspace-shell";
import {
  canDownloadContentRecord,
  canReportSubmissionRecord,
  canSubmitPptRecord,
  isFacultyOrStaffRole,
  type MembershipAuthority,
} from "@/lib/rbac";
import {
  buildHierarchicalResourceWhere,
  buildSectionResourceWhere,
  scopeProfileFromActiveMembership,
} from "@/lib/scope-filters";
import { getPrisma } from "@/lib/prisma";
import {
  getOrganizationSections,
  getScopedSectionStudents,
} from "@/server/org-queries";
import { formatSemesterLabel } from "@/server/semesters";

async function PptView() {
  return (
    <WorkspaceShell>
      {async ({ user, activeMembership, organizationSettings, permissions }) => {
        const prisma = getPrisma();
        const orgId = activeMembership.organization.id;
        const scope = scopeProfileFromActiveMembership(activeMembership);
        const roleName = activeMembership.role.name;
        const isFaculty = isFacultyOrStaffRole(roleName, permissions);

        const memberAuthority: MembershipAuthority = {
          organizationId: orgId,
          scopeType: scope.scopeType,
          scopeId: scope.scopeId,
          extraSectionIds: activeMembership.memberSections.map(
            (ms) => ms.section.id
          ),
          permissions,
        };

        const [items, sections, subjects] = await Promise.all([
          prisma.contentItem.findMany({
            where: {
              AND: [
                isFaculty
                  ? {
                      OR: [
                        buildHierarchicalResourceWhere(scope),
                        { organizationId: orgId, uploaderId: user.id },
                      ],
                    }
                  : buildHierarchicalResourceWhere(scope),
                { type: "PPT", archivedAt: null },
              ],
            },
            orderBy: { createdAt: "desc" },
            include: {
              uploader: {
                select: {
                  id: true,
                  name: true,
                  username: true,
                  memberships: {
                    where: { organizationId: orgId },
                    select: {
                      rollNumber: true,
                      employeeId: true,
                      role: { select: { name: true } },
                    },
                  },
                },
              },
              subject: { select: { name: true } },
              semester: { select: { label: true } },
              reports: {
                orderBy: { createdAt: "desc" },
                include: {
                  reporter: { select: { id: true, name: true, username: true } },
                  resolvedBy: { select: { id: true, name: true, username: true } },
                },
              },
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
          prisma.subject.findMany({
            where: {
              AND: [buildSectionResourceWhere(scope), { archivedAt: null }],
            },
            orderBy: { name: "asc" },
            select: {
              id: true,
              name: true,
              sectionId: true,
              semesterNumber: true,
            },
          }),
        ]);

        const canMod = permissions.includes("DELETE_OTHERS_CONTENT");
        const sectionStudents = isFaculty
          ? await getScopedSectionStudents(
              orgId,
              sections.map((s) => s.id)
            )
          : [];
        const canSubmit =
          sections.length > 0
            ? sections.some((sec) =>
                canSubmitPptRecord(memberAuthority, {
                  organizationId: orgId,
                  regulationId: sec.regulationId,
                  departmentId: sec.departmentId,
                  batchId: sec.batchId,
                  yearId: sec.yearId,
                  sectionId: sec.id,
                })
              )
            : isFaculty &&
              canSubmitPptRecord(memberAuthority, { organizationId: orgId });

        const mappedItems: PptCardItem[] = items.map((i) => {
          const targetHierarchy = {
            organizationId: i.organizationId,
            regulationId: i.regulationId,
            departmentId: i.departmentId,
            batchId: i.batchId,
            yearId: i.yearId,
            sectionId: i.sectionId,
          };
          const membership = i.uploader.memberships[0];

          return {
            id: i.id,
            title: i.title,
            description: i.description,
            fileName: i.fileName,
            mimeType: i.mimeType,
            fileSizeBytes: i.fileSizeBytes,
            unitTag: i.unitTag,
            tags: i.tags,
            visibility: i.visibility,
            version: i.version,
            downloadCount: i.downloadCount,
            allowDownload: i.allowDownload,
            approved: i.approved,
            subjectId: i.subjectId,
            subjectName: i.subject?.name ?? null,
            semesterNumber: i.semesterNumber,
            semesterLabel:
              i.semester?.label ?? formatSemesterLabel(i.semesterNumber),
            batchId: i.section?.year.batchId ?? i.batchId ?? null,
            yearId: i.section?.yearId ?? i.yearId ?? null,
            sectionId: i.sectionId,
            sectionLabel: i.section
              ? `${i.section.year.batch.department.regulation.name} → ${i.section.year.batch.department.code} → ${i.section.year.batch.name} → ${i.section.year.label} → ${i.section.name}`
              : null,
            uploaderId: i.uploader.id,
            uploaderName: i.uploader.name,
            uploaderUsername: i.uploader.username,
            uploaderRollNumber: membership?.rollNumber ?? null,
            uploaderRole: membership?.role.name ?? null,
            isMine: i.uploaderId === user.id,
            canEdit: i.uploaderId === user.id || canMod,
            canDownload: canDownloadContentRecord({
              userId: user.id,
              uploaderId: i.uploaderId,
              allowDownload: i.allowDownload,
              roleName,
              authority: memberAuthority,
              target: targetHierarchy,
            }),
            canReport: canReportSubmissionRecord({
              roleName,
              authority: memberAuthority,
              target: targetHierarchy,
            }),
            reports: i.reports.map((r) => ({
              id: r.id,
              reason: r.reason,
              details: r.details,
              status: r.status,
              resolutionNote: r.resolutionNote,
              resolvedAt: r.resolvedAt ? r.resolvedAt.toISOString() : null,
              createdAt: r.createdAt.toISOString(),
              reporter: r.reporter,
              resolvedBy: r.resolvedBy,
            })),
            createdAt: i.createdAt.toISOString(),
          };
        });

        return (
          <PptManager
            organizationId={orgId}
            initialItems={mappedItems}
            sections={sections.map((s) => ({
              id: s.id,
              name: s.name,
              label: s.label,
              yearId: s.yearId,
              yearNumber: s.yearNumber,
              yearLabel: s.yearLabel,
              batchId: s.batchId,
              batchName: s.batchName,
              departmentCode: s.departmentCode,
              regulationName: s.regulationName,
            }))}
            subjects={subjects}
            canSubmit={canSubmit}
            isFaculty={isFaculty}
            defaultSectionId={activeMembership.section?.id}
            sectionStudents={sectionStudents}
            allowPublicShareLinks={organizationSettings.allowPublicShareLinks}
            maxUploadMb={organizationSettings.maxUploadMb}
          />
        );
      }}
    </WorkspaceShell>
  );
}

export default function PptPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <PptView />
    </Suspense>
  );
}
