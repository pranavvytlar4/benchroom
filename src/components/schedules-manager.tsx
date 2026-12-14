"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Calendar,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Loader2,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { AcademicScopeSelectors } from "@/components/academic-scope-selectors";
import { ScheduleDocumentViewer } from "@/components/schedule-document-preview";
import { ShareButton } from "@/components/share-button";
import { UploadedAt } from "@/components/uploaded-at";
import { UndoBanner, useUndoStack } from "@/components/ui/undo-banner";
import { FileDropzone } from "@/components/ui/file-dropzone";
import { SpotlightCard } from "@/components/ui/spotlight-card";
import { StudioSelect } from "@/components/ui/studio-select";
import { useStudioDialog } from "@/components/ui/studio-dialog";
import {
  getDepartmentOptions,
  getInitialFormAcademicScope,
  matchesAcademicScopeFilter,
  type AcademicScopeSelection,
  type SectionHierarchyOption,
} from "@/lib/academic-hierarchy";
import { triggerBrowserDownload, uploadOrgFile } from "@/lib/client-upload";
import { buildGoogleCalendarUrl } from "@/lib/ics";
import type {
  ScheduleDocumentMeta,
  ScheduleEntry,
} from "@/lib/schedule-document";
import {
  formatSemesterLabel,
  getDefaultSemesterPair,
  SEMESTER_OPTIONS,
} from "@/lib/semesters";
import { ALLOWED_EXTENSIONS_BY_UPLOAD_KIND } from "@/lib/upload-rules";

export type { ScheduleEntry } from "@/lib/schedule-document";

export interface ScheduleCardItem {
  id: string;
  type: "CLASS" | "EXAM" | "PROJECT";
  title: string;
  description: string | null;
  nodeLevel: "ORG" | "REGULATION" | "DEPARTMENT" | "BATCH" | "YEAR" | "SECTION";
  departmentId: string | null;
  batchId: string | null;
  yearId: string | null;
  sectionId: string | null;
  sectionLabel: string | null;
  subjectId: string | null;
  subjectName: string | null;
  semesterNumber: number | null;
  semesterLabel: string | null;
  entries: ScheduleEntry[];
  document:
    | (ScheduleDocumentMeta & {
        previewUrl: string;
        downloadUrl: string;
      })
    | null;
  createdByName: string;
  createdAt: string;
  updatedAt?: string;
  canEdit: boolean;
  canDelete: boolean;
}

