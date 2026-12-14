"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Eye,
  Flag,
  LayoutGrid,
  List,
  Loader2,
  Pencil,
  Presentation,
  Search,
  Upload,
  Users,
  X,
} from "lucide-react";
import { AcademicScopeSelectors } from "@/components/academic-scope-selectors";
import { ShareButton } from "@/components/share-button";
import { UploadedAt } from "@/components/uploaded-at";
import {
  SubmissionReportModal,
  type SubmissionReportItem,
} from "@/components/submission-report-modal";
import { SubmissionRosterPanel } from "@/components/submission-roster-panel";
import { FileDropzone } from "@/components/ui/file-dropzone";
import { SpotlightCard } from "@/components/ui/spotlight-card";
import { StudioSelect } from "@/components/ui/studio-select";
import {
  getInitialFormAcademicScope,
  matchesAcademicScopeFilter,
  type AcademicScopeSelection,
  type SectionHierarchyOption,
} from "@/lib/academic-hierarchy";
import {
  triggerBrowserDownload,
  uploadOrgFile,
} from "@/lib/client-upload";
import {
  formatSemesterLabel,
  getDefaultSemesterPair,
  SEMESTER_OPTIONS,
} from "@/lib/semesters";
import type { SectionStudentRosterEntry } from "@/lib/submission-roster";
import { ALLOWED_EXTENSIONS_BY_TYPE } from "@/lib/upload-rules";

export interface PptCardItem {
  id: string;
  title: string;
  description: string | null;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  unitTag: string | null;
  tags: string[];
  visibility: "SECTION" | "DEPARTMENT" | "ORGANIZATION";
  version: number;
  downloadCount: number;
  allowDownload: boolean;
  approved: boolean;
  subjectId: string | null;
  subjectName: string | null;
  semesterNumber: number | null;
  semesterLabel: string | null;
  batchId?: string | null;
  yearId?: string | null;
  sectionId: string | null;
  sectionLabel: string | null;
  uploaderId: string;
  uploaderName: string;
  uploaderUsername: string | null;
  uploaderRollNumber: string | null;
  uploaderRole: string | null;
  isMine: boolean;
  canEdit: boolean;
  canDownload: boolean;
  canReport: boolean;
  reports: SubmissionReportItem[];
  createdAt: string;
  updatedAt?: string;
}

interface SubjectOption {
  id: string;
  name: string;
  sectionId: string;
  semesterNumber: number;
}

interface PptManagerProps {
  organizationId: string;
  initialItems: PptCardItem[];
  sections: SectionHierarchyOption[];
  subjects: SubjectOption[];
  canSubmit: boolean;
  isFaculty: boolean;
  canPublishOrgWide?: boolean;
  defaultSectionId?: string;
  sectionStudents?: SectionStudentRosterEntry[];
  allowPublicShareLinks: boolean;
  maxUploadMb: number;
}

