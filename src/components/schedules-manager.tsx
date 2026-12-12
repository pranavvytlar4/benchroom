"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Calendar, Download, ExternalLink, Plus, Trash2 } from "lucide-react";
import { ShareButton } from "@/components/share-button";
import { StudioSelect } from "@/components/ui/studio-select";
import { buildGoogleCalendarUrl } from "@/lib/ics";
import {
  formatSemesterLabel,
  getDefaultSemesterPair,
  SEMESTER_OPTIONS,
} from "@/lib/semesters";

export interface ScheduleEntry {
  id?: string;
  title: string;
  day?: string;
  period?: string;
  startIso?: string;
  endIso?: string;
  subjectName?: string;
  facultyName?: string;
  room?: string;
  syllabusLink?: string;
}

export interface ScheduleCardItem {
  id: string;
  type: "CLASS" | "EXAM" | "PROJECT";
  title: string;
  description: string | null;
  sectionLabel: string | null;
  subjectName: string | null;
  semesterNumber: number | null;
  semesterLabel: string | null;
  entries: ScheduleEntry[];
  createdByName: string;
}

interface SectionOption {
  id: string;
  label: string;
  yearNumber?: number;
}

interface SubjectOption {
  id: string;
  name: string;
  sectionId: string;
  semesterNumber: number;
}

interface SchedulesManagerProps {
  organizationId: string;
  initialSchedules: ScheduleCardItem[];
  sections: SectionOption[];
  subjects: SubjectOption[];
  canManageSchedules: boolean;
  allowPublicShareLinks: boolean;
}

