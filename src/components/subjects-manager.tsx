"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Archive, BookMarked, Copy, Plus } from "lucide-react";
import { StudioSelect } from "@/components/ui/studio-select";
import { parseMultipleSubjects } from "@/lib/batch-input";
import {
  formatSemesterLabel,
  getDefaultSemesterPair,
  SEMESTER_OPTIONS,
} from "@/lib/semesters";

export interface SubjectListItem {
  id: string;
  name: string;
  code: string | null;
  description: string | null;
  sectionId: string;
  semesterNumber: number;
  semesterLabel: string;
  sectionLabel: string;
  faculty: { id: string; name: string; username: string | null }[];
  counts: { contentItems: number; schedules: number; projects: number };
}

interface SectionOption {
  id: string;
  label: string;
  yearNumber?: number;
}

interface FacultyOption {
  id: string;
  name: string;
  username: string | null;
}

interface SubjectsManagerProps {
  organizationId: string;
  initialSubjects: SubjectListItem[];
  sections: SectionOption[];
  facultyOptions: FacultyOption[];
  canCreateSubject: boolean;
  defaultSectionId?: string;
  defaultSemester?: string;
}

export function SubjectsManager({
  organizationId,
  initialSubjects,
  sections,
  facultyOptions,
  canCreateSubject,
  defaultSectionId,
  defaultSemester = "",
}: SubjectsManagerProps) {
  const router = useRouter();
  const initialSectionId = defaultSectionId || sections[0]?.id || "";
  const initialSectionYear =
    sections.find((s) => s.id === initialSectionId)?.yearNumber ?? 1;
  const [defaultYearSem] = getDefaultSemesterPair(initialSectionYear);

  const [subjects, setSubjects] = useState(initialSubjects);
  const [filterSection, setFilterSection] = useState(defaultSectionId ?? "");
  const [filterSemester, setFilterSemester] = useState(defaultSemester);
  const [sectionId, setSectionId] = useState(initialSectionId);
  const [multiMode, setMultiMode] = useState(false);
  const [selectedSectionIds, setSelectedSectionIds] = useState<string[]>(
    initialSectionId ? [initialSectionId] : []
  );
  const [bulkSubjectsRaw, setBulkSubjectsRaw] = useState("");
  const [semesterNumber, setSemesterNumber] = useState(
    defaultSemester || String(defaultYearSem)
  );
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [description, setDescription] = useState("");
  const [maxTeamSize, setMaxTeamSize] = useState("");
  const [selectedFaculty, setSelectedFaculty] = useState<string[]>([]);
  const [copySourceId, setCopySourceId] = useState<string | null>(null);
  const [copyTargets, setCopyTargets] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const visibleSubjects = subjects.filter((s) => {
    if (filterSection && s.sectionId !== filterSection) return false;
    if (filterSemester && String(s.semesterNumber) !== filterSemester) return false;
    return true;
  });

  async function refresh() {
    const res = await fetch(`/api/org/${organizationId}/subjects`);
    const json = await res.json();
    if (res.ok) {
      setSubjects(
        (json.subjects ?? []).map(
          (s: {
            id: string;
            name: string;
            code: string | null;
            description: string | null;
            sectionId: string;
            semesterNumber: number;
            semester?: { label: string } | null;
            section: {
              name: string;
              year: {
                label: string;
                batch: {
                  name: string;
                  department: {
                    code: string;
                    regulation: { name: string };
                  };
                };
              };
            };
            faculty: { user: FacultyOption }[];
            _count: { contentItems: number; schedules: number; projects: number };
          }) => ({
            id: s.id,
            name: s.name,
            code: s.code,
            description: s.description,
            sectionId: s.sectionId,
            semesterNumber: s.semesterNumber ?? 1,
            semesterLabel:
              s.semester?.label ??
              formatSemesterLabel(s.semesterNumber ?? 1) ??
              "Semester 1",
            sectionLabel: `${s.section.year.batch.department.regulation.name} → ${s.section.year.batch.department.code} → ${s.section.year.batch.name} → ${s.section.year.label} → ${s.section.name}`,
            faculty: s.faculty.map((f) => f.user),
            counts: s._count,
          })
        )
      );
    }
    router.refresh();
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);

    if (multiMode || selectedSectionIds.length > 1) {
      const targetSecIds =
        multiMode && selectedSectionIds.length > 0
          ? selectedSectionIds
          : sectionId
            ? [sectionId]
            : [];
      const parsedSubjects = multiMode
        ? parseMultipleSubjects(bulkSubjectsRaw)
        : name.trim()
          ? [{ name: name.trim(), code: code.trim() }]
          : [];

      if (targetSecIds.length === 0) {
        setError("Select at least one target section.");
        return;
      }
      if (parsedSubjects.length === 0) {
        setError("Enter at least one valid subject name.");
        return;
      }

      const res = await fetch(`/api/org/${organizationId}/subjects`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sectionIds: targetSecIds,
          semesterNumber: Number(semesterNumber),
          subjects: parsedSubjects,
          description,
          maxTeamSize: maxTeamSize ? Number(maxTeamSize) : null,
          facultyUserIds: selectedFaculty,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Unable to create subjects.");
        return;
      }
      setName("");
      setCode("");
      setBulkSubjectsRaw("");
      setDescription("");
      setMaxTeamSize("");
      setSelectedFaculty([]);
      setMessage(
        `Added ${json.createdCount ?? 0} subject${json.createdCount === 1 ? "" : "s"}${
          json.skippedCount ? ` (${json.skippedCount} skipped as duplicates)` : ""
        }.`
      );
      await refresh();
      return;
    }

    const res = await fetch(`/api/org/${organizationId}/subjects`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sectionId,
        semesterNumber: Number(semesterNumber),
        name,
        code,
        description,
        maxTeamSize: maxTeamSize ? Number(maxTeamSize) : null,
        facultyUserIds: selectedFaculty,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Unable to create subject.");
      return;
    }
    setName("");
    setCode("");
    setDescription("");
    setMaxTeamSize("");
    setSelectedFaculty([]);
    setMessage(`Subject "${json.subject.name}" created.`);
    await refresh();
  }

  async function handleCopy() {
    if (!copySourceId || copyTargets.length === 0) return;
    setError(null);
    const res = await fetch(
      `/api/org/${organizationId}/subjects/${copySourceId}/copy`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetSectionIds: copyTargets }),
      }
    );
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Unable to copy subject.");
      return;
    }
    setCopySourceId(null);
    setCopyTargets([]);
    setMessage(`Copied subject to ${json.createdIds?.length ?? 0} sections.`);
    await refresh();
  }

  async function handleArchive(id: string) {
    const res = await fetch(`/api/org/${organizationId}/subjects/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ archived: true }),
    });
    if (res.ok) {
      setSubjects((prev) => prev.filter((s) => s.id !== id));
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Subjects & Faculty Assignment
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Subjects are organized per section and semester (2 per year, Semester 1–8)
            with independent copies and co-teaching faculty links.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <StudioSelect
            value={filterSemester}
            onChange={(e) => setFilterSemester(e.target.value)}
            className="text-xs font-medium"
          >
            <option value="">All semesters</option>
            {SEMESTER_OPTIONS.map((sem) => (
              <option key={sem.value} value={sem.value}>
                {sem.label}
              </option>
            ))}
          </StudioSelect>

          <StudioSelect
            value={filterSection}
            onChange={(e) => setFilterSection(e.target.value)}
            className="text-xs font-medium"
          >
            <option value="">All sections</option>
            {sections.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </StudioSelect>
        </div>
      </div>

      {error && (
        <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </p>
      )}
      {message && (
        <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300">
          {message}
        </p>
      )}

      {canCreateSubject && (
        <form
          onSubmit={handleCreate}
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold">
                {multiMode ? "Add Multiple Subjects & Sections" : "Add Subject to Section"}
              </h2>
              <p className="text-xs text-slate-500">
                {multiMode
                  ? "Select multiple sections and enter one subject per line or comma-separated."
                  : "Create a subject or switch to Multiple Mode to add across several sections at once."}
              </p>
            </div>
            <div className="inline-flex rounded-xl border border-line bg-bg-subtle p-1 text-xs">
              <button
                type="button"
                onClick={() => setMultiMode(false)}
                className={`rounded-lg px-3 py-1 font-semibold transition ${
                  !multiMode
                    ? "bg-accent text-accent-ink"
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                Single
              </button>
              <button
                type="button"
                onClick={() => {
                  setMultiMode(true);
                  if (selectedSectionIds.length === 0 && sectionId) {
                    setSelectedSectionIds([sectionId]);
                  }
                }}
                className={`rounded-lg px-3 py-1 font-semibold transition ${
                  multiMode
                    ? "bg-accent text-accent-ink"
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                Multiple
              </button>
            </div>
          </div>

          {!multiMode ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium">Section *</label>
                <StudioSelect
                  required
                  value={sectionId}
                  onChange={(e) => {
                    const nextSecId = e.target.value;
                    setSectionId(nextSecId);
                    setSelectedSectionIds(nextSecId ? [nextSecId] : []);
                    const sec = sections.find((s) => s.id === nextSecId);
                    if (sec?.yearNumber) {
                      const [first] = getDefaultSemesterPair(sec.yearNumber);
                      setSemesterNumber(String(first));
                    }
                  }}
                  className="mt-1 w-full"
                >
                  {sections.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </StudioSelect>
              </div>
              <div>
                <label className="block text-xs font-medium">Semester *</label>
                <StudioSelect
                  required
                  value={semesterNumber}
                  onChange={(e) => setSemesterNumber(e.target.value)}
                  className="mt-1 w-full"
                >
                  {SEMESTER_OPTIONS.map((sem) => (
                    <option key={sem.value} value={sem.value}>
                      {sem.label}
                    </option>
                  ))}
                </StudioSelect>
              </div>
              <div>
                <label className="block text-xs font-medium">
                  Subject Name *
                </label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Data Structures"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium">
                  Subject Code (Optional)
                </label>
                <input
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="CS201"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm uppercase dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="block text-xs font-medium">
                      Target Sections * ({selectedSectionIds.length} selected)
                    </label>
                    <div className="flex gap-1.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedSectionIds(sections.map((s) => s.id))
                        }
                        className="font-semibold text-accent hover:underline"
                      >
                        Select all
                      </button>
                      <span className="text-ink-muted">·</span>
                      <button
                        type="button"
                        onClick={() => setSelectedSectionIds([])}
                        className="text-ink-muted hover:text-ink"
                      >
                        Clear
                      </button>
                    </div>
                  </div>
                  <div className="mt-1.5 flex max-h-32 flex-wrap gap-1.5 overflow-y-auto rounded-xl border border-line bg-bg-subtle/60 p-2.5">
                    {sections.map((s) => {
                      const checked = selectedSectionIds.includes(s.id);
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() =>
                            setSelectedSectionIds((prev) =>
                              checked
                                ? prev.filter((id) => id !== s.id)
                                : [...prev, s.id]
                            )
                          }
                          className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                            checked
                              ? "border-accent/50 bg-accent/15 text-accent"
                              : "border-line bg-bg-elev text-ink-muted hover:text-ink"
                          }`}
                        >
                          {s.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium">Semester *</label>
                  <StudioSelect
                    required
                    value={semesterNumber}
                    onChange={(e) => setSemesterNumber(e.target.value)}
                    className="mt-1.5 w-full"
                  >
                    {SEMESTER_OPTIONS.map((sem) => (
                      <option key={sem.value} value={sem.value}>
                        {sem.label}
                      </option>
                    ))}
                  </StudioSelect>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium">
                  Subjects * (one per line or comma-separated; optional codes like CS201: Data Structures)
                </label>
                <textarea
                  required
                  rows={4}
                  value={bulkSubjectsRaw}
                  onChange={(e) => setBulkSubjectsRaw(e.target.value)}
                  placeholder={"CS201: Data Structures\nCS202: Database Management Systems\nOperating Systems, Computer Networks"}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium">Description</label>
              <input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Syllabus focus or overview"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium">
                Project Team Max Size (Optional)
              </label>
              <input
                type="number"
                min={1}
                max={20}
                value={maxTeamSize}
                onChange={(e) => setMaxTeamSize(e.target.value)}
                placeholder="Default 4"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>

          {facultyOptions.length > 0 && (
            <div>
              <label className="block text-xs font-medium">
                Assign Faculty (defaults to you)
              </label>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {facultyOptions.map((f) => {
                  const selected = selectedFaculty.includes(f.id);
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() =>
                        setSelectedFaculty((prev) =>
                          selected
                            ? prev.filter((id) => id !== f.id)
                            : [...prev, f.id]
                        )
                      }
                      className={`rounded-lg border px-2.5 py-1 text-xs ${
                        selected
                          ? "border-indigo-600 bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300"
                          : "border-slate-200 dark:border-slate-700"
                      }`}
                    >
                      {f.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
          >
            <Plus className="h-4 w-4" />{" "}
            {multiMode
              ? `Add Subjects (${parseMultipleSubjects(bulkSubjectsRaw).length * selectedSectionIds.length})`
              : "Add Subject"}
          </button>
        </form>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        {visibleSubjects.map((sub) => (
          <div
            key={sub.id}
            className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <BookMarked className="h-4 w-4 text-indigo-600" />
                  <Link
                    href={`/subjects/${sub.id}`}
                    className="text-base font-bold hover:text-indigo-600"
                  >
                    {sub.name}
                  </Link>
                  <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[11px] font-semibold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                    {sub.semesterLabel}
                  </span>
                  {sub.code && (
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] dark:bg-slate-800">
                      {sub.code}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {sub.sectionLabel}
                </p>
              </div>

              {canCreateSubject && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setCopySourceId(sub.id);
                      setCopyTargets([]);
                    }}
                    title="Copy to other sections"
                    className="rounded-lg border border-slate-200 p-1.5 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleArchive(sub.id)}
                    title="Archive subject"
                    className="rounded-lg border border-slate-200 p-1.5 text-amber-600 hover:bg-amber-50 dark:border-slate-700"
                  >
                    <Archive className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>

            {sub.description && (
              <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">
                {sub.description}
              </p>
            )}

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
              <span className="text-slate-500">
                Faculty:{" "}
                {sub.faculty.map((f) => f.name).join(", ") || "Unassigned"}
              </span>
              <Link
                href={`/subjects/${sub.id}`}
                className="font-semibold text-indigo-600 hover:underline"
              >
                {sub.counts.contentItems} items · {sub.counts.schedules}{" "}
                schedules →
              </Link>
            </div>
          </div>
        ))}
      </div>

      {copySourceId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-base font-semibold">
              Copy Subject to Sections
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Creates independent subject copies in the selected sections.
            </p>
            <div className="mt-3 max-h-60 space-y-1.5 overflow-y-auto">
              {sections.map((s) => (
                <label
                  key={s.id}
                  className="flex items-center gap-2 rounded-lg border border-slate-100 px-3 py-2 text-xs dark:border-slate-800"
                >
                  <input
                    type="checkbox"
                    checked={copyTargets.includes(s.id)}
                    onChange={(e) =>
                      setCopyTargets((prev) =>
                        e.target.checked
                          ? [...prev, s.id]
                          : prev.filter((id) => id !== s.id)
                      )
                    }
                  />
                  {s.label}
                </label>
              ))}
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCopySourceId(null)}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white"
              >
                Copy Subject
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