export function PptManager({
  organizationId,
  initialItems,
  sections,
  subjects,
  canSubmit,
  isFaculty,
  canPublishOrgWide = false,
  defaultSectionId,
  sectionStudents = [],
  allowPublicShareLinks,
  maxUploadMb,
}: PptManagerProps) {
  const router = useRouter();
  const [items, setItems] = useState(initialItems);
  const [scopeTab, setScopeTab] = useState<"ALL" | "MINE" | "REPORTED">("ALL");
  const [viewMode, setViewMode] = useState<"list" | "cards" | "roster">(
    isFaculty ? "list" : "cards"
  );
  const [semesterFilter, setSemesterFilter] = useState("");
  const [subjectFilter, setSubjectFilter] = useState("");
  const [scopeFilter, setScopeFilter] = useState<AcademicScopeSelection>({
    departmentId: "",
    batchId: "",
    yearId: "",
    sectionId: "",
  });
  const [search, setSearch] = useState("");

  // Submit form state
  const initialFormScope = getInitialFormAcademicScope(sections, {
    requireExplicitSelection: isFaculty,
    defaultSectionId,
  });
  const initialSection = sections.find(
    (s) => s.id === initialFormScope.sectionId
  );
  const [initialSem] = getDefaultSemesterPair(initialSection?.yearNumber ?? 1);
  const [showSubmit, setShowSubmit] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [submitScope, setSubmitScope] =
    useState<AcademicScopeSelection>(initialFormScope);
  const sectionId = submitScope.sectionId;
  const [uploadSemester, setUploadSemester] = useState(
    initialSection?.id ? String(initialSem) : ""
  );
  const [subjectId, setSubjectId] = useState("");
  const [unitTag, setUnitTag] = useState("");
  const [tagsRaw, setTagsRaw] = useState("");
  const [visibility, setVisibility] = useState<
    "SECTION" | "DEPARTMENT" | "ORGANIZATION"
  >("SECTION");
  const [allowDownload, setAllowDownload] = useState(true);
  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Edit PPT modal state
  const [editingItem, setEditingItem] = useState<PptCardItem | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editUnitTag, setEditUnitTag] = useState("");
  const [editSubjectId, setEditSubjectId] = useState("");
  const [editSemester, setEditSemester] = useState("");
  const [editVisibility, setEditVisibility] = useState<
    "SECTION" | "DEPARTMENT" | "ORGANIZATION"
  >("SECTION");
  const [editAllowDownload, setEditAllowDownload] = useState(true);
  const [editFile, setEditFile] = useState<File | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  // Report modal state
  const [reportingItem, setReportingItem] = useState<PptCardItem | null>(null);

  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const reportedCount = useMemo(
    () =>
      items.filter((i) => i.reports.some((r) => r.status === "OPEN")).length,
    [items]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (scopeTab === "MINE" && !item.isMine) return false;
      if (
        scopeTab === "REPORTED" &&
        !item.reports.some((r) => r.status === "OPEN")
      ) {
        return false;
      }
      if (semesterFilter && String(item.semesterNumber ?? "") !== semesterFilter) {
        return false;
      }
      if (subjectFilter && item.subjectId !== subjectFilter) return false;
      if (!matchesAcademicScopeFilter(sections, item, scopeFilter)) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        (item.description ?? "").toLowerCase().includes(q) ||
        item.fileName.toLowerCase().includes(q) ||
        item.uploaderName.toLowerCase().includes(q) ||
        (item.uploaderRollNumber ?? "").toLowerCase().includes(q) ||
        (item.unitTag ?? "").toLowerCase().includes(q) ||
        item.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [
    items,
    sections,
    scopeTab,
    semesterFilter,
    subjectFilter,
    scopeFilter,
    search,
  ]);

  const rosterSubmissions = useMemo(
    () =>
      items
        .filter((item) => {
          if (
            semesterFilter &&
            String(item.semesterNumber ?? "") !== semesterFilter
          ) {
            return false;
          }
          if (subjectFilter && item.subjectId !== subjectFilter) return false;
          return true;
        })
        .map((item) => ({
          participantUserIds: [item.uploaderId],
          match: {
            submissionId: item.id,
            title: item.title,
            batchId: item.batchId ?? null,
            yearId: item.yearId ?? null,
            sectionId: item.sectionId,
            detailLabel: `${item.fileName} (v${item.version})`,
            statusLabel: item.reports.some((r) => r.status === "OPEN")
              ? "Reported"
              : item.approved
                ? "Active"
                : "Pending",
            createdAt: item.createdAt,
            href: `/ppt/${item.id}`,
          },
        })),
    [items, semesterFilter, subjectFilter]
  );

  const rosterFilterNote = useMemo(() => {
    const parts: string[] = [];
    if (semesterFilter) parts.push(`Sem ${semesterFilter}`);
    if (subjectFilter) {
      const sub = subjects.find((s) => s.id === subjectFilter);
      if (sub) parts.push(sub.name);
    }
    return parts.join(" · ");
  }, [semesterFilter, subjectFilter, subjects]);

  async function uploadFileViaPresign(selectedFile: File, targetSectionId: string) {
    return uploadOrgFile({
      organizationId,
      contentType: "PPT",
      file: selectedFile,
      nodeLevel: targetSectionId ? "SECTION" : "ORG",
      nodeId: targetSectionId || organizationId,
    });
  }

  function handleSubmitScopeChange(nextScope: AcademicScopeSelection) {
    setSubmitScope(nextScope);
    if (subjectId && nextScope.sectionId) {
      const selectedSubj = subjects.find((s) => s.id === subjectId);
      if (selectedSubj && selectedSubj.sectionId !== nextScope.sectionId) {
        setSubjectId("");
      }
    } else if (!nextScope.sectionId) {
      setSubjectId("");
    }

    const matchedSection =
      (nextScope.sectionId
        ? sections.find((s) => s.id === nextScope.sectionId)
        : undefined) ??
      (nextScope.yearId
        ? sections.find((s) => s.yearId === nextScope.yearId)
        : undefined);
    if (matchedSection?.yearNumber) {
      const [first] = getDefaultSemesterPair(matchedSection.yearNumber);
      setUploadSemester(String(first));
    }
  }

  async function handleSubmitPpt(e: React.FormEvent) {
    e.preventDefault();
    if (
      isFaculty &&
      sections.length > 0 &&
      (!submitScope.batchId || !submitScope.yearId || !submitScope.sectionId)
    ) {
      setError("Please select Batch, Year, and Section before submitting a PPT.");
      return;
    }
    if (!isFaculty && !sectionId) {
      setError("You must belong to an assigned section before submitting a PPT.");
      return;
    }
    if (!file) {
      setError("Please attach a PPT, PPTX, or PDF file.");
      return;
    }
    setError(null);
    setMessage(null);
    setSubmitting(true);

    try {
      const uploaded = await uploadFileViaPresign(file, sectionId);
      const effectiveVisibility = isFaculty ? visibility : "SECTION";
      const createRes = await fetch(`/api/org/${organizationId}/content`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "PPT",
          title,
          description,
          ...uploaded,
          nodeLevel: isFaculty && !sectionId ? "ORG" : "SECTION",
          nodeId: sectionId || organizationId,
          semesterNumber: uploadSemester ? Number(uploadSemester) : null,
          subjectId: subjectId || null,
          unitTag,
          category: "GENERAL",
          tags: tagsRaw
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean),
          visibility: effectiveVisibility,
          allowDownload,
        }),
      });
      const createJson = await createRes.json();
      if (!createRes.ok) {
        setError(createJson.error || "Unable to submit PPT.");
        return;
      }

      const created = createJson.item;
      setItems((prev) => [
        {
          id: created.id,
          title: created.title,
          description: created.description,
          fileName: created.fileName,
          mimeType: created.mimeType,
          fileSizeBytes: created.fileSizeBytes,
          unitTag: created.unitTag,
          tags: created.tags ?? [],
          visibility: created.visibility ?? visibility,
          version: created.version ?? 1,
          downloadCount: 0,
          allowDownload: created.allowDownload,
          approved: created.approved ?? true,
          subjectId: created.subjectId,
          subjectName:
            subjects.find((s) => s.id === created.subjectId)?.name ?? null,
          semesterNumber: created.semesterNumber ?? null,
          semesterLabel: formatSemesterLabel(created.semesterNumber),
          batchId:
            submitScope.batchId ||
            sections.find((s) => s.id === created.sectionId)?.batchId ||
            null,
          yearId:
            submitScope.yearId ||
            sections.find((s) => s.id === created.sectionId)?.yearId ||
            null,
          sectionId: created.sectionId,
          sectionLabel:
            sections.find((s) => s.id === created.sectionId)?.label ?? null,
          uploaderId: created.uploaderId,
          uploaderName: "You",
          uploaderUsername: null,
          uploaderRollNumber: null,
          uploaderRole: null,
          isMine: true,
          canEdit: true,
          canDownload: true,
          canReport: isFaculty,
          reports: [],
          createdAt: created.createdAt,
          updatedAt: created.updatedAt,
        },
        ...prev,
      ]);

      setTitle("");
      setDescription("");
      setUnitTag("");
      setTagsRaw("");
      setSubmitScope(initialFormScope);
      setSubjectId("");
      setFile(null);
      setShowSubmit(false);
      setMessage(`Submitted PPT "${created.title}".`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to submit PPT.");
    } finally {
      setSubmitting(false);
    }
  }

  function openEditModal(item: PptCardItem) {
    setEditingItem(item);
    setEditTitle(item.title);
    setEditDescription(item.description ?? "");
    setEditUnitTag(item.unitTag ?? "");
    setEditSubjectId(item.subjectId ?? "");
    setEditSemester(item.semesterNumber ? String(item.semesterNumber) : "");
    setEditVisibility(item.visibility);
    setEditAllowDownload(item.allowDownload);
    setEditFile(null);
    setError(null);
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingItem) return;
    setError(null);
    setMessage(null);
    setSavingEdit(true);

    try {
      let newVersion:
        | {
            fileUrl: string;
            fileName: string;
            mimeType: string;
            fileSizeBytes: number;
          }
        | undefined;
      if (editFile) {
        newVersion = await uploadFileViaPresign(
          editFile,
          editingItem.sectionId ?? ""
        );
      }

      const patchRes = await fetch(`/api/content/${editingItem.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: editTitle,
          description: editDescription,
          unitTag: editUnitTag,
          subjectId: editSubjectId || null,
          semesterNumber: editSemester ? Number(editSemester) : null,
          visibility: isFaculty ? editVisibility : "SECTION",
          allowDownload: editAllowDownload,
          ...(newVersion ? { newVersion } : {}),
        }),
      });
      const patchJson = await patchRes.json();
      if (!patchRes.ok) {
        setError(patchJson.error || "Unable to update PPT.");
        return;
      }

      const updated = patchJson.item;
      setItems((prev) =>
        prev.map((row) =>
          row.id === editingItem.id
            ? {
                ...row,
                title: updated.title,
                description: updated.description,
                unitTag: updated.unitTag,
                subjectId: updated.subjectId,
                subjectName:
                  subjects.find((s) => s.id === updated.subjectId)?.name ?? null,
                semesterNumber: updated.semesterNumber ?? null,
                semesterLabel: formatSemesterLabel(updated.semesterNumber),
                visibility: updated.visibility,
                allowDownload: updated.allowDownload,
                version: updated.version,
                fileName: updated.fileName,
                mimeType: updated.mimeType,
                fileSizeBytes: updated.fileSizeBytes,
                updatedAt: updated.updatedAt,
              }
            : row
        )
      );

      setMessage(
        newVersion
          ? `Updated "${updated.title}" to v${updated.version}.`
          : `Saved changes to "${updated.title}".`
      );
      setEditingItem(null);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update PPT.");
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleDownload(item: PptCardItem) {
    setError(null);
    setDownloadingId(item.id);
    try {
      const res = await fetch(`/api/content/${item.id}/download`, {
        method: "POST",
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Download unavailable.");
        return;
      }
      setItems((prev) =>
        prev.map((row) =>
          row.id === item.id
            ? { ...row, downloadCount: row.downloadCount + 1 }
            : row
        )
      );
      triggerBrowserDownload(json.downloadUrl, json.fileName || item.fileName);
    } finally {
      setDownloadingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">
            PPT Submissions &amp; Presentations
          </h1>
          <p className="text-sm text-ink-muted">
            Students can submit, view, and edit PPTs (max {maxUploadMb} MB).
            Faculty can inspect uploader lists, download decks to develop, and
            report issues.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-line bg-bg-elev p-1 text-xs">
            <button
              type="button"
              onClick={() => setViewMode("list")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition ${
                viewMode === "list"
                  ? "bg-accent text-accent-ink"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              <List className="h-3.5 w-3.5" />
              {isFaculty ? "Uploader List" : "List"}
            </button>
            <button
              type="button"
              onClick={() => setViewMode("cards")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition ${
                viewMode === "cards"
                  ? "bg-accent text-accent-ink"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              Cards
            </button>
            {isFaculty && (
              <button
                type="button"
                onClick={() => setViewMode("roster")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition ${
                  viewMode === "roster"
                    ? "bg-accent text-accent-ink"
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                Student Checklist
              </button>
            )}
          </div>

          {canSubmit && (
            <button
              type="button"
              onClick={() => setShowSubmit((v) => !v)}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-full bg-accent px-5 py-2 text-xs font-semibold text-accent-ink shadow-[0_8px_22px_-8px_var(--glow)] transition hover:brightness-110"
            >
              <Upload className="h-4 w-4" />
              {showSubmit ? "Close Form" : "Submit PPT"}
            </button>
          )}
        </div>
      </div>

      {error && (
        <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-400">
          {error}
        </p>
      )}
      {message && (
        <p className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-sm text-emerald-400">
          {message}
        </p>
      )}

      {showSubmit && canSubmit && (
        <SpotlightCard beam className="p-6 sm:p-7">
          <form onSubmit={handleSubmitPpt} className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-4">
              <div>
                <h2 className="text-base font-semibold text-ink sm:text-lg">
                  Submit a Presentation (PPT / PPTX / PDF)
                </h2>
                <p className="mt-0.5 text-xs text-ink-muted">
                  You can edit the details or upload a new version at any time
                  after submitting.
                </p>
              </div>
              <span className="rounded-full border border-line bg-bg-subtle px-3 py-1 font-mono text-[11px] font-medium text-ink-muted">
                PPT
              </span>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-ink-muted">
                  PPT Title *
                </label>
                <input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Neural Networks Seminar Deck"
                  className="mt-1.5 w-full rounded-xl border border-line bg-bg-subtle/80 px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted/60 focus:border-accent focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink-muted">
                  Topic / Unit Tag
                </label>
                <input
                  value={unitTag}
                  onChange={(e) => setUnitTag(e.target.value)}
                  placeholder="Unit 2 / Review 1"
                  className="mt-1.5 w-full rounded-xl border border-line bg-bg-subtle/80 px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted/60 focus:border-accent focus:outline-none"
                />
              </div>
            </div>

            {isFaculty ? (
              <AcademicScopeSelectors
                mode="form"
                includeDepartment
                sections={sections}
                value={submitScope}
                onChange={handleSubmitScopeChange}
                required={sections.length > 0}
                disabled={submitting}
              />
            ) : (
              <div>
                <label className="block text-xs font-medium text-ink-muted">
                  Section
                </label>
                <StudioSelect
                  value={sectionId}
                  onChange={(e) => {
                    const nextSecId = e.target.value;
                    const sec = sections.find((s) => s.id === nextSecId);
                    handleSubmitScopeChange({
                      batchId: sec?.batchId ?? "",
                      yearId: sec?.yearId ?? "",
                      sectionId: nextSecId,
                    });
                  }}
                  className="mt-1.5 w-full text-xs"
                >
                  {sections.length === 0 && (
                    <option value="">No assigned section</option>
                  )}
                  {sections.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </StudioSelect>
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-medium text-ink-muted">
                  Semester
                </label>
                <StudioSelect
                  value={uploadSemester}
                  onChange={(e) => setUploadSemester(e.target.value)}
                  className="mt-1.5 w-full text-xs"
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
                  value={subjectId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setSubjectId(nextId);
                    const found = subjects.find((s) => s.id === nextId);
                    if (found) {
                      setUploadSemester(String(found.semesterNumber));
                    }
                  }}
                  className="mt-1.5 w-full text-xs"
                >
                  <option value="">None</option>
                  {subjects
                    .filter(
                      (s) =>
                        (!sectionId || s.sectionId === sectionId) &&
                        (!uploadSemester ||
                          String(s.semesterNumber) === uploadSemester)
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
                  Visibility
                </label>
                <StudioSelect
                  value={isFaculty ? visibility : "SECTION"}
                  onChange={(e) =>
                    setVisibility(
                      e.target.value as
                        | "SECTION"
                        | "DEPARTMENT"
                        | "ORGANIZATION"
                    )
                  }
                  disabled={!isFaculty}
                  className="mt-1.5 w-full text-xs"
                >
                  <option value="SECTION">Section only</option>
                  {isFaculty && (
                    <>
                      <option value="DEPARTMENT">Department</option>
                      {canPublishOrgWide && (
                        <option value="ORGANIZATION">Organization</option>
                      )}
                    </>
                  )}
                </StudioSelect>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-ink-muted">
                  Description
                </label>
                <input
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Summary or presenter notes (optional)"
                  className="mt-1.5 w-full rounded-xl border border-line bg-bg-subtle/80 px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted/60 focus:border-accent focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink-muted">
                  Tags (comma-separated)
                </label>
                <input
                  value={tagsRaw}
                  onChange={(e) => setTagsRaw(e.target.value)}
                  placeholder="seminar, ai, review-1"
                  className="mt-1.5 w-full rounded-xl border border-line bg-bg-subtle/80 px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted/60 focus:border-accent focus:outline-none"
                />
              </div>
            </div>

            <FileDropzone
              file={file}
              label="Attach PPT Deck *"
              onFileSelect={(selected) => {
                setFile(selected);
                if (selected) setError(null);
              }}
              accept={ALLOWED_EXTENSIONS_BY_TYPE.PPT.map((ext) => `.${ext}`).join(
                ","
              )}
              allowedExtensions={ALLOWED_EXTENSIONS_BY_TYPE.PPT}
              maxUploadMb={maxUploadMb}
              disabled={submitting}
            />

            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-line pt-4">
              <label className="inline-flex cursor-pointer items-center gap-2.5 rounded-xl border border-line bg-bg-subtle/60 px-3.5 py-2 text-xs font-medium text-ink">
                <input
                  type="checkbox"
                  checked={allowDownload}
                  onChange={(e) => setAllowDownload(e.target.checked)}
                  className="h-4 w-4 rounded accent-indigo-500"
                />
                Allow student downloads (faculty can always download)
              </label>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-full bg-accent px-6 py-2 text-sm font-semibold text-accent-ink shadow-[0_10px_26px_-10px_var(--glow)] transition hover:brightness-110 disabled:opacity-60"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Upload className="h-4 w-4" />
                )}
                {submitting ? "Submitting..." : "Submit PPT"}
              </button>
            </div>
          </form>
        </SpotlightCard>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <div className="flex rounded-xl border border-line bg-bg-elev p-1">
          <button
            type="button"
            onClick={() => setScopeTab("ALL")}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              scopeTab === "ALL"
                ? "bg-accent text-accent-ink"
                : "text-ink-muted hover:text-ink"
            }`}
          >
            All PPTs ({items.length})
          </button>
          <button
            type="button"
            onClick={() => setScopeTab("MINE")}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              scopeTab === "MINE"
                ? "bg-accent text-accent-ink"
                : "text-ink-muted hover:text-ink"
            }`}
          >
            My PPTs ({items.filter((i) => i.isMine).length})
          </button>
          <button
            type="button"
            onClick={() => setScopeTab("REPORTED")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              scopeTab === "REPORTED"
                ? "bg-rose-600 text-white"
                : "text-ink-muted hover:text-ink"
            }`}
          >
            Reported
            {reportedCount > 0 && (
              <span className="rounded-full bg-rose-500/20 px-1.5 py-0.5 font-mono text-[10px] text-rose-300">
                {reportedCount}
              </span>
            )}
          </button>
        </div>

        <div className="relative min-w-[200px] flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-ink-muted" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search PPT title, student name, roll number, file..."
            className="w-full rounded-xl border border-line bg-bg-elev py-2 pl-9 pr-3 text-sm text-ink placeholder:text-ink-muted/60 focus:border-accent focus:outline-none"
          />
        </div>

        <StudioSelect
          value={semesterFilter}
          onChange={(e) => setSemesterFilter(e.target.value)}
          className="text-xs"
        >
          <option value="">All semesters</option>
          {SEMESTER_OPTIONS.map((sem) => (
            <option key={sem.value} value={sem.value}>
              {sem.label}
            </option>
          ))}
        </StudioSelect>

        <StudioSelect
          value={subjectFilter}
          onChange={(e) => setSubjectFilter(e.target.value)}
          className="text-xs"
        >
          <option value="">All subjects</option>
          {subjects
            .filter((s) => matchesAcademicScopeFilter(sections, s, scopeFilter))
            .map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
        </StudioSelect>

        {isFaculty ? (
          <AcademicScopeSelectors
            mode="filter"
            includeDepartment
            sections={sections}
            value={scopeFilter}
            onChange={(nextScope) => {
              setScopeFilter(nextScope);
              if (subjectFilter) {
                const sub = subjects.find((s) => s.id === subjectFilter);
                if (
                  sub &&
                  !matchesAcademicScopeFilter(sections, sub, nextScope)
                ) {
                  setSubjectFilter("");
                }
              }
            }}
          />
        ) : (
          sections.length > 1 && (
            <StudioSelect
              value={scopeFilter.sectionId}
              onChange={(e) =>
                setScopeFilter((prev) => ({
                  ...prev,
                  sectionId: e.target.value,
                }))
              }
              className="text-xs"
            >
              <option value="">All sections</option>
              {sections.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </StudioSelect>
          )
        )}
      </div>

      {viewMode === "roster" && isFaculty ? (
        <SubmissionRosterPanel
          kind="PPT"
          students={sectionStudents}
          sections={sections}
          scopeFilter={scopeFilter}
          submissions={rosterSubmissions}
          filterNote={rosterFilterNote || undefined}
        />
      ) : filtered.length === 0 ? (
        <SpotlightCard className="p-10 text-center text-sm text-ink-muted">
          No PPT submissions match your current filters.
        </SpotlightCard>
      ) : viewMode === "list" ? (
        <SpotlightCard className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-line bg-bg-subtle/60 text-ink-muted">
                  <th className="px-4 py-3 font-semibold">PPT &amp; File</th>
                  <th className="px-4 py-3 font-semibold">Uploaded By</th>
                  <th className="px-4 py-3 font-semibold">Section &amp; Subject</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Submitted</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filtered.map((item) => {
                  const openReports = item.reports.filter(
                    (r) => r.status === "OPEN"
                  );
                  return (
                    <tr
                      key={item.id}
                      className="transition hover:bg-bg-subtle/40"
                    >
                      <td className="px-4 py-3.5 align-top">
                        <Link
                          href={`/ppt/${item.id}`}
                          className="inline-flex items-center gap-1.5 font-semibold text-ink hover:text-accent"
                        >
                          <Presentation className="h-3.5 w-3.5 shrink-0 text-accent" />
                          <span>{item.title}</span>
                        </Link>
                        <p className="mt-0.5 font-mono text-[11px] text-ink-muted">
                          {item.fileName} · v{item.version} ·{" "}
                          {(item.fileSizeBytes / 1024).toFixed(0)} KB ·{" "}
                          {item.downloadCount} downloads
                        </p>
                      </td>

                      <td className="px-4 py-3.5 align-top">
                        <div className="font-semibold text-ink">
                          {item.uploaderName}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-ink-muted">
                          {item.uploaderRollNumber && (
                            <span className="rounded bg-accent/12 px-1.5 py-0.5 text-accent">
                              {item.uploaderRollNumber}
                            </span>
                          )}
                          {item.uploaderUsername && (
                            <span>@{item.uploaderUsername}</span>
                          )}
                          {item.uploaderRole && (
                            <span>· {item.uploaderRole}</span>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 align-top text-ink-muted">
                        <p>{item.sectionLabel || "Organization-wide"}</p>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {item.subjectName && (
                            <span className="rounded bg-accent/12 px-1.5 py-0.5 text-[10px] font-medium text-accent">
                              {item.subjectName}
                            </span>
                          )}
                          {item.semesterLabel && (
                            <span className="rounded bg-cyan-500/12 px-1.5 py-0.5 text-[10px] font-medium text-cyan-400">
                              {item.semesterLabel}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 align-top">
                        {openReports.length > 0 ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/35 bg-rose-500/15 px-2 py-0.5 text-[11px] font-semibold text-rose-400">
                            <AlertTriangle className="h-3 w-3" />
                            {openReports.length} Reported
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-400">
                            <CheckCircle2 className="h-3 w-3" />
                            {item.approved ? "Active" : "Pending"}
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3.5 align-top font-mono text-[11px] text-ink-muted">
                        <UploadedAt value={item.createdAt} />
                      </td>

                      <td className="px-4 py-3.5 align-top">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          <Link
                            href={`/ppt/${item.id}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-line bg-bg-elev px-2.5 py-1.5 text-[11px] font-semibold text-ink transition hover:border-accent/50 hover:text-accent"
                          >
                            <Eye className="h-3 w-3" /> View
                          </Link>

                          {item.canDownload && (
                            <button
                              type="button"
                              disabled={downloadingId === item.id}
                              onClick={() => void handleDownload(item)}
                              className="inline-flex items-center gap-1 rounded-lg bg-accent px-2.5 py-1.5 text-[11px] font-semibold text-accent-ink transition hover:brightness-110 disabled:opacity-50"
                            >
                              <Download className="h-3 w-3" />
                              {downloadingId === item.id ? "..." : "Download"}
                            </button>
                          )}

                          {item.canEdit && (
                            <button
                              type="button"
                              onClick={() => openEditModal(item)}
                              className="inline-flex items-center gap-1 rounded-lg border border-line bg-bg-elev px-2.5 py-1.5 text-[11px] font-semibold text-ink transition hover:border-accent/50"
                            >
                              <Pencil className="h-3 w-3" /> Edit
                            </button>
                          )}

                          {item.canReport && (
                            <button
                              type="button"
                              onClick={() => setReportingItem(item)}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-500/35 bg-rose-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-rose-400 transition hover:bg-rose-500/20"
                            >
                              <Flag className="h-3 w-3" /> Report
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </SpotlightCard>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {filtered.map((item) => {
            const openReports = item.reports.filter((r) => r.status === "OPEN");
            return (
              <SpotlightCard
                key={item.id}
                className="flex flex-col justify-between p-5"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <Link
                      href={`/ppt/${item.id}`}
                      className="flex items-center gap-2 text-base font-bold text-ink transition hover:text-accent"
                    >
                      <Presentation className="h-4 w-4 shrink-0 text-accent" />
                      <span>{item.title}</span>
                    </Link>
                    <div className="flex items-center gap-1.5">
                      {openReports.length > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-rose-500/35 bg-rose-500/15 px-2 py-0.5 text-[11px] font-semibold text-rose-400">
                          <AlertTriangle className="h-3 w-3" />
                          {openReports.length} Reported
                        </span>
                      )}
                      <span className="rounded-md border border-line bg-bg-subtle px-2 py-0.5 font-mono text-[11px] font-semibold text-ink-muted">
                        v{item.version}
                      </span>
                    </div>
                  </div>

                  <p className="mt-1 text-xs text-ink-muted">
                    Uploaded by{" "}
                    <span className="font-semibold text-ink">
                      {item.uploaderName}
                    </span>
                    {item.uploaderRollNumber
                      ? ` (${item.uploaderRollNumber})`
                      : ""}{" "}
                    · <UploadedAt value={item.createdAt} /> · {item.fileName} ·{" "}
                    {(item.fileSizeBytes / 1024).toFixed(0)} KB
                  </p>

                  {item.description && (
                    <p className="mt-2 line-clamp-2 text-xs text-ink-muted">
                      {item.description}
                    </p>
                  )}

                  {openReports.length > 0 && item.isMine && (
                    <p className="mt-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-300">
                      Reported: {openReports[0].reason} —{" "}
                      {openReports[0].details}
                    </p>
                  )}

                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {item.semesterLabel && (
                      <span className="rounded-md bg-cyan-500/12 px-2 py-0.5 text-[11px] font-medium text-cyan-400">
                        {item.semesterLabel}
                      </span>
                    )}
                    {item.subjectName && (
                      <span className="rounded-md bg-accent/12 px-2 py-0.5 text-[11px] font-medium text-accent">
                        {item.subjectName}
                      </span>
                    )}
                    {item.unitTag && (
                      <span className="rounded-md border border-line bg-bg-subtle px-2 py-0.5 text-[11px] text-ink-muted">
                        {item.unitTag}
                      </span>
                    )}
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/ppt/${item.id}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-line bg-bg-subtle px-2.5 py-1.5 text-xs font-semibold text-ink transition hover:border-accent/50 hover:text-accent"
                    >
                      <Eye className="h-3.5 w-3.5" /> View PPT
                    </Link>

                    {item.canEdit && (
                      <button
                        type="button"
                        onClick={() => openEditModal(item)}
                        className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1.5 text-xs font-semibold text-ink transition hover:border-accent/50"
                      >
                        <Pencil className="h-3.5 w-3.5" /> Edit
                      </button>
                    )}

                    {item.canDownload && (
                      <button
                        type="button"
                        disabled={downloadingId === item.id}
                        onClick={() => void handleDownload(item)}
                        className="inline-flex items-center gap-1 rounded-lg bg-accent px-2.5 py-1.5 text-xs font-semibold text-accent-ink transition hover:brightness-110 disabled:opacity-50"
                      >
                        <Download className="h-3.5 w-3.5" /> Download
                      </button>
                    )}

                    {item.canReport && (
                      <button
                        type="button"
                        onClick={() => setReportingItem(item)}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-500/35 bg-rose-500/10 px-2.5 py-1.5 text-xs font-semibold text-rose-400 transition hover:bg-rose-500/20"
                      >
                        <Flag className="h-3.5 w-3.5" /> Report
                      </button>
                    )}
                  </div>

                  <ShareButton
                    organizationId={organizationId}
                    targetType="PPT"
                    targetId={item.id}
                    permanentPath={`/ppt/${item.id}`}
                    allowPublicShareLinks={allowPublicShareLinks}
                    compact
                  />
                </div>
              </SpotlightCard>
            );
          })}
        </div>
      )}

      {editingItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 px-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Edit PPT"
          onClick={() => setEditingItem(null)}
        >
          <div
            className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-line-strong bg-bg-elev p-6 text-ink shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-line pb-3">
              <div>
                <h2 className="text-base font-semibold text-ink">
                  Edit PPT (v{editingItem.version})
                </h2>
                <p className="text-xs text-ink-muted">
                  Update details or upload a new deck file to publish v
                  {editingItem.version + 1}.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                aria-label="Close edit dialog"
                className="rounded-lg p-1 text-ink-muted hover:bg-bg-subtle hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-ink-muted">
                  Title *
                </label>
                <input
                  required
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-line bg-bg-subtle px-3.5 py-2 text-sm text-ink focus:border-accent focus:outline-none"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-ink-muted">
                    Topic / Unit Tag
                  </label>
                  <input
                    value={editUnitTag}
                    onChange={(e) => setEditUnitTag(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-line bg-bg-subtle px-3 py-2 text-xs text-ink focus:border-accent focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-ink-muted">
                    Visibility
                  </label>
                  <StudioSelect
                    value={isFaculty ? editVisibility : "SECTION"}
                    onChange={(e) =>
                      setEditVisibility(
                        e.target.value as
                          | "SECTION"
                          | "DEPARTMENT"
                          | "ORGANIZATION"
                      )
                    }
                    disabled={!isFaculty}
                    className="mt-1 w-full text-xs"
                  >
                    <option value="SECTION">Section only</option>
                    {isFaculty && (
                      <>
                        <option value="DEPARTMENT">Department</option>
                        {canPublishOrgWide && (
                          <option value="ORGANIZATION">Organization</option>
                        )}
                      </>
                    )}
                  </StudioSelect>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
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
                    onChange={(e) => setEditSubjectId(e.target.value)}
                    className="mt-1 w-full text-xs"
                  >
                    <option value="">None</option>
                    {subjects
                      .filter(
                        (s) =>
                          !editingItem.sectionId ||
                          s.sectionId === editingItem.sectionId
                      )
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} (Sem {s.semesterNumber})
                        </option>
                      ))}
                  </StudioSelect>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-ink-muted">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-line bg-bg-subtle px-3.5 py-2 text-sm text-ink focus:border-accent focus:outline-none"
                />
              </div>

              <FileDropzone
                file={editFile}
                label="Upload Updated PPT File (Optional)"
                onFileSelect={setEditFile}
                accept={ALLOWED_EXTENSIONS_BY_TYPE.PPT.map(
                  (ext) => `.${ext}`
                ).join(",")}
                allowedExtensions={ALLOWED_EXTENSIONS_BY_TYPE.PPT}
                maxUploadMb={maxUploadMb}
                disabled={savingEdit}
              />

              <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-ink">
                <input
                  type="checkbox"
                  checked={editAllowDownload}
                  onChange={(e) => setEditAllowDownload(e.target.checked)}
                  className="h-4 w-4 rounded accent-indigo-500"
                />
                Allow student downloads (faculty can always download)
              </label>

              <div className="flex justify-end gap-2 border-t border-line pt-3">
                <button
                  type="button"
                  onClick={() => setEditingItem(null)}
                  className="rounded-xl border border-line bg-bg-subtle px-4 py-2 text-xs font-semibold text-ink-muted hover:text-ink"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-5 py-2 text-xs font-semibold text-accent-ink transition hover:brightness-110 disabled:opacity-60"
                >
                  {savingEdit && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {savingEdit ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {reportingItem && (
        <SubmissionReportModal
          open={Boolean(reportingItem)}
          targetType="PPT"
          targetId={reportingItem.id}
          targetTitle={reportingItem.title}
          onClose={() => setReportingItem(null)}
          onSubmitted={(report) => {
            setItems((prev) =>
              prev.map((row) =>
                row.id === reportingItem.id
                  ? { ...row, reports: [report, ...row.reports] }
                  : row
              )
            );
            setMessage(`Report submitted on "${reportingItem.title}".`);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}
