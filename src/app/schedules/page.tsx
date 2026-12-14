import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { SchedulesManager } from "@/components/schedules-manager";
import { WorkspaceShell } from "@/components/workspace-shell";
import { isFacultyOrStaffRole, type MembershipAuthority } from "@/lib/rbac";
import {
  canManageScheduleRecord,
  parseScheduleData,
} from "@/lib/schedule-document";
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
import { resolveDownloadUrl } from "@/server/storage";

async function SchedulesView() {
  return (
    <WorkspaceShell>
      {async ({ user, activeMembership, organizationSettings, permissions }) => {
        const prisma = getPrisma();
        const orgId = activeMembership.organization.id;
        const scope = scopeProfileFromActiveMembership(activeMembership);
        const isFaculty = isFacultyOrStaffRole(
          activeMembership.role.name,
          permissions
        );
        const canManageSchedules =
          isFaculty && permissions.includes("MANAGE_SCHEDULES");

        const memberAuthority: MembershipAuthority = {
          organizationId: orgId,
          scopeType: scope.scopeType,
          scopeId: scope.scopeId,
          extraSectionIds: activeMembership.memberSections.map(
            (ms) => ms.section.id
          ),
          permissions,
        };

        const [schedules, sections, departments, subjects] = await Promise.all([
          prisma.schedule.findMany({
            where: {
              AND: [buildHierarchicalResourceWhere(scope), { archivedAt: null }],
            },
            orderBy: { createdAt: "desc" },
            include: {
              createdBy: { select: { name: true } },
              subject: { select: { id: true, name: true } },
              semester: { select: { label: true } },
              department: {
                select: {
                  id: true,
                  code: true,
                  name: true,
                  regulation: { select: { name: true } },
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
          getScopedDepartments(orgId, scope),
          prisma.subject.findMany({
            where: {
              AND: [buildSectionResourceWhere(scope), { archivedAt: null }],
            },
            select: { id: true, name: true, sectionId: true, semesterNumber: true },
          }),
        ]);

        return (
          <SchedulesManager
            organizationId={orgId}
            initialSchedules={schedules.map((s) => {
              const parsed = parseScheduleData(s.data);
              const resolvedDeptId =
                s.departmentId ?? s.section?.year.batch.department.id ?? null;
              const resolvedBatchId =
                s.batchId ?? s.section?.year.batch.id ?? null;
              const resolvedYearId = s.yearId ?? s.section?.year.id ?? null;

              const targetHierarchy = {
                organizationId: s.organizationId,
                regulationId:
                  s.regulationId ??
                  s.section?.year.batch.department.regulation.id ??
                  null,
                departmentId: resolvedDeptId,
                batchId: resolvedBatchId,
                yearId: resolvedYearId,
                sectionId: s.sectionId,
              };

              const canEditOrDelete = canManageScheduleRecord({
                roleName: activeMembership.role.name,
                authority: memberAuthority,
                target: targetHierarchy,
                userId: user.id,
                createdById: s.createdById,
              });

              const sectionLabel = s.section
                ? `${s.section.year.batch.department.regulation.name} → ${s.section.year.batch.department.code} → ${s.section.year.batch.name} → ${s.section.year.label} → ${s.section.name}`
                : s.department
                  ? `Department: ${s.department.regulation.name} → ${s.department.code} — ${s.department.name}`
                  : null;

              return {
                id: s.id,
                type: s.type,
                title: s.title,
                description: s.description,
                nodeLevel: s.nodeLevel,
                departmentId: resolvedDeptId,
                batchId: resolvedBatchId,
                yearId: resolvedYearId,
                sectionId: s.sectionId,
                sectionLabel,
                subjectId: s.subjectId,
                subjectName: s.subject?.name ?? null,
                semesterNumber: s.semesterNumber,
                semesterLabel:
                  s.semester?.label ?? formatSemesterLabel(s.semesterNumber),
                entries: parsed.entries,
                document: parsed.document
                  ? {
                      ...parsed.document,
                      previewUrl: resolveDownloadUrl(parsed.document.fileUrl),
                      downloadUrl: resolveDownloadUrl(
                        parsed.document.fileUrl,
                        300,
                        true
                      ),
                    }
                  : null,
                createdByName: s.createdBy.name,
                createdAt: s.createdAt.toISOString(),
                updatedAt: s.updatedAt.toISOString(),
                canEdit: canEditOrDelete,
                canDelete: canEditOrDelete,
              };
            })}
            sections={sections.map((s) => ({
              id: s.id,
              name: s.name,
              label: s.label,
              yearId: s.yearId,
              yearNumber: s.yearNumber,
              yearLabel: s.yearLabel,
              batchId: s.batchId,
              batchName: s.batchName,
              departmentId: s.departmentId,
              departmentCode: s.departmentCode,
              regulationName: s.regulationName,
            }))}
            departments={departments}
            subjects={subjects}
            canManageSchedules={canManageSchedules}
            canTargetOrgScope={scope.scopeType === "ORG"}
            allowPublicShareLinks={organizationSettings.allowPublicShareLinks}
            maxUploadMb={organizationSettings.maxUploadMb}
          />
        );
      }}
    </WorkspaceShell>
  );
}

export default function SchedulesPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SchedulesView />
    </Suspense>
  );
}
