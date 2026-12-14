"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Archive,
  BookMarked,
  Copy,
  Pencil,
  Plus,
  RotateCcw,
  Undo2,
} from "lucide-react";
import { AcademicScopeSelectors } from "@/components/academic-scope-selectors";
import { StudioSelect } from "@/components/ui/studio-select";
import { UndoBanner, useUndoStack } from "@/components/ui/undo-banner";
import {
  getDepartmentOptions,
  getEligibleFacultyForTargetSections,
  getRegulationOptions,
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
  maxTeamSize?: number | null;
  regulationId?: string;
  departmentId?: string;
  batchId?: string;
  yearId?: string;
  sectionId: string;
  semesterNumber: number;
  semesterLabel: string;
  sectionLabel: string;
  faculty: { id: string; name: string; username: string | null }[];
  counts: { contentItems: number; schedules: number; projects: number };
  archivedAt?: string | null;
  canEdit?: boolean;
}

interface FacultyOption {
  id: string;
  name: string;
  username: string | null;
  scopeType?: string;
  scopeId?: string | null;
  departmentIds?: string[];
  sectionIds?: string[];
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
  const regOptions = getRegulationOptions(sections);
  const deptOptions = getDepartmentOptions(sections);
  const defaultSection = defaultSectionId
    ? sections.find((s) => s.id === defaultSectionId)
    : sections[0];
  const initialSectionYear = defaultSection?.yearNumber ?? 1;
  const [defaultYearSem] = getDefaultSemesterPair(initialSectionYear);

  const [subjects, setSubjects] = useState(initialSubjects);
  const [showArchivedSubjects, setShowArchivedSubjects] = useState(false);
  const [filterScope, setFilterScope] = useState<AcademicScopeSelection>(() => {
    const matched = defaultSectionId
      ? sections.find((s) => s.id === defaultSectionId)
      : undefined;
    return {
      regulationId: matched?.regulationId ?? "",
      departmentId: matched?.departmentId ?? "",
      batchId: matched?.batchId ?? "",
      yearId: matched?.yearId ?? "",
      sectionId: matched?.id ?? "",
    };
  });
  const [filterSemester, setFilterSemester] = useState(defaultSemester);
  const [filterFacultyId, setFilterFacultyId] = useState("");

  const [formScope, setFormScope] = useState<AcademicScopeSelection>({
    regulationId:
      defaultSection?.regulationId ??
      (regOptions.length === 1 ? regOptions[0].id : ""),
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
      regulationId: regOptions.length === 1 ? regOptions[0].id : "",
      departmentId: deptOptions.length === 1 ? deptOptions[0].id : "",
      batchId: "",
      yearId: "",
      sectionId: "",
    });
  const [selectedSectionIds, setSelectedSectionIds] = useState<string[]>(
    defaultSection?.id ? [defaultSection.id] : []
  );
  const [perSectionFacultyMode, setPerSectionFacultyMode] = useState(false);
  const [perSectionFaculty, setPerSectionFaculty] = useState<
    Record<string, string[]>
  >({});

  const [bulkSubjectsRaw, setBulkSubjectsRaw] = useState("");
  const [semesterNumber, setSemesterNumber] = useState(
    defaultSemester || String(defaultYearSem)
  );
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [description, setDescription] = useState("");
  const [maxTeamSize, setMaxTeamSize] = useState("");
  const [selectedFaculty, setSelectedFaculty] = useState<string[]>([]);

