import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import {
  SchedulesManager,
  type ScheduleEntry,
} from "@/components/schedules-manager";
import { WorkspaceShell } from "@/components/workspace-shell";
import {
  buildHierarchicalResourceWhere,
  buildSectionResourceWhere,
  scopeProfileFromActiveMembership,
} from "@/lib/scope-filters";
import { getPrisma } from "@/lib/prisma";
import { getOrganizationSections } from "@/server/org-queries";
import { formatSemesterLabel } from "@/server/semesters";

async function SchedulesView() {
  return (
    <WorkspaceShell>
      {async ({ activeMembership, organizationSettings, permissions }) => {
        const prisma = getPrisma();
        const orgId = activeMembership.organization.id;
        const scope = scopeProfileFromActiveMembership(activeMembership);

        const [schedules, sections, subjects] = await Promise.all([
          prisma.schedule.findMany({
            where: {
              AND: [buildHierarchicalResourceWhere(scope), { archivedAt: null }],
            },
            orderBy: { createdAt: "desc" },
            include: {
              createdBy: { select: { name: true } },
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
              const data = (s.data ?? {}) as { entries?: ScheduleEntry[] };
              return {
                id: s.id,
                type: s.type,
                title: s.title,
                description: s.description,
                sectionLabel: s.section
                  ? `${s.section.year.batch.department.regulation.name} → ${s.section.year.batch.department.code} → ${s.section.year.batch.name} → ${s.section.year.label} → ${s.section.name}`
                  : null,
                subjectName: s.subject?.name ?? null,
                semesterNumber: s.semesterNumber,
                semesterLabel:
                  s.semester?.label ?? formatSemesterLabel(s.semesterNumber),
                entries: Array.isArray(data.entries) ? data.entries : [],
                createdByName: s.createdBy.name,
              };
            })}
            sections={sections.map((s) => ({
              id: s.id,
              label: s.label,
              yearNumber: s.yearNumber,
            }))}
            subjects={subjects}
            canManageSchedules={permissions.includes("MANAGE_SCHEDULES")}
            allowPublicShareLinks={organizationSettings.allowPublicShareLinks}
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
