import { Suspense } from "react";
import { notFound } from "next/navigation";
import { PageSkeleton } from "@/components/page-skeleton";
import { ScheduleDetailClient } from "@/components/schedule-detail-client";
import { WorkspaceShell } from "@/components/workspace-shell";
import type { MembershipAuthority } from "@/lib/rbac";
import {
  canManageScheduleRecord,
  parseScheduleData,
} from "@/lib/schedule-document";
import {
  canAccessScopedResource,
  scopeProfileFromActiveMembership,
} from "@/lib/scope-filters";
import { getPrisma } from "@/lib/prisma";
import { formatSemesterLabel } from "@/server/semesters";
import { resolveDownloadUrl } from "@/server/storage";

async function ScheduleDetailView({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  return (
    <WorkspaceShell>
      {async ({ user, activeMembership, organizationSettings, permissions }) => {
        const prisma = getPrisma();
        const orgId = activeMembership.organization.id;
        const schedule = await prisma.schedule.findFirst({
          where: {
            id,
            organizationId: orgId,
            archivedAt: null,
          },
          include: {
            createdBy: { select: { name: true, username: true } },
            subject: { select: { id: true, name: true } },
            semester: { select: { label: true } },
            department: {
              select: {
                id: true,
                code: true,
                name: true,
                regulation: { select: { id: true, name: true } },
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
        });
        if (!schedule) notFound();

        const scope = scopeProfileFromActiveMembership(activeMembership);
        const targetHierarchy = {
          organizationId: schedule.organizationId,
          regulationId:
            schedule.regulationId ??
            schedule.section?.year.batch.department.regulation.id ??
            schedule.department?.regulation.id ??
            null,
          departmentId:
            schedule.departmentId ??
            schedule.section?.year.batch.department.id ??
            null,
          batchId: schedule.batchId ?? schedule.section?.year.batch.id ?? null,
          yearId: schedule.yearId ?? schedule.section?.year.id ?? null,
          sectionId: schedule.sectionId,
        };

        if (!canAccessScopedResource(scope, targetHierarchy)) {
          notFound();
        }

        const memberAuthority: MembershipAuthority = {
          organizationId: orgId,
          scopeType: scope.scopeType,
          scopeId: scope.scopeId,
          extraSectionIds: activeMembership.memberSections.map(
            (ms) => ms.section.id
          ),
          permissions,
        };

        const canManage = canManageScheduleRecord({
          roleName: activeMembership.role.name,
          authority: memberAuthority,
          target: targetHierarchy,
          userId: user.id,
          createdById: schedule.createdById,
        });

        const parsed = parseScheduleData(schedule.data);
        const sectionLabel = schedule.section
          ? `${schedule.section.year.batch.department.regulation.name} → ${schedule.section.year.batch.department.code} → ${schedule.section.year.batch.name} → ${schedule.section.year.label} → ${schedule.section.name}`
          : schedule.department
            ? `Department: ${schedule.department.regulation.name} → ${schedule.department.code} — ${schedule.department.name}`
            : null;

        return (
          <ScheduleDetailClient
            initialSchedule={{
              id: schedule.id,
              organizationId: schedule.organizationId,
              nodeLevel: schedule.nodeLevel,
              sectionId: schedule.sectionId,
              departmentId: targetHierarchy.departmentId,
              type: schedule.type,
              title: schedule.title,
              description: schedule.description,
              sectionLabel,
              subjectName: schedule.subject?.name ?? null,
              semesterNumber: schedule.semesterNumber,
              semesterLabel:
                schedule.semester?.label ??
                formatSemesterLabel(schedule.semesterNumber),
              createdByName: schedule.createdBy.name,
              createdAt: schedule.createdAt.toISOString(),
              updatedAt: schedule.updatedAt.toISOString(),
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
            }}
            canManage={canManage}
            allowPublicShareLinks={organizationSettings.allowPublicShareLinks}
            maxUploadMb={organizationSettings.maxUploadMb}
          />
        );
      }}
    </WorkspaceShell>
  );
}

export default function ScheduleDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ScheduleDetailView params={params} />
    </Suspense>
  );
}