interface DepartmentOption {
  id: string;
  code: string;
  name: string;
  label: string;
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
  sections: SectionHierarchyOption[];
  departments: DepartmentOption[];
  subjects: SubjectOption[];
  canManageSchedules: boolean;
  canTargetOrgScope: boolean;
  allowPublicShareLinks: boolean;
  maxUploadMb: number;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function SchedulesManager({
  organizationId,
  initialSchedules,
  sections,
  departments,
  subjects,
  canManageSchedules,
  canTargetOrgScope,
  allowPublicShareLinks,
  maxUploadMb,
}: SchedulesManagerProps) {
  const router = useRouter();
  const dialog = useStudioDialog();
  const [schedules, setSchedules] = useState(initialSchedules);

  const deptOptions = useMemo(
    () =>
      departments.length > 0
        ? departments
        : getDepartmentOptions(sections).map((d) => ({
            id: d.id,
            code: d.code,
            name: d.code,
            label: d.label,
          })),
    [departments, sections]
  );

  const [typeFilter, setTypeFilter] = useState<
    "ALL" | "CLASS" | "EXAM" | "PROJECT"
  >("ALL");
  const [semesterFilter, setSemesterFilter] = useState("");
  const [filterScope, setFilterScope] = useState<AcademicScopeSelection>({
    departmentId: "",
    batchId: "",
    yearId: "",
    sectionId: "",
  });

  // Create form state (faculty only)
  const initialFormScope = getInitialFormAcademicScope(sections, {
    requireExplicitSelection: false,
  });
  const initialSecObj = sections.find(
    (s) => s.id === initialFormScope.sectionId
  );
  const [initialSem] = getDefaultSemesterPair(initialSecObj?.yearNumber ?? 1);

  const [showForm, setShowForm] = useState(false);
  const [creating, setCreating] = useState(false);
  const [type, setType] = useState<"CLASS" | "EXAM" | "PROJECT">("CLASS");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [targetMode, setTargetMode] = useState<"SECTION" | "DEPARTMENT" | "ORG">(
    sections.length > 0
      ? "SECTION"
      : deptOptions.length > 0
        ? "DEPARTMENT"
        : "ORG"
  );
  const [formScope, setFormScope] = useState<AcademicScopeSelection>({
    departmentId:
      initialSecObj?.departmentId ??
      (deptOptions.length === 1 ? deptOptions[0].id : ""),
    batchId: initialFormScope.batchId,
    yearId: initialFormScope.yearId,
    sectionId: initialFormScope.sectionId,
  });
  const [formDepartmentId, setFormDepartmentId] = useState(
    deptOptions[0]?.id ?? ""
  );
  const [scheduleSemester, setScheduleSemester] = useState(
    initialSecObj?.id ? String(initialSem) : ""
  );
  const [subjectId, setSubjectId] = useState("");
  const [docFile, setDocFile] = useState<File | null>(null);
  const [entries, setEntries] = useState<ScheduleEntry[]>([]);

  // Edit modal state (faculty only)
  const [editing, setEditing] = useState<ScheduleCardItem | null>(null);
  const [editType, setEditType] = useState<"CLASS" | "EXAM" | "PROJECT">("CLASS");
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editTargetMode, setEditTargetMode] = useState<
    "SECTION" | "DEPARTMENT" | "ORG"
  >("SECTION");
  const [editScope, setEditScope] = useState<AcademicScopeSelection>({
    departmentId: "",
    batchId: "",
    yearId: "",
    sectionId: "",
  });
  const [editDepartmentId, setEditDepartmentId] = useState("");
  const [editSemester, setEditSemester] = useState("");
  const [editSubjectId, setEditSubjectId] = useState("");
  const [editEntries, setEditEntries] = useState<ScheduleEntry[]>([]);
  const [editFile, setEditFile] = useState<File | null>(null);
  const [removeEditDoc, setRemoveEditDoc] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);

  // Document viewer modal state (both faculty and student)
  const [previewing, setPreviewing] = useState<ScheduleCardItem | null>(null);
  const [busyDeleteId, setBusyDeleteId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const undo = useUndoStack({
    enableShortcut: canManageSchedules,
    onError: (msg) => setError(msg),
  });

  const visible = useMemo(
    () =>
      schedules.filter((s) => {
        if (typeFilter !== "ALL" && s.type !== typeFilter) return false;
        if (semesterFilter && String(s.semesterNumber ?? "") !== semesterFilter) {
          return false;
        }
        if (
          !matchesAcademicScopeFilter(
            sections,
            {
              departmentId: s.departmentId,
              batchId: s.batchId,
              yearId: s.yearId,
              sectionId: s.sectionId,
            },
            filterScope
          )
        ) {
          return false;
        }
        return true;
      }),
    [schedules, typeFilter, semesterFilter, sections, filterScope]
  );

  function buildScopeLabel(
    mode: "SECTION" | "DEPARTMENT" | "ORG",
    secId: string,
    deptId: string
  ): string | null {
    if (mode === "SECTION") {
      return sections.find((s) => s.id === secId)?.label ?? null;
    }
    if (mode === "DEPARTMENT") {
      const dept = deptOptions.find((d) => d.id === deptId);
      return dept ? `Department: ${dept.label}` : null;
    }
    return "Organization-wide";
  }

  function mapServerScheduleToCard(
    sch: {
      id: string;
      type: "CLASS" | "EXAM" | "PROJECT";
      title: string;
      description: string | null;
      nodeLevel: "ORG" | "REGULATION" | "DEPARTMENT" | "BATCH" | "YEAR" | "SECTION";
      departmentId: string | null;
      batchId: string | null;
      yearId: string | null;
      sectionId: string | null;
      subjectId: string | null;
      semesterNumber: number | null;
      semester?: { label: string } | null;
      department?: {
        id: string;
        code: string;
        name: string;
        regulation: { name: string };
      } | null;
      section?: {
        id: string;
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
              name: string;
              regulation: { name: string };
            };
          };
        };
      } | null;
      subject?: { id: string; name: string } | null;
      createdBy?: { name: string } | null;
      createdAt?: string;
      updatedAt?: string;
      entries?: ScheduleEntry[];
      document?:
        | (ScheduleDocumentMeta & {
            previewUrl: string;
            downloadUrl: string;
          })
        | null;
    },
    fallbackLabel: string | null
  ): ScheduleCardItem {
    const resolvedSectionLabel = sch.section
      ? `${sch.section.year.batch.department.regulation.name} → ${sch.section.year.batch.department.code} → ${sch.section.year.batch.name} → ${sch.section.year.label} → ${sch.section.name}`
      : sch.department
        ? `Department: ${sch.department.regulation.name} → ${sch.department.code} — ${sch.department.name}`
        : fallbackLabel;

    return {
      id: sch.id,
      type: sch.type,
      title: sch.title,
      description: sch.description ?? null,
      nodeLevel: sch.nodeLevel,
      departmentId:
        sch.departmentId ?? sch.section?.year.batch.department.id ?? null,
      batchId: sch.batchId ?? sch.section?.year.batch.id ?? null,
      yearId: sch.yearId ?? sch.section?.year.id ?? null,
      sectionId: sch.sectionId ?? null,
      sectionLabel: resolvedSectionLabel,
      subjectId: sch.subjectId ?? null,
      subjectName:
        sch.subject?.name ??
        subjects.find((s) => s.id === sch.subjectId)?.name ??
        null,
      semesterNumber: sch.semesterNumber ?? null,
      semesterLabel:
        sch.semester?.label ?? formatSemesterLabel(sch.semesterNumber),
      entries: Array.isArray(sch.entries) ? sch.entries : [],
      document: sch.document ?? null,
      createdByName: sch.createdBy?.name ?? "You",
      createdAt: sch.createdAt ?? new Date().toISOString(),
      updatedAt: sch.updatedAt,
      canEdit: canManageSchedules,
      canDelete: canManageSchedules,
    };
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (targetMode === "SECTION" && !formScope.sectionId) {
      setError("Select Department, Batch, Year, and Section for this schedule.");
      return;
    }
    if (targetMode === "DEPARTMENT" && !formDepartmentId) {
      setError("Select a Department for this schedule.");
      return;
    }

    const cleanedEntries = entries
      .filter((r) => r.title.trim())
      .map((r, i) => ({
        ...r,
        id: `entry-${i + 1}`,
        startIso: r.startIso
          ? new Date(r.startIso).toISOString()
          : new Date().toISOString(),
      }));

    if (!docFile && cleanedEntries.length === 0) {
      setError(
        "Upload a schedule document (PDF, DOCX, XLSX, PPT, or Image) or add at least one schedule row."
      );
      return;
    }

    setCreating(true);
    try {
      const nodeLevel =
        targetMode === "SECTION"
          ? "SECTION"
          : targetMode === "DEPARTMENT"
            ? "DEPARTMENT"
            : "ORG";
      const nodeId =
        targetMode === "SECTION"
          ? formScope.sectionId
          : targetMode === "DEPARTMENT"
            ? formDepartmentId
            : organizationId;

      let uploadedDoc: ScheduleDocumentMeta | null = null;
      if (docFile) {
        uploadedDoc = await uploadOrgFile({
          organizationId,
          contentType: "SCHEDULE_DOCUMENT",
          file: docFile,
          nodeLevel,
          nodeId,
        });
      }

      const res = await fetch(`/api/org/${organizationId}/schedules`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type,
          title,
          description,
          nodeLevel,
          nodeId,
          semesterNumber: scheduleSemester ? Number(scheduleSemester) : null,
          subjectId: targetMode === "SECTION" ? subjectId || null : null,
          visibility:
            targetMode === "ORG"
              ? "ORGANIZATION"
              : targetMode === "DEPARTMENT"
                ? "DEPARTMENT"
                : "SECTION",
          entries: cleanedEntries,
          document: uploadedDoc,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Unable to publish schedule.");
        return;
      }

      const card = mapServerScheduleToCard(
        json.schedule,
        buildScopeLabel(targetMode, formScope.sectionId, formDepartmentId)
      );
      setSchedules((prev) => [card, ...prev]);

      setTitle("");
      setDescription("");
      setDocFile(null);
      setEntries([]);
      setSubjectId("");
      setShowForm(false);
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to publish schedule."
      );
    } finally {
      setCreating(false);
    }
  }

  function openEditModal(sch: ScheduleCardItem) {
    setError(null);
    setEditing(sch);
    setEditType(sch.type);
    setEditTitle(sch.title);
    setEditDescription(sch.description ?? "");
    const mode =
      sch.sectionId
        ? "SECTION"
        : sch.departmentId
          ? "DEPARTMENT"
          : "ORG";
    setEditTargetMode(mode);
    setEditScope({
      departmentId: sch.departmentId ?? "",
      batchId: sch.batchId ?? "",
      yearId: sch.yearId ?? "",
      sectionId: sch.sectionId ?? "",
    });
    setEditDepartmentId(sch.departmentId ?? deptOptions[0]?.id ?? "");
    setEditSemester(sch.semesterNumber ? String(sch.semesterNumber) : "");
    setEditSubjectId(sch.subjectId ?? "");
    setEditEntries(sch.entries);
    setEditFile(null);
    setRemoveEditDoc(false);
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setError(null);

    if (editTargetMode === "SECTION" && !editScope.sectionId) {
      setError("Select Department, Batch, Year, and Section.");
      return;
    }
    if (editTargetMode === "DEPARTMENT" && !editDepartmentId) {
      setError("Select a Department.");
      return;
    }

    const cleanedEntries = editEntries
      .filter((r) => r.title.trim())
      .map((r, i) => ({
        ...r,
        id: r.id || `entry-${i + 1}`,
        startIso: r.startIso
          ? new Date(r.startIso).toISOString()
          : new Date().toISOString(),
      }));

    const hasRemainingDoc =
      Boolean(editFile) || (Boolean(editing.document) && !removeEditDoc);
    if (!hasRemainingDoc && cleanedEntries.length === 0) {
      setError(
        "Keep or upload a schedule document, or keep at least one schedule row."
      );
      return;
    }

    setSavingEdit(true);
    try {
      const nodeLevel =
        editTargetMode === "SECTION"
          ? "SECTION"
          : editTargetMode === "DEPARTMENT"
            ? "DEPARTMENT"
            : "ORG";
      const nodeId =
        editTargetMode === "SECTION"
          ? editScope.sectionId
          : editTargetMode === "DEPARTMENT"
            ? editDepartmentId
            : organizationId;

      let uploadedDoc: ScheduleDocumentMeta | undefined;
      if (editFile) {
        uploadedDoc = await uploadOrgFile({
          organizationId,
          contentType: "SCHEDULE_DOCUMENT",
          file: editFile,
          nodeLevel,
          nodeId,
        });
      }

      const res = await fetch(`/api/schedules/${editing.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: editType,
          title: editTitle,
          description: editDescription,
          nodeLevel,
          nodeId,
          semesterNumber: editSemester ? Number(editSemester) : null,
          subjectId: editTargetMode === "SECTION" ? editSubjectId || null : null,
          visibility:
            editTargetMode === "ORG"
              ? "ORGANIZATION"
              : editTargetMode === "DEPARTMENT"
                ? "DEPARTMENT"
                : "SECTION",
          entries: cleanedEntries,
          ...(uploadedDoc ? { document: uploadedDoc } : {}),
          ...(removeEditDoc && !uploadedDoc ? { removeDocument: true } : {}),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Unable to update schedule.");
        return;
      }

      const updatedCard = mapServerScheduleToCard(
        json.schedule,
        buildScopeLabel(editTargetMode, editScope.sectionId, editDepartmentId)
      );
      setSchedules((prev) =>
        prev.map((item) => (item.id === editing.id ? updatedCard : item))
      );
      setEditing(null);
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to save schedule changes."
      );
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleDelete(sch: ScheduleCardItem) {
    const confirmed = await dialog.confirm({
      title: `Delete "${sch.title}"?`,
      description:
        "This schedule and its attached document will be removed for faculty and students.",
      confirmLabel: "Delete Schedule",
      danger: true,
    });
    if (!confirmed) return;

    setBusyDeleteId(sch.id);
    setError(null);
    try {
      const res = await fetch(`/api/schedules/${sch.id}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Unable to delete schedule.");
        return;
      }
      setSchedules((prev) => prev.filter((item) => item.id !== sch.id));
      undo.pushUndo({
        label: `Removed schedule "${sch.title}"`,
        undoLabel: "Undo Delete",
        undo: async () => {
          const restoreRes = await fetch(`/api/schedules/${sch.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ archived: false }),
          });
          const restoreJson = await restoreRes.json();
          if (!restoreRes.ok) {
            throw new Error(restoreJson.error || "Unable to restore schedule.");
          }
          setSchedules((prev) =>
            prev.some((item) => item.id === sch.id) ? prev : [sch, ...prev]
          );
          router.refresh();
        },
      });
      router.refresh();
    } finally {
      setBusyDeleteId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">
            Schedule
          </h1>
          <p className="text-sm text-ink-muted">
            {canManageSchedules
              ? "Upload, edit, and delete class timetables, exam schedules, and schedule documents by Department, Batch, Year & Section."
              : "View and download schedules and timetable documents posted by faculty (view-only for students)."}
          </p>
        </div>

        {canManageSchedules && (
          <button
            type="button"
            onClick={() => {
              setError(null);
              setShowForm((v) => !v);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-accent-ink shadow-[0_8px_24px_-8px_var(--glow)] transition hover:brightness-110"
          >
            <Plus className="h-4 w-4" />
            {showForm ? "Cancel" : "Add Schedule"}
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-400">
          {error}
        </div>
      )}

      {canManageSchedules && undo.bannerEntry && (
        <UndoBanner
          label={undo.bannerEntry.label}
          undoLabel={undo.bannerEntry.undoLabel ?? "Undo"}
          remainingCount={undo.undoCount}
          busy={undo.undoing}
          onUndo={() => void undo.triggerUndo(undo.bannerEntry!.id)}
          onDismiss={undo.dismissBanner}
        />
      )}

      {showForm && canManageSchedules && (
        <SpotlightCard className="p-5 sm:p-6">
          <form onSubmit={handleCreate} className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
              <div>
                <h2 className="text-base font-semibold text-ink">
                  Add Schedule &amp; Document
                </h2>
                <p className="text-xs text-ink-muted">
                  Attach a PDF/DOCX/XLSX/Image schedule file, add structured rows, or both.
                </p>
              </div>
              <div className="inline-flex rounded-xl border border-line bg-bg-subtle p-1 text-xs">
                <button
                  type="button"
                  disabled={sections.length === 0}
                  onClick={() => setTargetMode("SECTION")}
                  className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                    targetMode === "SECTION"
                      ? "bg-accent text-accent-ink"
                      : "text-ink-muted hover:text-ink"
                  }`}
                >
                  Section
                </button>
                <button
                  type="button"
                  disabled={deptOptions.length === 0}
                  onClick={() => setTargetMode("DEPARTMENT")}
                  className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                    targetMode === "DEPARTMENT"
                      ? "bg-accent text-accent-ink"
                      : "text-ink-muted hover:text-ink"
                  }`}
                >
                  Department
                </button>
                {canTargetOrgScope && (
                  <button
                    type="button"
                    onClick={() => setTargetMode("ORG")}
                    className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                      targetMode === "ORG"
                        ? "bg-accent text-accent-ink"
                        : "text-ink-muted hover:text-ink"
                    }`}
                  >
                    Whole Org
                  </button>
                )}
              </div>
            </div>

            {targetMode === "SECTION" && (
              <AcademicScopeSelectors
                mode="form"
                includeDepartment
                required
                sections={sections}
                value={formScope}
                disabled={creating}
                onChange={(next) => {
                  setFormScope(next);
                  const sec = next.sectionId
                    ? sections.find((s) => s.id === next.sectionId)
                    : undefined;
                  if (sec?.yearNumber) {
                    const [first] = getDefaultSemesterPair(sec.yearNumber);
                    setScheduleSemester(String(first));
                  }
                }}
              />
            )}

            {targetMode === "DEPARTMENT" && (
              <div>
                <label className="block text-xs font-medium text-ink-muted">
                  Target Department *
                </label>
                <StudioSelect
                  required
                  value={formDepartmentId}
                  onChange={(e) => setFormDepartmentId(e.target.value)}
                  disabled={creating}
                  className="mt-1.5 w-full text-xs"
                >
                  {deptOptions.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.label}
                    </option>
                  ))}
                </StudioSelect>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-medium text-ink-muted">
                  Schedule Type
                </label>
                <StudioSelect
                  value={type}
                  onChange={(e) =>
                    setType(e.target.value as "CLASS" | "EXAM" | "PROJECT")
                  }
                  disabled={creating}
                  className="mt-1 w-full text-xs"
                >
                  <option value="CLASS">Class Timetable</option>
                  <option value="EXAM">Exam Schedule</option>
                  <option value="PROJECT">Project Milestones</option>
                </StudioSelect>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-ink-muted">
                  Title *
                </label>
                <input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. CSE 2nd Year Mid-1 Exam Timetable"
                  className="mt-1 w-full rounded-xl border border-line bg-bg-subtle px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-medium text-ink-muted">
                  Semester
                </label>
                <StudioSelect
                  value={scheduleSemester}
                  onChange={(e) => setScheduleSemester(e.target.value)}
                  disabled={creating}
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
                <label className="block text-xs font-medium text-ink-muted">
                  Subject (Optional)
                </label>
                <StudioSelect
                  value={subjectId}
                  disabled={creating || targetMode !== "SECTION"}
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
                  <option value="">None / General</option>
                  {subjects
                    .filter(
                      (s) =>
                        (!formScope.sectionId ||
                          s.sectionId === formScope.sectionId) &&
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
                <label className="block text-xs font-medium text-ink-muted">
                  Notes (Optional)
                </label>
                <input
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Effective from Monday..."
                  className="mt-1 w-full rounded-xl border border-line bg-bg-subtle px-3 py-2 text-xs text-ink focus:border-accent focus:outline-none"
                />
              </div>
            </div>

            <FileDropzone
              file={docFile}
              onFileSelect={setDocFile}
              allowedExtensions={
                ALLOWED_EXTENSIONS_BY_UPLOAD_KIND.SCHEDULE_DOCUMENT
              }
              maxUploadMb={maxUploadMb}
              disabled={creating}
              label="Schedule Document (PDF, DOCX, XLSX, PPT, Image)"
            />

            <div className="space-y-2 rounded-xl border border-line bg-bg/40 p-3.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-ink">
                  Timetable / Exam Rows (Optional if attaching document)
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setEntries((prev) => [
                      ...prev,
                      {
                        title: "",
                        day: "Monday",
                        period: "9:00 - 10:00",
                        room: "",
                        startIso: new Date().toISOString().slice(0, 16),
                      },
                    ])
                  }
                  className="text-xs font-semibold text-accent hover:underline"
                >
                  + Add Row
                </button>
              </div>

              {entries.map((row, idx) => (
                <div
                  key={idx}
                  className="grid gap-2 rounded-xl border border-line bg-bg-subtle/40 p-2.5 sm:grid-cols-6"
                >
                  <input
                    value={row.title}
                    onChange={(e) =>
                      setEntries((prev) =>
                        prev.map((r, i) =>
                          i === idx ? { ...r, title: e.target.value } : r
                        )
                      )
                    }
                    placeholder={
                      type === "CLASS"
                        ? "Subject / Slot"
                        : type === "EXAM"
                          ? "Exam Name"
                          : "Milestone"
                    }
                    className="rounded-lg border border-line bg-bg-elev px-2.5 py-1.5 text-xs text-ink sm:col-span-2"
                  />
                  <input
                    value={row.day ?? ""}
                    onChange={(e) =>
                      setEntries((prev) =>
                        prev.map((r, i) =>
                          i === idx ? { ...r, day: e.target.value } : r
                        )
                      )
                    }
                    placeholder="Day (Mon)"
                    className="rounded-lg border border-line bg-bg-elev px-2.5 py-1.5 text-xs text-ink"
                  />
                  <input
                    value={row.period ?? ""}
                    onChange={(e) =>
                      setEntries((prev) =>
                        prev.map((r, i) =>
                          i === idx ? { ...r, period: e.target.value } : r
                        )
                      )
                    }
                    placeholder="Time / Period"
                    className="rounded-lg border border-line bg-bg-elev px-2.5 py-1.5 text-xs text-ink"
                  />
                  <input
                    value={row.room ?? ""}
                    onChange={(e) =>
                      setEntries((prev) =>
                        prev.map((r, i) =>
                          i === idx ? { ...r, room: e.target.value } : r
                        )
                      )
                    }
                    placeholder="Room"
                    className="rounded-lg border border-line bg-bg-elev px-2.5 py-1.5 text-xs text-ink"
                  />
                  <div className="flex items-center gap-1">
                    <input
                      type="datetime-local"
                      value={(row.startIso ?? "").slice(0, 16)}
                      onChange={(e) =>
                        setEntries((prev) =>
                          prev.map((r, i) =>
                            i === idx ? { ...r, startIso: e.target.value } : r
                          )
                        )
                      }
                      className="w-full rounded-lg border border-line bg-bg-elev px-2 py-1.5 text-[11px] text-ink"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setEntries((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="rounded p-1 text-rose-400 hover:bg-rose-500/15"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={creating}
                className="inline-flex items-center gap-2 rounded-xl bg-accent px-5 py-2 text-xs font-semibold text-accent-ink transition hover:brightness-110 disabled:opacity-50"
              >
                {creating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Publish Schedule</span>
              </button>
            </div>
          </form>
        </SpotlightCard>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="flex w-fit rounded-xl border border-line bg-bg-elev p-1">
          {(["ALL", "CLASS", "EXAM", "PROJECT"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTypeFilter(t)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                typeFilter === t
                  ? "bg-accent text-accent-ink"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        <AcademicScopeSelectors
          mode="filter"
          includeDepartment
          sections={sections}
          value={filterScope}
          onChange={setFilterScope}
        />

        <StudioSelect
          aria-label="Filter by semester"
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

      {/* Schedules List */}
      {visible.length === 0 ? (
        <SpotlightCard className="p-8 text-center text-sm text-ink-muted">
          No schedules posted for the active filter yet.
        </SpotlightCard>
      ) : (
        <div className="space-y-4">
          {visible.map((sch) => (
            <SpotlightCard key={sch.id} className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Calendar className="h-4 w-4 text-emerald-400" />
                    <Link
                      href={`/schedules/${sch.id}`}
                      className="text-base font-bold text-ink transition hover:text-accent"
                    >
                      {sch.title}
                    </Link>
                    <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-400">
                      {sch.type}
                    </span>
                    {sch.semesterLabel && (
                      <span className="rounded-md bg-cyan-500/15 px-2 py-0.5 text-[11px] font-semibold text-cyan-400">
                        {sch.semesterLabel}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-ink-muted">
                    {sch.sectionLabel || "Organization-wide"}
                    {sch.subjectName ? ` · ${sch.subjectName}` : ""} · by{" "}
                    {sch.createdByName}{" "}
                    <UploadedAt value={sch.createdAt} prefix="· Posted" />
                  </p>
                  {sch.description && (
                    <p className="mt-1.5 text-xs text-ink-muted">
                      {sch.description}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {sch.entries.length > 0 && (
                    <a
                      href={`/api/schedules/${sch.id}/ics`}
                      className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1.5 text-xs font-medium text-ink transition hover:bg-bg-subtle"
                    >
                      <Download className="h-3.5 w-3.5" /> .ics
                    </a>
                  )}
                  <ShareButton
                    organizationId={organizationId}
                    targetType="SCHEDULE"
                    targetId={sch.id}
                    permanentPath={`/schedules/${sch.id}`}
                    allowPublicShareLinks={allowPublicShareLinks}
                    compact
                  />
                  {sch.canEdit && (
                    <button
                      type="button"
                      onClick={() => openEditModal(sch)}
                      className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1.5 text-xs font-medium text-ink transition hover:border-accent/50 hover:bg-bg-subtle"
                    >
                      <Pencil className="h-3.5 w-3.5" /> Edit
                    </button>
                  )}
                  {sch.canDelete && (
                    <button
                      type="button"
                      disabled={busyDeleteId === sch.id}
                      onClick={() => void handleDelete(sch)}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1.5 text-xs font-medium text-rose-400 transition hover:bg-rose-500/20 disabled:opacity-50"
                    >
                      {busyDeleteId === sch.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                      Delete
                    </button>
                  )}
                </div>
              </div>

              {sch.document && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-bg-subtle/60 px-4 py-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent/15 text-accent">
                      <FileText className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-mono text-xs font-semibold text-ink">
                        {sch.document.fileName}
                      </p>
                      <p className="text-[11px] text-ink-muted">
                        Schedule Document ·{" "}
                        {formatFileSize(sch.document.fileSizeBytes)}{" "}
                        <UploadedAt
                          value={
                            sch.document.uploadedAt ??
                            sch.updatedAt ??
                            sch.createdAt
                          }
                          prefix="· Uploaded"
                        />
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPreviewing(sch)}
                      className="inline-flex items-center gap-1 rounded-lg border border-line bg-bg-elev px-2.5 py-1.5 text-xs font-medium text-ink transition hover:border-accent/50"
                    >
                      <Eye className="h-3.5 w-3.5" /> View
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        triggerBrowserDownload(
                          sch.document!.downloadUrl,
                          sch.document!.fileName,
                          true
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-accent px-2.5 py-1.5 text-xs font-semibold text-accent-ink transition hover:brightness-110"
                    >
                      <Download className="h-3.5 w-3.5" /> Download
                    </button>
                  </div>
                </div>
              )}

              {sch.entries.length > 0 && (
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-line text-ink-muted">
                        <th className="py-2 pr-3">Title / Subject</th>
                        <th className="py-2 pr-3">Day / Note</th>
                        <th className="py-2 pr-3">Period / Time</th>
                        <th className="py-2 pr-3">Room / Venue</th>
                        <th className="py-2 text-right">Google Calendar</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {sch.entries.map((entry, idx) => (
                        <tr key={entry.id ?? idx}>
                          <td className="py-2 pr-3 font-medium text-ink">
                            {entry.title}
                          </td>
                          <td className="py-2 pr-3 text-ink-muted">
                            {entry.day || "—"}
                          </td>
                          <td className="py-2 pr-3 text-ink-muted">
                            {entry.period ||
                              (entry.startIso
                                ? new Date(entry.startIso).toLocaleString()
                                : "—")}
                          </td>
                          <td className="py-2 pr-3 text-ink-muted">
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
                                className="inline-flex items-center gap-1 text-accent hover:underline"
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
            </SpotlightCard>
          ))}
        </div>
      )}

      {/* Document Preview Modal */}
      {previewing && previewing.document && (
        <div
          onClick={() => setPreviewing(null)}
          className="fixed inset-0 z-[110] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-line-strong bg-bg-elev p-5 text-ink shadow-[0_24px_70px_-14px_rgba(0,0,0,0.85)]"
          >
            <div className="mb-3 flex items-center justify-between gap-2 border-b border-line pb-3">
              <div>
                <h3 className="text-base font-semibold text-ink">
                  {previewing.title}
                </h3>
                <p className="text-xs text-ink-muted">
                  {previewing.sectionLabel || "Organization-wide"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewing(null)}
                className="rounded-lg p-1.5 text-ink-muted hover:bg-bg-subtle hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="overflow-y-auto">
              <ScheduleDocumentViewer
                scheduleId={previewing.id}
                title={previewing.title}
                fileName={previewing.document.fileName}
                mimeType={previewing.document.mimeType}
                previewUrl={previewing.document.previewUrl}
                downloadUrl={previewing.document.downloadUrl}
              />
            </div>
          </div>
        </div>
      )}

      {/* Edit Schedule Modal */}
      {editing && canManageSchedules && (
        <div
          onClick={() => setEditing(null)}
          className="fixed inset-0 z-[110] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-line-strong bg-bg-elev text-ink shadow-[0_24px_70px_-14px_rgba(0,0,0,0.85)]"
          >
            <div className="flex items-center justify-between gap-2 border-b border-line px-6 py-4">
              <h3 className="text-base font-semibold text-ink">Edit Schedule</h3>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded-lg p-1.5 text-ink-muted hover:bg-bg-subtle hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={handleSaveEdit}
              className="space-y-4 overflow-y-auto px-6 py-5"
            >
              <div className="inline-flex rounded-xl border border-line bg-bg-subtle p-1 text-xs">
                <button
                  type="button"
                  disabled={sections.length === 0}
                  onClick={() => setEditTargetMode("SECTION")}
                  className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                    editTargetMode === "SECTION"
                      ? "bg-accent text-accent-ink"
                      : "text-ink-muted hover:text-ink"
                  }`}
                >
                  Section
                </button>
                <button
                  type="button"
                  disabled={deptOptions.length === 0}
                  onClick={() => setEditTargetMode("DEPARTMENT")}
                  className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                    editTargetMode === "DEPARTMENT"
                      ? "bg-accent text-accent-ink"
                      : "text-ink-muted hover:text-ink"
                  }`}
                >
                  Department
                </button>
                {canTargetOrgScope && (
                  <button
                    type="button"
                    onClick={() => setEditTargetMode("ORG")}
                    className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                      editTargetMode === "ORG"
                        ? "bg-accent text-accent-ink"
                        : "text-ink-muted hover:text-ink"
                    }`}
                  >
                    Whole Org
                  </button>
                )}
              </div>

              {editTargetMode === "SECTION" && (
                <AcademicScopeSelectors
                  mode="form"
                  includeDepartment
                  required
                  sections={sections}
                  value={editScope}
                  disabled={savingEdit}
                  onChange={setEditScope}
                />
              )}

              {editTargetMode === "DEPARTMENT" && (
                <StudioSelect
                  required
                  value={editDepartmentId}
                  onChange={(e) => setEditDepartmentId(e.target.value)}
                  disabled={savingEdit}
                  className="w-full text-xs"
                >
                  {deptOptions.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.label}
                    </option>
                  ))}
                </StudioSelect>
              )}

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-medium text-ink-muted">
                    Type
                  </label>
                  <StudioSelect
                    value={editType}
                    onChange={(e) =>
                      setEditType(e.target.value as "CLASS" | "EXAM" | "PROJECT")
                    }
                    className="mt-1 w-full text-xs"
                  >
                    <option value="CLASS">Class Timetable</option>
                    <option value="EXAM">Exam Schedule</option>
                    <option value="PROJECT">Project Milestones</option>
                  </StudioSelect>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-ink-muted">
                    Title *
                  </label>
                  <input
                    required
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-line bg-bg-subtle px-3 py-2 text-sm text-ink"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-medium text-ink-muted">
                    Semester
                  </label>
                  <StudioSelect
                    value={editSemester}
                    onChange={(e) => setEditSemester(e.target.value)}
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
                  <label className="block text-xs font-medium text-ink-muted">
                    Subject
                  </label>
                  <StudioSelect
                    value={editSubjectId}
                    disabled={editTargetMode !== "SECTION"}
                    onChange={(e) => setEditSubjectId(e.target.value)}
                    className="mt-1 w-full text-xs"
                  >
                    <option value="">None / General</option>
                    {subjects
                      .filter(
                        (s) =>
                          (!editScope.sectionId ||
                            s.sectionId === editScope.sectionId) &&
                          (!editSemester ||
                            String(s.semesterNumber) === editSemester)
                      )
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} (Sem {s.semesterNumber})
                        </option>
                      ))}
                  </StudioSelect>
                </div>
                <div>
                  <label className="block text-xs font-medium text-ink-muted">
                    Notes
                  </label>
                  <input
                    value={editDescription}
                    onChange={(e) => setEditDescription(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-line bg-bg-subtle px-3 py-2 text-xs text-ink"
                  />
                </div>
              </div>

              {editing.document && !removeEditDoc && !editFile && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-bg-subtle/60 px-3.5 py-2.5 text-xs">
                  <span className="font-mono text-ink">
                    Current document: {editing.document.fileName} (
                    {formatFileSize(editing.document.fileSizeBytes)})
                  </span>
                  <button
                    type="button"
                    onClick={() => setRemoveEditDoc(true)}
                    className="text-rose-400 hover:underline"
                  >
                    Remove current document
                  </button>
                </div>
              )}

              {removeEditDoc && !editFile && (
                <div className="flex items-center justify-between rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-300">
                  <span>Current document will be removed when saved.</span>
                  <button
                    type="button"
                    onClick={() => setRemoveEditDoc(false)}
                    className="font-semibold underline"
                  >
                    Keep it
                  </button>
                </div>
              )}

              <FileDropzone
                file={editFile}
                onFileSelect={(f) => {
                  setEditFile(f);
                  if (f) setRemoveEditDoc(false);
                }}
                allowedExtensions={
                  ALLOWED_EXTENSIONS_BY_UPLOAD_KIND.SCHEDULE_DOCUMENT
                }
                maxUploadMb={maxUploadMb}
                disabled={savingEdit}
                label={
                  editing.document
                    ? "Replace Schedule Document (Optional)"
                    : "Attach Schedule Document (Optional)"
                }
              />

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-ink">
                    Schedule Rows (Optional)
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setEditEntries((prev) => [
                        ...prev,
                        {
                          title: "",
                          day: "Monday",
                          period: "9:00 - 10:00",
                          room: "",
                          startIso: new Date().toISOString().slice(0, 16),
                        },
                      ])
                    }
                    className="text-xs font-semibold text-accent hover:underline"
                  >
                    + Add Row
                  </button>
                </div>

                {editEntries.map((row, idx) => (
                  <div
                    key={idx}
                    className="grid gap-2 rounded-xl border border-line bg-bg-subtle/40 p-2.5 sm:grid-cols-6"
                  >
                    <input
                      value={row.title}
                      onChange={(e) =>
                        setEditEntries((prev) =>
                          prev.map((r, i) =>
                            i === idx ? { ...r, title: e.target.value } : r
                          )
                        )
                      }
                      placeholder="Subject / Event"
                      className="rounded-lg border border-line bg-bg-elev px-2.5 py-1.5 text-xs text-ink sm:col-span-2"
                    />
                    <input
                      value={row.day ?? ""}
                      onChange={(e) =>
                        setEditEntries((prev) =>
                          prev.map((r, i) =>
                            i === idx ? { ...r, day: e.target.value } : r
                          )
                        )
                      }
                      placeholder="Day"
                      className="rounded-lg border border-line bg-bg-elev px-2.5 py-1.5 text-xs text-ink"
                    />
                    <input
                      value={row.period ?? ""}
                      onChange={(e) =>
                        setEditEntries((prev) =>
                          prev.map((r, i) =>
                            i === idx ? { ...r, period: e.target.value } : r
                          )
                        )
                      }
                      placeholder="Time"
                      className="rounded-lg border border-line bg-bg-elev px-2.5 py-1.5 text-xs text-ink"
                    />
                    <input
                      value={row.room ?? ""}
                      onChange={(e) =>
                        setEditEntries((prev) =>
                          prev.map((r, i) =>
                            i === idx ? { ...r, room: e.target.value } : r
                          )
                        )
                      }
                      placeholder="Room"
                      className="rounded-lg border border-line bg-bg-elev px-2.5 py-1.5 text-xs text-ink"
                    />
                    <div className="flex items-center gap-1">
                      <input
                        type="datetime-local"
                        value={(row.startIso ?? "").slice(0, 16)}
                        onChange={(e) =>
                          setEditEntries((prev) =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, startIso: e.target.value } : r
                            )
                          )
                        }
                        className="w-full rounded-lg border border-line bg-bg-elev px-2 py-1.5 text-[11px] text-ink"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setEditEntries((prev) =>
                            prev.filter((_, i) => i !== idx)
                          )
                        }
                        className="rounded p-1 text-rose-400 hover:bg-rose-500/15"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex justify-end gap-2 border-t border-line pt-4">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="rounded-xl border border-line px-4 py-2 text-xs font-medium text-ink"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-accent-ink disabled:opacity-50"
                >
                  {savingEdit && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  )}
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
