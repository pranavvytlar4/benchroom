import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Download, ExternalLink } from "lucide-react";
import { PageSkeleton } from "@/components/page-skeleton";
import type { ScheduleEntry } from "@/components/schedules-manager";
import { ShareButton } from "@/components/share-button";
import { WorkspaceShell } from "@/components/workspace-shell";
import { buildGoogleCalendarUrl } from "@/lib/ics";
import {
  canAccessScopedResource,
  scopeProfileFromActiveMembership,
} from "@/lib/scope-filters";
import { getPrisma } from "@/lib/prisma";
import { formatSemesterLabel } from "@/server/semesters";

async function ScheduleDetailView({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  return (
    <WorkspaceShell>
      {async ({ activeMembership, organizationSettings }) => {
        const prisma = getPrisma();
        const schedule = await prisma.schedule.findFirst({
          where: {
            id,
            organizationId: activeMembership.organization.id,
            archivedAt: null,
          },
          include: {
            createdBy: { select: { name: true, username: true } },
            subject: { select: { id: true, name: true } },
            semester: { select: { label: true } },
          },
        });
        if (!schedule) notFound();

        const scope = scopeProfileFromActiveMembership(activeMembership);
        if (
          !canAccessScopedResource(scope, {
            organizationId: schedule.organizationId,
            regulationId: schedule.regulationId,
            yearId: schedule.yearId,
            departmentId: schedule.departmentId,
            sectionId: schedule.sectionId,
          })
        ) {
          notFound();
        }

        const data = (schedule.data ?? {}) as { entries?: ScheduleEntry[] };
        const entries = Array.isArray(data.entries) ? data.entries : [];

        return (
          <div className="space-y-6">
            <Link
              href="/schedules"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Back to Schedules
            </Link>

            <div className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                    {schedule.type}
                  </span>
                  {(schedule.semester?.label ??
                    formatSemesterLabel(schedule.semesterNumber)) && (
                    <span className="rounded-md bg-cyan-50 px-2 py-0.5 text-xs font-semibold text-cyan-700 dark:bg-cyan-950/60 dark:text-cyan-300">
                      {schedule.semester?.label ??
                        formatSemesterLabel(schedule.semesterNumber)}
                    </span>
                  )}
                </div>
                <h1 className="mt-2 text-2xl font-bold">{schedule.title}</h1>
                {schedule.description && (
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                    {schedule.description}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2">
                <a
                  href={`/api/schedules/${schedule.id}/ics`}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white dark:bg-slate-100 dark:text-slate-900"
                >
                  <Download className="h-3.5 w-3.5" /> Export .ics
                </a>
                <ShareButton
                  organizationId={activeMembership.organization.id}
                  targetType="SCHEDULE"
                  targetId={schedule.id}
                  permanentPath={`/schedules/${schedule.id}`}
                  allowPublicShareLinks={
                    organizationSettings.allowPublicShareLinks
                  }
                />
              </div>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs text-slate-500 dark:border-slate-800">
                    <th className="py-2 pr-4">Item / Subject</th>
                    <th className="py-2 pr-4">Day</th>
                    <th className="py-2 pr-4">Period / Time</th>
                    <th className="py-2 pr-4">Room / Venue</th>
                    <th className="py-2 text-right">Google Calendar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {entries.map((entry, idx) => (
                    <tr key={entry.id ?? idx}>
                      <td className="py-3 pr-4 font-medium">{entry.title}</td>
                      <td className="py-3 pr-4 text-slate-500">
                        {entry.day || "—"}
                      </td>
                      <td className="py-3 pr-4 text-slate-500">
                        {entry.period ||
                          (entry.startIso
                            ? new Date(entry.startIso).toLocaleString()
                            : "—")}
                      </td>
                      <td className="py-3 pr-4 text-slate-500">
                        {entry.room || "—"}
                      </td>
                      <td className="py-3 text-right">
                        {entry.startIso && (
                          <a
                            href={buildGoogleCalendarUrl({
                              uid: `${schedule.id}-${idx}`,
                              title: entry.title,
                              location: entry.room,
                              startIso: entry.startIso,
                              endIso: entry.endIso,
                            })}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline"
                          >
                            Add <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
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
