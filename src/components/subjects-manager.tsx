"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Archive, BookMarked, Copy, Plus } from "lucide-react";
import { AcademicScopeSelectors } from "@/components/academic-scope-selectors";
import { StudioSelect } from "@/components/ui/studio-select";
import {
  getDepartmentOptions,
  getEligibleFacultyForDepartments,
  matchesAcademicScopeFilter,
  type AcademicScopeSelection,
  type SectionHierarchyOption,
} from "@/lib/academic-hierarchy";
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
  departmentId?: string;
  batchId?: string;
  yearId?: string;
  sectionId: string;
  semesterNumber: number;
  semesterLabel: string;
  sectionLabel: string;
  faculty: { id: string; name: string; username: string | null }[];
  counts: { contentItems: number; schedules: number; projects: number };
}

interface FacultyOption {
  id: string;
  name: string;
  username: string | null;
  scopeType?: string;
  scopeId?: string | null;
  departmentIds?: string[];
}

interface SubjectsManagerProps {
  organizationId: string;
  initialSubjects: SubjectListItem[];
  sections: SectionHierarchyOption[];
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
  const deptOptions = getDepartmentOptions(sections);
  const defaultSection = defaultSectionId
    ? sections.find((s) => s.id === defaultSectionId)
    : sections[0];
  const initialSectionYear = defaultSection?.yearNumber ?? 1;
  const [defaultYearSem] = getDefaultSemesterPair(initialSectionYear);

  const [subjects, setSubjects] = useState(initialSubjects);
  const [filterScope, setFilterScope] = useState<AcademicScopeSelection>(() => {
    const matched = defaultSectionId
      ? sections.find((s) => s.id === defaultSectionId)
      : undefined;
    return {
      departmentId: matched?.departmentId ?? "",
      batchId: matched?.batchId ?? "",
      yearId: matched?.yearId ?? "",
      sectionId: matched?.id ?? "",
    };
  });
  const [filterSemester, setFilterSemester] = useState(defaultSemester);

  const [formScope, setFormScope] = useState<AcademicScopeSelection>({
    departmentId:
      defaultSection?.departmentId ??
      (deptOptions.length === 1 ? deptOptions[0].id : ""),
    batchId: defaultSection?.batchId ?? "",
    yearId: defaultSection?.yearId ?? "",
    sectionId: defaultSection?.id ?? "",
  });

