import { Suspense } from "react";
import Link from "next/link";
import { CalendarDays, Download, ExternalLink } from "lucide-react";
import { PageSkeleton } from "@/components/page-skeleton";
import type { ScheduleEntry } from "@/components/schedules-manager";
import { WorkspaceShell } from "@/components/workspace-shell";
import { buildGoogleCalendarUrl } from "@/lib/ics";
import {
  buildHierarchicalResourceWhere,
  scopeProfileFromActiveMembership,
} from "@/lib/scope-filters";
import { getPrisma } from "@/lib/prisma";
import { formatSemesterLabel } from "@/server/semesters";

async function CalendarView() {
  return (
    <WorkspaceShell>
      {async ({ activeMembership }) => {
        const prisma = getPrisma();
        const scope = scopeProfileFromActiveMembership(activeMembership);
        const schedules = await prisma.schedule.findMany({
          where: {
            AND: [
              buildHierarchicalResourceWhere(scope),
              { archivedAt: null },
            ],
          },
          orderBy: { createdAt: "desc" },
          include: {
            semester: { select: { label: true } },
          },
        });

        const events = schedules.flatMap((sch) => {
          const data = (sch.data ?? {}) as { entries?: ScheduleEntry[] };
          const entries = Array.isArray(data.entries) ? data.entries : [];
          const semesterLabel =
            sch.semester?.label ?? formatSemesterLabel(sch.semesterNumber);
          return entries.map((entry, idx) => ({
            scheduleId: sch.id,
            scheduleTitle: sch.title,
            scheduleType: sch.type,
            semesterLabel,
            entry,
            sortTime: entry.startIso
              ? new Date(entry.startIso).getTime()
              : sch.createdAt.getTime() + idx,
          }));
        });

        events.sort((a, b) => a.sortTime - b.sortTime);

        return (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-2xl font-bold tracking-tight">
                  Unified Academic Calendar
                </h1>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  All class slots, exam dates, and project review milestones in
                  one timeline.
                </p>
              </div>
              <Link
                href="/schedules"
                className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
              >
                Manage Schedules
              </Link>
            </div>

            {events.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                No schedule events posted yet.
              </div>
            ) : (
              <div className="space-y-3">
                {events.map((ev, i) => (
                  <div
                    key={`${ev.scheduleId}-${i}`}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div className="flex items-start gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-400">
                        <CalendarDays className="h-5 w-5" />
                      </div>
                      <div>
                        <p className="text-sm font-semibold">{ev.entry.title}</p>
                        <p className="text-xs text-slate-500">
                          {ev.scheduleType}
                          {ev.semesterLabel ? ` · ${ev.semesterLabel}` : ""} ·{" "}
                          <Link
                            href={`/schedules/${ev.scheduleId}`}
                            className="hover:underline"
                          >
                            {ev.scheduleTitle}
                          </Link>
                          {ev.entry.day ? ` · ${ev.entry.day}` : ""}
                          {ev.entry.period ? ` · ${ev.entry.period}` : ""}
                          {ev.entry.room ? ` · Room ${ev.entry.room}` : ""}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 text-xs">
                      <a
                        href={`/api/schedules/${ev.scheduleId}/ics`}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-medium hover:bg-slate-100 dark:border-slate-700"
                      >
                        <Download className="h-3.5 w-3.5" /> .ics
                      </a>
                      {ev.entry.startIso && (
                        <a
                          href={buildGoogleCalendarUrl({
                            uid: `${ev.scheduleId}-${i}`,
                            title: ev.entry.title,
                            location: ev.entry.room,
                            startIso: ev.entry.startIso,
                            endIso: ev.entry.endIso,
                          })}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1.5 font-semibold text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-950 dark:text-indigo-300"
                        >
                          Google Calendar <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      }}
    </WorkspaceShell>
  );
}

export default function CalendarPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <CalendarView />
    </Suspense>
  );
}