  // Edit subject & reassign faculty modal state
  const [editingSubject, setEditingSubject] = useState<SubjectListItem | null>(
    null
  );
  const [editName, setEditName] = useState("");
  const [editCode, setEditCode] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editSemester, setEditSemester] = useState("1");
  const [editMaxTeamSize, setEditMaxTeamSize] = useState("");
  const [editFacultyIds, setEditFacultyIds] = useState<string[]>([]);
  const [savingEdit, setSavingEdit] = useState(false);

  const [copySourceId, setCopySourceId] = useState<string | null>(null);
  const [copyFilterScope, setCopyFilterScope] =
    useState<AcademicScopeSelection>({
      regulationId: "",
      departmentId: "",
      batchId: "",
      yearId: "",
      sectionId: "",
    });
  const [copyTargets, setCopyTargets] = useState<string[]>([]);
  const [copyFacultyIds, setCopyFacultyIds] = useState<string[]>([]);
  const [overrideCopyFaculty, setOverrideCopyFaculty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const canAnyEditSubject =
    canCreateSubject || subjects.some((s) => Boolean(s.canEdit));
  const undo = useUndoStack({
    enableShortcut: canAnyEditSubject,
    onError: (msg) => setError(msg),
  });

  const visibleSubjects = useMemo(
    () =>
      subjects.filter((s) => {
        if (!matchesAcademicScopeFilter(sections, s, filterScope)) {
          return false;
        }
        if (filterSemester && String(s.semesterNumber) !== filterSemester) {
          return false;
        }
        if (filterFacultyId === "__UNASSIGNED__") {
          if (s.faculty.length > 0) return false;
        } else if (
          filterFacultyId &&
          !s.faculty.some((f) => f.id === filterFacultyId)
        ) {
          return false;
        }
        return true;
      }),
    [subjects, sections, filterScope, filterSemester, filterFacultyId]
  );

  const multiVisibleSections = useMemo(
    () =>
      sections.filter((sec) =>
        matchesAcademicScopeFilter(
          sections,
          {
            regulationId: sec.regulationId,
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
              regulationId: sec.regulationId,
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

  const targetSectionIds = useMemo(
    () =>
      multiMode
        ? selectedSectionIds
        : formScope.sectionId
          ? [formScope.sectionId]
          : [],
    [multiMode, selectedSectionIds, formScope.sectionId]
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
    () =>
      getEligibleFacultyForTargetSections(
        facultyOptions,
        sections,
        targetSectionIds,
        targetDepartmentIds
      ),
    [facultyOptions, sections, targetSectionIds, targetDepartmentIds]
  );

  const editEligibleFaculty = useMemo(
    () =>
      editingSubject
        ? getEligibleFacultyForTargetSections(
            facultyOptions,
            sections,
            [editingSubject.sectionId],
            editingSubject.departmentId ? [editingSubject.departmentId] : []
          )
        : [],
    [editingSubject, facultyOptions, sections]
  );

  const copyEligibleFaculty = useMemo(
    () =>
      getEligibleFacultyForTargetSections(
        facultyOptions,
        sections,
        copyTargets,
        copyFilterScope.departmentId ? [copyFilterScope.departmentId] : []
      ),
    [facultyOptions, sections, copyTargets, copyFilterScope.departmentId]
  );

  const visibleSelectedFaculty = useMemo(() => {
    const allowed = new Set(scopedFacultyOptions.map((f) => f.id));
    return selectedFaculty.filter((id) => allowed.has(id));
  }, [scopedFacultyOptions, selectedFaculty]);

  async function patchSubject(
    subjectId: string,
    payload: Record<string, unknown>
  ) {
    const res = await fetch(
      `/api/org/${organizationId}/subjects/${subjectId}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }
    );
    const json = await res.json();
    if (!res.ok) {
      throw new Error(json.error || "Unable to update subject.");
    }
    return json;
  }

  async function refresh(includeArchived = showArchivedSubjects) {
    const res = await fetch(
      `/api/org/${organizationId}/subjects?includeArchived=${includeArchived}`
    );
    const json = await res.json();
    if (res.ok) {
      setSubjects(
        (json.subjects ?? []).map(
          (s: {
            id: string;
            name: string;
            code: string | null;
            description: string | null;
            maxTeamSize?: number | null;
            sectionId: string;
            semesterNumber: number;
            archivedAt?: string | null;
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
                    regulation: { id: string; name: string };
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
            maxTeamSize: s.maxTeamSize ?? null,
            regulationId: s.section.year.batch.department.regulation.id,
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
            archivedAt: s.archivedAt ?? null,
            canEdit: canCreateSubject,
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

      const assignments = perSectionFacultyMode
        ? targetSecIds.map((secId) => {
            const eligibleIds = new Set(
              getEligibleFacultyForTargetSections(
                facultyOptions,
                sections,
                [secId]
              ).map((f) => f.id)
            );
            const rawList = perSectionFaculty[secId] ?? visibleSelectedFaculty;
            return {
              sectionId: secId,
              facultyUserIds: rawList.filter((id) => eligibleIds.has(id)),
            };
          })
        : undefined;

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
          ...(assignments ? { assignments } : {}),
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
      setPerSectionFaculty({});
      setMessage(
        `Added ${json.createdCount ?? 0} subject${json.createdCount === 1 ? "" : "s"}${
          json.skippedCount ? ` (${json.skippedCount} skipped as duplicates)` : ""
        }.`
      );
      const createdIds = Array.isArray(json.subjects)
        ? (json.subjects as Array<{ id: string }>).map((s) => s.id)
        : [];
      if (createdIds.length > 0) {
        undo.pushUndo({
          label: `Added ${createdIds.length} subject${createdIds.length === 1 ? "" : "s"}`,
          undoLabel: "Undo Add",
          undo: async () => {
            await Promise.all(
              createdIds.map((id) => patchSubject(id, { archived: true }))
            );
            setMessage(
              `Undid adding ${createdIds.length} subject${createdIds.length === 1 ? "" : "s"}.`
            );
            await refresh();
          },
        });
      }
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
    if (json.subject?.id) {
      const createdId = json.subject.id as string;
      const createdName = json.subject.name as string;
      undo.pushUndo({
        label: `Added subject "${createdName}"`,
        undoLabel: "Undo Add",
        undo: async () => {
          await patchSubject(createdId, { archived: true });
          setMessage(`Undid adding subject "${createdName}".`);
          await refresh();
        },
      });
    }
    await refresh();
  }

  function openEditModal(sub: SubjectListItem) {
    setError(null);
    setMessage(null);
    setEditingSubject(sub);
    setEditName(sub.name);
    setEditCode(sub.code ?? "");
    setEditDescription(sub.description ?? "");
    setEditSemester(String(sub.semesterNumber));
    setEditMaxTeamSize(
      sub.maxTeamSize !== null && sub.maxTeamSize !== undefined
        ? String(sub.maxTeamSize)
        : ""
    );
    setEditFacultyIds(sub.faculty.map((f) => f.id));
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingSubject) return;
    setError(null);
    setMessage(null);
    setSavingEdit(true);
    try {
      const prevSnapshot = {
        name: editingSubject.name,
        code: editingSubject.code ?? "",
        description: editingSubject.description ?? "",
        semesterNumber: editingSubject.semesterNumber,
        maxTeamSize: editingSubject.maxTeamSize ?? null,
        facultyUserIds: editingSubject.faculty.map((f) => f.id),
      };
      const editedId = editingSubject.id;
      const eligibleIds = new Set(editEligibleFaculty.map((f) => f.id));
      const cleanFacultyIds = editFacultyIds.filter((id) => eligibleIds.has(id));
      const res = await fetch(
        `/api/org/${organizationId}/subjects/${editedId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: editName.trim(),
            code: editCode.trim(),
            description: editDescription.trim(),
            semesterNumber: Number(editSemester),
            maxTeamSize: editMaxTeamSize ? Number(editMaxTeamSize) : null,
            facultyUserIds: cleanFacultyIds,
          }),
        }
      );
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Unable to update subject.");
        return;
      }
      const nextName = editName.trim();
      setEditingSubject(null);
      setMessage(`Updated subject "${nextName}".`);
      undo.pushUndo({
        label: `Updated subject "${nextName}"`,
        undoLabel: "Undo Edit",
        undo: async () => {
          await patchSubject(editedId, prevSnapshot);
          setMessage(`Restored previous details for "${prevSnapshot.name}".`);
          await refresh();
        },
      });
      await refresh();
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleCopy() {
    if (!copySourceId || copyTargets.length === 0) return;
    setError(null);
    const eligibleIds = new Set(copyEligibleFaculty.map((f) => f.id));
    const cleanCopyFaculty = copyFacultyIds.filter((id) => eligibleIds.has(id));
    const res = await fetch(
      `/api/org/${organizationId}/subjects/${copySourceId}/copy`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetSectionIds: copyTargets,
          ...(overrideCopyFaculty ? { facultyUserIds: cleanCopyFaculty } : {}),
        }),
      }
    );
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Unable to copy subject.");
      return;
    }
    setCopySourceId(null);
    setCopyTargets([]);
    setCopyFacultyIds([]);
    setOverrideCopyFaculty(false);
    const copiedIds = Array.isArray(json.createdIds)
      ? (json.createdIds as string[])
      : [];
    setMessage(`Copied subject to ${copiedIds.length} sections.`);
    if (copiedIds.length > 0) {
      undo.pushUndo({
        label: `Copied subject to ${copiedIds.length} section${copiedIds.length === 1 ? "" : "s"}`,
        undoLabel: "Undo Copy",
        undo: async () => {
          await Promise.all(
            copiedIds.map((id) => patchSubject(id, { archived: true }))
          );
          setMessage(`Undid copying subject to ${copiedIds.length} section(s).`);
          await refresh();
        },
      });
    }
    await refresh();
  }

  async function handleArchive(sub: SubjectListItem, archived = true) {
    setError(null);
    try {
      await patchSubject(sub.id, { archived });
      if (archived) {
        setMessage(`Archived subject "${sub.name}".`);
        undo.pushUndo({
          label: `Archived subject "${sub.name}"`,
          undoLabel: "Undo Archive",
          undo: async () => {
            await patchSubject(sub.id, { archived: false });
            setMessage(`Restored subject "${sub.name}".`);
            await refresh();
          },
        });
      } else {
        setMessage(`Restored subject "${sub.name}".`);
        undo.pushUndo({
          label: `Restored subject "${sub.name}"`,
          undoLabel: "Undo Restore",
          undo: async () => {
            await patchSubject(sub.id, { archived: true });
            setMessage(`Re-archived subject "${sub.name}".`);
            await refresh();
          },
        });
      }
      await refresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to update subject."
      );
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
              Add subjects and assign different faculty across Regulations,
              Departments, Batches, Years, Sections &amp; Semesters.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {canAnyEditSubject && (
              <button
                type="button"
                disabled={undo.undoing || undo.undoCount === 0}
                onClick={() => void undo.triggerUndo()}
                title={
                  undo.latestEntry
                    ? `Undo: ${undo.latestEntry.label} (Ctrl+Z)`
                    : "No recent action to undo"
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/35 bg-amber-500/12 px-3 py-1.5 text-xs font-semibold text-amber-400 transition hover:bg-amber-500/20 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Undo2 className="h-3.5 w-3.5" />
                Undo
                {undo.undoCount > 0 ? ` (${undo.undoCount})` : ""}
              </button>
            )}
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
              <input
                type="checkbox"
                checked={showArchivedSubjects}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setShowArchivedSubjects(checked);
                  void refresh(checked);
                }}
                className="rounded border-slate-300"
              />
              Show archived subjects
            </label>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <AcademicScopeSelectors
            mode="filter"
            includeRegulation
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

          {facultyOptions.length > 0 && (
            <StudioSelect
              aria-label="Filter by faculty"
              value={filterFacultyId}
              onChange={(e) => setFilterFacultyId(e.target.value)}
              className="text-xs font-medium"
            >
              <option value="">All faculty</option>
              <option value="__UNASSIGNED__">Unassigned</option>
              {facultyOptions.map((f) => (
                <option key={f.id} value={f.id}>
                  Faculty: {f.name}
                </option>
              ))}
            </StudioSelect>
          )}
        </div>
      </div>

      {undo.bannerEntry && (
        <UndoBanner
          label={undo.bannerEntry.label}
          undoLabel={undo.bannerEntry.undoLabel ?? "Undo"}
          remainingCount={undo.undoCount}
          busy={undo.undoing}
          onUndo={() => void undo.triggerUndo(undo.bannerEntry!.id)}
          onDismiss={undo.dismissBanner}
        />
      )}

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
                  ? "Add Subjects Across Sections, Years, Batches, Departments & Regulations"
                  : "Add Subject to Section"}
              </h2>
              <p className="text-xs text-slate-500">
                {multiMode
                  ? "Filter by Regulation, Department, Batch, or Year, check one or more sections across any cohort, and assign shared or per-section faculty."
                  : "Select Regulation, Department, Batch, Year, and Section to add a subject and assign its faculty."}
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
                includeRegulation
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
                    Filter Target Sections by Regulation / Department / Batch / Year (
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
                    includeRegulation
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

          {(scopedFacultyOptions.length > 0 ||
            (multiMode && selectedSectionIds.length > 0)) && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="block text-xs font-medium">
                  Assign Faculty (defaults to you)
                </label>
                {multiMode && selectedSectionIds.length > 1 && (
                  <label className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted">
                    <input
                      type="checkbox"
                      checked={perSectionFacultyMode}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setPerSectionFacultyMode(checked);
                        if (checked) {
                          setPerSectionFaculty((prev) => {
                            const next = { ...prev };
                            for (const secId of selectedSectionIds) {
                              if (!next[secId]) {
                                const eligible = new Set(
                                  getEligibleFacultyForTargetSections(
                                    facultyOptions,
                                    sections,
                                    [secId]
                                  ).map((f) => f.id)
                                );
                                next[secId] = visibleSelectedFaculty.filter((id) =>
                                  eligible.has(id)
                                );
                              }
                            }
                            return next;
                          });
                        }
                      }}
                    />
                    Assign different faculty per section
                  </label>
                )}
              </div>

              {multiMode &&
              perSectionFacultyMode &&
              selectedSectionIds.length > 1 ? (
                <div className="space-y-2 rounded-xl border border-line bg-bg-subtle/40 p-3">
                  {selectedSectionIds.map((secId) => {
                    const sec = sections.find((s) => s.id === secId);
                    if (!sec) return null;
                    const secEligible = getEligibleFacultyForTargetSections(
                      facultyOptions,
                      sections,
                      [secId],
                      sec.departmentId ? [sec.departmentId] : []
                    );
                    const assigned = perSectionFaculty[secId] ?? [];
                    return (
                      <div
                        key={secId}
                        className="rounded-lg border border-line bg-bg-elev/80 p-2.5"
                      >
                        <p className="text-[11px] font-semibold text-ink">
                          {sec.label}
                        </p>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {secEligible.length === 0 ? (
                            <span className="text-[11px] text-ink-muted">
                              Defaults to you
                            </span>
                          ) : (
                            secEligible.map((f) => {
                              const isChecked = assigned.includes(f.id);
                              return (
                                <button
                                  key={f.id}
                                  type="button"
                                  onClick={() =>
                                    setPerSectionFaculty((prev) => {
                                      const current = prev[secId] ?? [];
                                      return {
                                        ...prev,
                                        [secId]: isChecked
                                          ? current.filter((id) => id !== f.id)
                                          : [...current, f.id],
                                      };
                                    })
                                  }
                                  className={`rounded-lg border px-2 py-0.5 text-[11px] ${
                                    isChecked
                                      ? "border-indigo-600 bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300"
                                      : "border-slate-200 dark:border-slate-700"
                                  }`}
                                >
                                  {f.name}
                                </button>
                              );
                            })
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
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
              )}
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
                    {sub.archivedAt && (
                      <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-400">
                        Archived
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    {sub.sectionLabel}
                  </p>
                </div>

                {(sub.canEdit ?? canCreateSubject) && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditModal(sub)}
                      title="Edit subject & assign faculty"
                      aria-label={`Edit ${sub.name}`}
                      className="rounded-lg border border-slate-200 p-1.5 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    {canCreateSubject && (
                      <button
                        type="button"
                        onClick={() => {
                          const srcSec = sections.find(
                            (sec) => sec.id === sub.sectionId
                          );
                          setCopySourceId(sub.id);
                          setCopyFilterScope({
                            regulationId: srcSec?.regulationId ?? "",
                            departmentId: srcSec?.departmentId ?? "",
                            batchId: "",
                            yearId: "",
                            sectionId: "",
                          });
                          setCopyTargets([]);
                          setCopyFacultyIds(sub.faculty.map((f) => f.id));
                          setOverrideCopyFaculty(false);
                        }}
                        title="Copy to other sections"
                        aria-label={`Copy ${sub.name}`}
                        className="rounded-lg border border-slate-200 p-1.5 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        void handleArchive(sub, !sub.archivedAt)
                      }
                      title={
                        sub.archivedAt ? "Restore subject" : "Archive subject"
                      }
                      aria-label={
                        sub.archivedAt
                          ? `Restore ${sub.name}`
                          : `Archive ${sub.name}`
                      }
                      className={`inline-flex items-center gap-1 rounded-lg border px-1.5 py-1.5 text-xs font-medium transition ${
                        sub.archivedAt
                          ? "border-emerald-500/35 bg-emerald-500/15 text-emerald-500 hover:bg-emerald-500/25"
                          : "border-slate-200 p-1.5 text-amber-600 hover:bg-amber-50 dark:border-slate-700"
                      }`}
                    >
                      {sub.archivedAt ? (
                        <>
                          <RotateCcw className="h-3.5 w-3.5" />
                          Restore
                        </>
                      ) : (
                        <Archive className="h-3.5 w-3.5" />
                      )}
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

      {editingSubject && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <form
            onSubmit={handleSaveEdit}
            className="w-full max-w-lg space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <div>
              <h3 className="text-base font-semibold">
                Edit Subject &amp; Faculty Assignment
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                {editingSubject.sectionLabel}
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium">
                  Subject Name *
                </label>
                <input
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium">
                  Subject Code
                </label>
                <input
                  value={editCode}
                  onChange={(e) => setEditCode(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm uppercase dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium">Semester *</label>
                <StudioSelect
                  required
                  value={editSemester}
                  onChange={(e) => setEditSemester(e.target.value)}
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
                  Project Team Max Size
                </label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={editMaxTeamSize}
                  onChange={(e) => setEditMaxTeamSize(e.target.value)}
                  placeholder="Default 4"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium">Description</label>
              <input
                value={editDescription}
                onChange={(e) => setEditDescription(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <div>
              <label className="block text-xs font-medium">
                Assigned Faculty for this Section
              </label>
              <div className="mt-1.5 flex max-h-36 flex-wrap gap-1.5 overflow-y-auto">
                {editEligibleFaculty.length === 0 ? (
                  <span className="text-xs text-slate-500">
                    No eligible faculty available in this section/department.
                  </span>
                ) : (
                  editEligibleFaculty.map((f) => {
                    const checked = editFacultyIds.includes(f.id);
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() =>
                          setEditFacultyIds((prev) =>
                            checked
                              ? prev.filter((id) => id !== f.id)
                              : [...prev, f.id]
                          )
                        }
                        className={`rounded-lg border px-2.5 py-1 text-xs ${
                          checked
                            ? "border-indigo-600 bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300"
                            : "border-slate-200 dark:border-slate-700"
                        }`}
                      >
                        {f.name}
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingSubject(null)}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
              >
                {savingEdit ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </form>
        </div>
      )}

      {copySourceId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-base font-semibold">
              Copy Subject to Sections
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Filter by Regulation, Department, Batch, and Year, then select sections
              to create independent copies.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <AcademicScopeSelectors
                mode="filter"
                includeRegulation
                includeDepartment
                sections={sections}
                value={copyFilterScope}
                onChange={setCopyFilterScope}
              />
            </div>
            <div className="mt-3 max-h-52 space-y-1.5 overflow-y-auto">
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

            {copyEligibleFaculty.length > 0 && (
              <div className="mt-3 space-y-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                <label className="inline-flex items-center gap-2 text-xs font-medium">
                  <input
                    type="checkbox"
                    checked={overrideCopyFaculty}
                    onChange={(e) => setOverrideCopyFaculty(e.target.checked)}
                  />
                  Assign different faculty for copied sections
                </label>
                {overrideCopyFaculty && (
                  <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
                    {copyEligibleFaculty.map((f) => {
                      const checked = copyFacultyIds.includes(f.id);
                      return (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() =>
                            setCopyFacultyIds((prev) =>
                              checked
                                ? prev.filter((id) => id !== f.id)
                                : [...prev, f.id]
                            )
                          }
                          className={`rounded-lg border px-2 py-0.5 text-[11px] ${
                            checked
                              ? "border-indigo-600 bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300"
                              : "border-slate-200 dark:border-slate-700"
                          }`}
                        >
                          {f.name}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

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