export function SchedulesManager({
  organizationId,
  initialSchedules,
  sections,
  subjects,
  canManageSchedules,
  allowPublicShareLinks,
}: SchedulesManagerProps) {
  const router = useRouter();
  const [schedules, setSchedules] = useState(initialSchedules);
  const initialSection = sections[0];
  const [initialSem] = getDefaultSemesterPair(initialSection?.yearNumber ?? 1);
  const [typeFilter, setTypeFilter] = useState<"ALL" | "CLASS" | "EXAM" | "PROJECT">("ALL");
  const [semesterFilter, setSemesterFilter] = useState("");
  const [showForm, setShowForm] = useState(false);

  const [type, setType] = useState<"CLASS" | "EXAM" | "PROJECT">("CLASS");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [sectionId, setSectionId] = useState(initialSection?.id ?? "");
  const [scheduleSemester, setScheduleSemester] = useState(
    initialSection?.id ? String(initialSem) : ""
  );
  const [subjectId, setSubjectId] = useState("");
  const [entries, setEntries] = useState<ScheduleEntry[]>([
    {
      title: "Data Structures",
      day: "Monday",
      period: "9:00 - 10:00",
      subjectName: "Data Structures",
      facultyName: "Faculty A",
      room: "CS-204",
      startIso: new Date().toISOString().slice(0, 16),
    },
  ]);
  const [error, setError] = useState<string | null>(null);

  const visible = schedules.filter((s) => {
    if (typeFilter !== "ALL" && s.type !== typeFilter) return false;
    if (semesterFilter && String(s.semesterNumber ?? "") !== semesterFilter) {
      return false;
    }
    return true;
  });

  function updateEntry(index: number, patch: Partial<ScheduleEntry>) {
    setEntries((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, ...patch } : row))
    );
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const cleaned = entries
      .filter((r) => r.title.trim())
      .map((r, i) => ({
        ...r,
        id: `entry-${i + 1}`,
        startIso: r.startIso
          ? new Date(r.startIso).toISOString()
          : new Date().toISOString(),
      }));

    const res = await fetch(`/api/org/${organizationId}/schedules`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type,
        title,
        description,
        nodeLevel: sectionId ? "SECTION" : "ORG",
        nodeId: sectionId || organizationId,
        semesterNumber: scheduleSemester ? Number(scheduleSemester) : null,
        subjectId: subjectId || null,
        entries: cleaned,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Unable to create schedule.");
      return;
    }

    setSchedules((prev) => [
      {
        id: json.schedule.id,
        type: json.schedule.type,
        title: json.schedule.title,
        description: json.schedule.description,
        sectionLabel:
          sections.find((s) => s.id === sectionId)?.label ?? null,
        subjectName:
          subjects.find((s) => s.id === subjectId)?.name ?? null,
        semesterNumber: json.schedule.semesterNumber ?? null,
        semesterLabel: formatSemesterLabel(json.schedule.semesterNumber),
        entries: cleaned,
        createdByName: "You",
      },
      ...prev,
    ]);

    setTitle("");
    setDescription("");
    setShowForm(false);
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Class, Exam & Project Schedules
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Manage timetables, exam dates, and project review milestones with
            Google Calendar export.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/calendar"
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900"
          >
            Unified Calendar
          </Link>
          {canManageSchedules && (
            <button
              type="button"
              onClick={() => setShowForm((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
            >
              <Plus className="h-4 w-4" />
              {showForm ? "Cancel" : "Post Schedule"}
            </button>
          )}
        </div>
      </div>

      {error && (
        <p className="rounded-xl bg-red-50 px-4 py-2.5 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </p>
      )}

      {showForm && canManageSchedules && (
        <form
          onSubmit={handleCreate}
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium">Schedule Type</label>
              <StudioSelect
                value={type}
                onChange={(e) =>
                  setType(e.target.value as "CLASS" | "EXAM" | "PROJECT")
                }
                className="mt-1 w-full"
              >
                <option value="CLASS">Class Timetable</option>
                <option value="EXAM">Exam Schedule</option>
                <option value="PROJECT">Project Milestones</option>
              </StudioSelect>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium">Title *</label>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. CSE 2nd Year Sec A Weekly Timetable"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="block text-xs font-medium">Section</label>
              <StudioSelect
                value={sectionId}
                onChange={(e) => {
                  const nextSecId = e.target.value;
                  setSectionId(nextSecId);
                  const sec = sections.find((s) => s.id === nextSecId);
                  if (sec?.yearNumber) {
                    const [first] = getDefaultSemesterPair(sec.yearNumber);
                    setScheduleSemester(String(first));
                  }
                }}
                className="mt-1 w-full text-xs"
              >
                <option value="">Organization-wide</option>
                {sections.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </StudioSelect>
            </div>
            <div>
              <label className="block text-xs font-medium">Semester</label>
              <StudioSelect
                value={scheduleSemester}
                onChange={(e) => setScheduleSemester(e.target.value)}
                className="mt-1 w-full text-xs"
              >
                <option value="">All / General</option>
                {SEMESTER_OPTIONS.map((sem) => (
                  <option key={sem.value} value={sem.value}>
                    {sem.label}
                  </option>
                ))}
              </StudioSelect>
            </div>
            <div>
              <label className="block text-xs font-medium">
                Subject (Optional)
              </label>
              <StudioSelect
                value={subjectId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setSubjectId(nextId);
                  const found = subjects.find((s) => s.id === nextId);
                  if (found) {
                    setScheduleSemester(String(found.semesterNumber));
                  }
                }}
                className="mt-1 w-full text-xs"
              >
                <option value="">None</option>
                {subjects
                  .filter(
                    (s) =>
                      (!sectionId || s.sectionId === sectionId) &&
                      (!scheduleSemester ||
                        String(s.semesterNumber) === scheduleSemester)
                  )
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} (Sem {s.semesterNumber})
                    </option>
                  ))}
              </StudioSelect>
            </div>
            <div>
              <label className="block text-xs font-medium">Notes</label>
              <input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold">Entries / Rows</span>
              <button
                type="button"
                onClick={() =>
                  setEntries((prev) => [
                    ...prev,
                    {
                      title: "",
                      day: "Tuesday",
                      period: "10:00 - 11:00",
                      room: "",
                      startIso: new Date().toISOString().slice(0, 16),
                    },
                  ])
                }
                className="text-xs font-semibold text-indigo-600 hover:underline"
              >
                + Add Row
              </button>
            </div>

            {entries.map((row, idx) => (
              <div
                key={idx}
                className="grid gap-2 rounded-xl border border-slate-100 p-3 sm:grid-cols-6 dark:border-slate-800"
              >
                <input
                  value={row.title}
                  onChange={(e) => updateEntry(idx, { title: e.target.value })}
                  placeholder={
                    type === "CLASS"
                      ? "Subject / Slot"
                      : type === "EXAM"
                        ? "Exam Name"
                        : "Milestone"
                  }
                  className="rounded border border-slate-200 px-2 py-1.5 text-xs sm:col-span-2 dark:border-slate-700 dark:bg-slate-950"
                />
                <input
                  value={row.day ?? ""}
                  onChange={(e) => updateEntry(idx, { day: e.target.value })}
                  placeholder={type === "CLASS" ? "Day (Mon)" : "Note"}
                  className="rounded border border-slate-200 px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <input
                  value={row.period ?? ""}
                  onChange={(e) => updateEntry(idx, { period: e.target.value })}
                  placeholder="Time / Period"
                  className="rounded border border-slate-200 px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <input
                  value={row.room ?? ""}
                  onChange={(e) => updateEntry(idx, { room: e.target.value })}
                  placeholder="Room / Venue"
                  className="rounded border border-slate-200 px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <div className="flex items-center gap-1">
                  <input
                    type="datetime-local"
                    value={(row.startIso ?? "").slice(0, 16)}
                    onChange={(e) =>
                      updateEntry(idx, { startIso: e.target.value })
                    }
                    className="w-full rounded border border-slate-200 px-1.5 py-1.5 text-[11px] dark:border-slate-700 dark:bg-slate-950"
                  />
                  {entries.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setEntries((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="text-red-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <button
            type="submit"
            className="rounded-xl bg-indigo-600 px-5 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
          >
            Publish Schedule
          </button>
        </form>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <div className="flex rounded-xl border border-slate-200 bg-white p-1 w-fit dark:border-slate-800 dark:bg-slate-900">
          {(["ALL", "CLASS", "EXAM", "PROJECT"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTypeFilter(t)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                typeFilter === t
                  ? "bg-indigo-600 text-white"
                  : "text-slate-600 dark:text-slate-300"
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        <StudioSelect
          value={semesterFilter}
          onChange={(e) => setSemesterFilter(e.target.value)}
          className="text-xs font-medium"
        >
          <option value="">All semesters</option>
          {SEMESTER_OPTIONS.map((sem) => (
            <option key={sem.value} value={sem.value}>
              {sem.label}
            </option>
          ))}
        </StudioSelect>
      </div>

      <div className="space-y-4">
        {visible.map((sch) => (
          <div
            key={sch.id}
            className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Calendar className="h-4 w-4 text-emerald-600" />
                  <Link
                    href={`/schedules/${sch.id}`}
                    className="text-base font-bold hover:text-indigo-600"
                  >
                    {sch.title}
                  </Link>
                  <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                    {sch.type}
                  </span>
                  {sch.semesterLabel && (
                    <span className="rounded-md bg-cyan-50 px-2 py-0.5 text-[11px] font-semibold text-cyan-700 dark:bg-cyan-950/60 dark:text-cyan-300">
                      {sch.semesterLabel}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {sch.sectionLabel || "Organization-wide"}
                  {sch.subjectName ? ` · ${sch.subjectName}` : ""} · by{" "}
                  {sch.createdByName}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={`/api/schedules/${sch.id}/ics`}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium hover:bg-slate-100 dark:border-slate-700"
                >
                  <Download className="h-3.5 w-3.5" /> .ics
                </a>
                <ShareButton
                  organizationId={organizationId}
                  targetType="SCHEDULE"
                  targetId={sch.id}
                  permanentPath={`/schedules/${sch.id}`}
                  allowPublicShareLinks={allowPublicShareLinks}
                  compact
                />
              </div>
            </div>

            {sch.entries.length > 0 && (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 text-slate-500 dark:border-slate-800">
                      <th className="py-2 pr-3">Title / Subject</th>
                      <th className="py-2 pr-3">Day / Note</th>
                      <th className="py-2 pr-3">Period / Time</th>
                      <th className="py-2 pr-3">Room / Venue</th>
                      <th className="py-2 text-right">Google Calendar</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {sch.entries.map((entry, idx) => (
                      <tr key={entry.id ?? idx}>
                        <td className="py-2 pr-3 font-medium">{entry.title}</td>
                        <td className="py-2 pr-3 text-slate-500">
                          {entry.day || "—"}
                        </td>
                        <td className="py-2 pr-3 text-slate-500">
                          {entry.period ||
                            (entry.startIso
                              ? new Date(entry.startIso).toLocaleString()
                              : "—")}
                        </td>
                        <td className="py-2 pr-3 text-slate-500">
                          {entry.room || "—"}
                        </td>
                        <td className="py-2 text-right">
                          {entry.startIso && (
                            <a
                              href={buildGoogleCalendarUrl({
                                uid: `${sch.id}-${idx}`,
                                title: entry.title,
                                location: entry.room,
                                startIso: entry.startIso,
                                endIso: entry.endIso,
                              })}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-indigo-600 hover:underline"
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
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