  const [multiMode, setMultiMode] = useState(false);
  const [multiFilterScope, setMultiFilterScope] =
    useState<AcademicScopeSelection>({
      departmentId: deptOptions.length === 1 ? deptOptions[0].id : "",
      batchId: "",
      yearId: "",
      sectionId: "",
    });
  const [selectedSectionIds, setSelectedSectionIds] = useState<string[]>(
    defaultSection?.id ? [defaultSection.id] : []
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
  const [copyFilterScope, setCopyFilterScope] =
    useState<AcademicScopeSelection>({
      departmentId: "",
      batchId: "",
      yearId: "",
      sectionId: "",
    });
  const [copyTargets, setCopyTargets] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const visibleSubjects = useMemo(
    () =>
      subjects.filter((s) => {
        if (!matchesAcademicScopeFilter(sections, s, filterScope)) {
          return false;
        }
        if (filterSemester && String(s.semesterNumber) !== filterSemester) {
          return false;
        }
        return true;
      }),
    [subjects, sections, filterScope, filterSemester]
  );

  const multiVisibleSections = useMemo(
    () =>
      sections.filter((sec) =>
        matchesAcademicScopeFilter(
          sections,
          {
            departmentId: sec.departmentId,
            batchId: sec.batchId,
            yearId: sec.yearId,
            sectionId: sec.id,
          },
          multiFilterScope
        )
      ),
    [sections, multiFilterScope]
  );

  const copySourceSubject = useMemo(
    () =>
      copySourceId
        ? subjects.find((s) => s.id === copySourceId) ?? null
        : null,
    [copySourceId, subjects]
  );

  const copyVisibleSections = useMemo(
    () =>
      sections.filter(
        (sec) =>
          sec.id !== copySourceSubject?.sectionId &&
          matchesAcademicScopeFilter(
            sections,
            {
              departmentId: sec.departmentId,
              batchId: sec.batchId,
              yearId: sec.yearId,
              sectionId: sec.id,
            },
            copyFilterScope
          )
      ),
    [sections, copySourceSubject, copyFilterScope]
  );

  const targetDepartmentIds = useMemo(() => {
    if (multiMode) {
      const deptIds = new Set<string>();
      for (const secId of selectedSectionIds) {
        const sec = sections.find((s) => s.id === secId);
        if (sec?.departmentId) deptIds.add(sec.departmentId);
      }
      if (deptIds.size === 0 && multiFilterScope.departmentId) {
        deptIds.add(multiFilterScope.departmentId);
      }
      return Array.from(deptIds);
    }
    return formScope.departmentId ? [formScope.departmentId] : [];
  }, [
    multiMode,
    selectedSectionIds,
    sections,
    multiFilterScope.departmentId,
    formScope.departmentId,
  ]);

  const scopedFacultyOptions = useMemo(
    () => getEligibleFacultyForDepartments(facultyOptions, targetDepartmentIds),
    [facultyOptions, targetDepartmentIds]
  );

  const visibleSelectedFaculty = useMemo(() => {
    const allowed = new Set(scopedFacultyOptions.map((f) => f.id));
    return selectedFaculty.filter((id) => allowed.has(id));
  }, [scopedFacultyOptions, selectedFaculty]);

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
              yearId: string;
              year: {
                id: string;
                label: string;
                batchId: string;
                batch: {
                  id: string;
                  name: string;
                  departmentId: string;
                  department: {
                    id: string;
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
            departmentId: s.section.year.batch.department.id,
            batchId: s.section.year.batch.id,
            yearId: s.section.year.id,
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

    if (multiMode) {
      const targetSecIds = selectedSectionIds;
      const parsedSubjects = parseMultipleSubjects(bulkSubjectsRaw);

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
          facultyUserIds: visibleSelectedFaculty,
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

    if (
      !formScope.departmentId ||
      !formScope.batchId ||
      !formScope.yearId ||
      !formScope.sectionId
    ) {
      setError(
        "Please select Department, Batch, Year, and Section before creating a subject."
      );
      return;
    }

    const res = await fetch(`/api/org/${organizationId}/subjects`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sectionId: formScope.sectionId,
        semesterNumber: Number(semesterNumber),
        name,
        code,
        description,
        maxTeamSize: maxTeamSize ? Number(maxTeamSize) : null,
        facultyUserIds: visibleSelectedFaculty,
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
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">
              Subjects &amp; Faculty Assignment
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Add subjects per Department, Batch, Year, Section &amp; Semester
              with section-level customization and scoped faculty assignments.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <AcademicScopeSelectors
            mode="filter"
            includeDepartment
            sections={sections}
            value={filterScope}
            onChange={setFilterScope}
          />

          <StudioSelect
            aria-label="Filter by semester"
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
                {multiMode
                  ? "Add Subjects Across Sections, Years, Batches & Departments"
                  : "Add Subject to Section"}
              </h2>
              <p className="text-xs text-slate-500">
                {multiMode
                  ? "Filter by Department, Batch, or Year, check one or more sections across any cohort, and enter one subject per line or comma-separated."
                  : "Select Department, Batch, Year, and Section to add a subject for that exact class."}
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
                  if (selectedSectionIds.length === 0 && formScope.sectionId) {
                    setSelectedSectionIds([formScope.sectionId]);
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
            <div className="space-y-4">
              <AcademicScopeSelectors
                mode="form"
                includeDepartment
                required
                sections={sections}
                value={formScope}
                onChange={(next) => {
                  setFormScope(next);
                  const matchedYear = next.sectionId
                    ? sections.find((s) => s.id === next.sectionId)?.yearNumber
                    : next.yearId
                      ? sections.find((s) => s.yearId === next.yearId)?.yearNumber
                      : undefined;
                  if (matchedYear) {
                    const [first] = getDefaultSemesterPair(matchedYear);
                    setSemesterNumber(String(first));
                  }
                }}
              />

              <div className="grid gap-3 sm:grid-cols-3">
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
            </div>
          ) : (
            <div className="space-y-3">
              <div className="space-y-2 rounded-xl border border-line bg-bg-subtle/40 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-ink">
                    Filter Target Sections by Department / Batch / Year (
                    {selectedSectionIds.length} selected)
                  </span>
                  <div className="flex flex-wrap gap-1.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedSectionIds((prev) =>
                          Array.from(
                            new Set([
                              ...prev,
                              ...multiVisibleSections.map((s) => s.id),
                            ])
                          )
                        )
                      }
                      className="font-semibold text-accent hover:underline"
                    >
                      Select visible ({multiVisibleSections.length})
                    </button>
                    <span className="text-ink-muted">·</span>
                    <button
                      type="button"
                      onClick={() => {
                        const visibleSet = new Set(
                          multiVisibleSections.map((s) => s.id)
                        );
                        setSelectedSectionIds((prev) =>
                          prev.filter((id) => !visibleSet.has(id))
                        );
                      }}
                      className="text-ink-muted hover:text-ink"
                    >
                      Clear visible
                    </button>
                    {selectedSectionIds.length > 0 && (
                      <>
                        <span className="text-ink-muted">·</span>
                        <button
                          type="button"
                          onClick={() => setSelectedSectionIds([])}
                          className="text-ink-muted hover:text-ink"
                        >
                          Clear all
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <AcademicScopeSelectors
                    mode="filter"
                    includeDepartment
                    sections={sections}
                    value={multiFilterScope}
                    onChange={setMultiFilterScope}
                  />
                </div>

                <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto rounded-lg border border-line bg-bg-elev/70 p-2">
                  {multiVisibleSections.length === 0 ? (
                    <span className="text-xs text-ink-muted">
                      No sections match the active Department / Batch / Year filter.
                    </span>
                  ) : (
                    multiVisibleSections.map((s) => {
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
                    })
                  )}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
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
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium">
                    Subjects * (one per line or comma-separated; optional codes like CS201: Data Structures)
                  </label>
                  <textarea
                    required
                    rows={3}
                    value={bulkSubjectsRaw}
                    onChange={(e) => setBulkSubjectsRaw(e.target.value)}
                    placeholder={
                      "CS201: Data Structures\nCS202: Database Management Systems\nOperating Systems, Computer Networks"
                    }
                    className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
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

          {scopedFacultyOptions.length > 0 && (
            <div>
              <label className="block text-xs font-medium">
                Assign Faculty (defaults to you)
              </label>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {scopedFacultyOptions.map((f) => {
                  const selected = visibleSelectedFaculty.includes(f.id);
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
            disabled={sections.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />{" "}
            {multiMode
              ? `Add Subjects (${parseMultipleSubjects(bulkSubjectsRaw).length * selectedSectionIds.length})`
              : "Add Subject"}
          </button>
        </form>
      )}

      {visibleSubjects.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line bg-bg-elev/60 p-8 text-center text-sm text-ink-muted">
          No subjects match the current Department, Batch, Year, Section, or
          Semester filter.
        </div>
      ) : (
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
                        const srcSec = sections.find(
                          (sec) => sec.id === sub.sectionId
                        );
                        setCopySourceId(sub.id);
                        setCopyFilterScope({
                          departmentId: srcSec?.departmentId ?? "",
                          batchId: "",
                          yearId: "",
                          sectionId: "",
                        });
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
      )}

      {copySourceId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-base font-semibold">
              Copy Subject to Sections
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Filter by Department, Batch, and Year, then select sections to create
              independent copies.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <AcademicScopeSelectors
                mode="filter"
                includeDepartment
                sections={sections}
                value={copyFilterScope}
                onChange={setCopyFilterScope}
              />
            </div>
            <div className="mt-3 max-h-60 space-y-1.5 overflow-y-auto">
              {copyVisibleSections.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-500">
                  No other sections match this filter.
                </p>
              ) : (
                copyVisibleSections.map((s) => (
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
                ))
              )}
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
                disabled={copyTargets.length === 0}
                onClick={() => void handleCopy()}
                className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
              >
                Copy Subject ({copyTargets.length})
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
