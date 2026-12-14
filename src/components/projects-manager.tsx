"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Download,
  ExternalLink,
  Eye,
  FileArchive,
  FileText,
  Flag,
  FolderGit2,
  LayoutGrid,
  List,
  Loader2,
  Pencil,
  Plus,
  Presentation,
  Search,
  Trash2,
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
import { UndoBanner, useUndoStack } from "@/components/ui/undo-banner";
import { FileDropzone } from "@/components/ui/file-dropzone";
import { SpotlightCard } from "@/components/ui/spotlight-card";
import { useStudioDialog } from "@/components/ui/studio-dialog";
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
import type { SectionStudentRosterEntry } from "@/lib/submission-roster";
import { ALLOWED_EXTENSIONS_BY_UPLOAD_KIND } from "@/lib/upload-rules";

export interface ProjectCardItem {
  id: string;
  title: string;
  description: string;
  domain: string;
  techStack: string[];
  githubUrl: string | null;
  githubZipUrl: string | null;
  demoUrl: string | null;
  projectFileUrl: string | null;
  projectFileName: string | null;
  pptUrl: string | null;
  pptFileName: string | null;
  reportUrl: string | null;
  reportFileName: string | null;
  downloadCount: number;
  status: "IDEA" | "IN_PROGRESS" | "SUBMITTED" | "COMPLETED";
  reviewStatus: string;
  visibility: "TEAM_ONLY" | "SECTION" | "DEPARTMENT" | "ORGANIZATION";
  maxTeamSize: number;
  memberCount: number;
  isMyProject: boolean;
  canEdit: boolean;
  canReport: boolean;
  canDelete: boolean;
  batchId?: string | null;
  yearId?: string | null;
  sectionId: string;
  sectionLabel: string;
  subjectId: string | null;
  subjectName: string | null;
  mentorId: string | null;
  mentorName: string | null;
  uploaderName: string;
  uploaderUsername: string | null;
  uploaderRollNumber: string | null;
  uploaderRole: string | null;
  participantUserIds?: string[];
  teamRolesByUserId?: Record<string, "LEAD" | "MEMBER">;
  teamMembersLabel?: string | null;
  reports: SubmissionReportItem[];
  createdAt: string;
  updatedAt?: string;
}

interface SubjectOption {
  id: string;
  name: string;
  sectionId: string;
}

interface MentorOption {
  id: string;
  name: string;
}

interface ProjectsManagerProps {
  organizationId: string;
  initialProjects: ProjectCardItem[];
  sections: SectionHierarchyOption[];
  subjects: SubjectOption[];
  mentors: MentorOption[];
  defaultSectionId?: string;
  sectionStudents?: SectionStudentRosterEntry[];
  canSubmit: boolean;
  isFaculty: boolean;
  canPublishOrgWide?: boolean;
  allowPublicShareLinks: boolean;
  maxUploadMb: number;
}

export function ProjectsManager({
  organizationId,
  initialProjects,
  sections,
  subjects,
  mentors,
  defaultSectionId,
  sectionStudents = [],
  canSubmit,
  isFaculty,
  canPublishOrgWide = false,
  allowPublicShareLinks,
  maxUploadMb,
}: ProjectsManagerProps) {
  const router = useRouter();
  const dialog = useStudioDialog();
  const [projects, setProjects] = useState(initialProjects);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [scopeTab, setScopeTab] = useState<"ALL" | "MINE" | "REPORTED">("ALL");
  const [viewMode, setViewMode] = useState<"list" | "cards" | "roster">(
    isFaculty ? "list" : "cards"
  );
  const [statusFilter, setStatusFilter] = useState("");
  const [scopeFilter, setScopeFilter] = useState<AcademicScopeSelection>({
    departmentId: "",
    batchId: "",
    yearId: "",
    sectionId: "",
  });
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Create form state
  const initialFormScope = getInitialFormAcademicScope(sections, {
    requireExplicitSelection: isFaculty,
    defaultSectionId,
  });
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [domain, setDomain] = useState("Web");
  const [techStackRaw, setTechStackRaw] = useState(
    "Next.js, TypeScript, Prisma"
  );
  const [githubUrl, setGithubUrl] = useState("");
  const [demoUrl, setDemoUrl] = useState("");
  const [submitScope, setSubmitScope] =
    useState<AcademicScopeSelection>(initialFormScope);
  const sectionId = submitScope.sectionId;
  const [subjectId, setSubjectId] = useState("");
  const [mentorId, setMentorId] = useState("");
  const [status, setStatus] = useState<
    "IDEA" | "IN_PROGRESS" | "SUBMITTED" | "COMPLETED"
  >("IN_PROGRESS");
  const [visibility, setVisibility] = useState<
    "TEAM_ONLY" | "SECTION" | "DEPARTMENT" | "ORGANIZATION"
  >("SECTION");
  const [projectFile, setProjectFile] = useState<File | null>(null);
  const [pptFile, setPptFile] = useState<File | null>(null);
  const [reportFile, setReportFile] = useState<File | null>(null);

  // Edit modal state
  const [editingProj, setEditingProj] = useState<ProjectCardItem | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editDomain, setEditDomain] = useState("");
  const [editTechStackRaw, setEditTechStackRaw] = useState("");
  const [editGithubUrl, setEditGithubUrl] = useState("");
  const [editDemoUrl, setEditDemoUrl] = useState("");
  const [editStatus, setEditStatus] = useState<
    "IDEA" | "IN_PROGRESS" | "SUBMITTED" | "COMPLETED"
  >("IN_PROGRESS");
  const [editVisibility, setEditVisibility] = useState<
    "TEAM_ONLY" | "SECTION" | "DEPARTMENT" | "ORGANIZATION"
  >("SECTION");
  const [editProjectFile, setEditProjectFile] = useState<File | null>(null);
  const [editPptFile, setEditPptFile] = useState<File | null>(null);
  const [editReportFile, setEditReportFile] = useState<File | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  // Report modal state
  const [reportingProj, setReportingProj] = useState<ProjectCardItem | null>(
    null
  );

  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const undo = useUndoStack({
    enableShortcut: true,
    onError: (msg) => setError(msg),
  });

  const reportedCount = useMemo(
    () =>
      projects.filter((p) => p.reports.some((r) => r.status === "OPEN")).length,
    [projects]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects.filter((p) => {
      if (scopeTab === "MINE" && !p.isMyProject) return false;
      if (
        scopeTab === "REPORTED" &&
        !p.reports.some((r) => r.status === "OPEN")
      ) {
        return false;
      }
      if (statusFilter && p.status !== statusFilter) return false;
      if (!matchesAcademicScopeFilter(sections, p, scopeFilter)) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.domain.toLowerCase().includes(q) ||
        p.uploaderName.toLowerCase().includes(q) ||
        (p.uploaderRollNumber ?? "").toLowerCase().includes(q) ||
        p.techStack.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [projects, sections, scopeTab, statusFilter, scopeFilter, search]);

  const rosterSubmissions = useMemo(
    () =>
      projects
        .filter((proj) => !statusFilter || proj.status === statusFilter)
        .map((proj) => ({
          participantUserIds: proj.participantUserIds ?? [],
          teamRolesByUserId: proj.teamRolesByUserId,
          match: {
            submissionId: proj.id,
            title: proj.title,
            batchId: proj.batchId ?? null,
            yearId: proj.yearId ?? null,
            sectionId: proj.sectionId,
            detailLabel: proj.subjectName
              ? `${proj.domain} · ${proj.subjectName}`
              : proj.domain,
            statusLabel: proj.reports.some((r) => r.status === "OPEN")
              ? "Reported"
              : proj.status,
            createdAt: proj.createdAt,
            href: `/projects/${proj.id}`,
            githubUrl: proj.githubUrl,
            websiteUrl: proj.demoUrl,
            domain: proj.domain,
            teamMembersLabel:
              proj.teamMembersLabel ||
              (proj.uploaderRollNumber
                ? `${proj.uploaderName} (${proj.uploaderRollNumber})`
                : proj.uploaderName),
          },
        })),
    [projects, statusFilter]
  );

  async function uploadProjectAsset(
    selectedFile: File,
    kind: "PROJECT_FILE" | "PROJECT_PPT" | "PROJECT_REPORT",
    targetSectionId: string
  ) {
    const uploaded = await uploadOrgFile({
      organizationId,
      contentType: kind,
      file: selectedFile,
      nodeLevel: targetSectionId ? "SECTION" : "ORG",
      nodeId: targetSectionId || organizationId,
    });
    return {
      url: uploaded.fileUrl,
      fileName: uploaded.fileName,
      mimeType: uploaded.mimeType,
      sizeBytes: uploaded.fileSizeBytes,
    };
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
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);

    if (
      isFaculty &&
      (!submitScope.batchId || !submitScope.yearId || !submitScope.sectionId)
    ) {
      setError(
        "Please select Batch, Year, and Section before submitting a project."
      );
      return;
    }

    if (!sectionId) {
      setError("You must belong to an assigned section before submitting a project.");
      return;
    }

    if (!githubUrl.trim() && !projectFile && !pptFile && !reportFile) {
      setError(
        "Provide a GitHub repository URL or attach at least one project file, PPT, or report."
      );
      return;
    }

    setSubmitting(true);
    try {
      const [uploadedProject, uploadedPpt, uploadedReport] = await Promise.all([
        projectFile
          ? uploadProjectAsset(projectFile, "PROJECT_FILE", sectionId)
          : Promise.resolve(null),
        pptFile
          ? uploadProjectAsset(pptFile, "PROJECT_PPT", sectionId)
          : Promise.resolve(null),
        reportFile
          ? uploadProjectAsset(reportFile, "PROJECT_REPORT", sectionId)
          : Promise.resolve(null),
      ]);

      const res = await fetch(`/api/org/${organizationId}/projects`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sectionId,
          subjectId: subjectId || null,
          mentorId: mentorId || null,
          title,
          description,
          domain,
          techStack: techStackRaw
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean),
          githubUrl: githubUrl.trim(),
          demoUrl: demoUrl.trim(),
          status,
          visibility:
            !isFaculty &&
            (visibility === "DEPARTMENT" || visibility === "ORGANIZATION")
              ? "SECTION"
              : visibility,
          ...(uploadedProject
            ? {
                projectFileUrl: uploadedProject.url,
                projectFileName: uploadedProject.fileName,
                projectFileMimeType: uploadedProject.mimeType,
                projectFileSizeBytes: uploadedProject.sizeBytes,
              }
            : {}),
          ...(uploadedPpt
            ? {
                pptUrl: uploadedPpt.url,
                pptFileName: uploadedPpt.fileName,
                pptMimeType: uploadedPpt.mimeType,
                pptSizeBytes: uploadedPpt.sizeBytes,
              }
            : {}),
          ...(uploadedReport
            ? {
                reportUrl: uploadedReport.url,
                reportFileName: uploadedReport.fileName,
                reportMimeType: uploadedReport.mimeType,
                reportSizeBytes: uploadedReport.sizeBytes,
              }
            : {}),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Unable to create project.");
        return;
      }

      const p = json.project;
      setProjects((prev) => [
        {
          id: p.id,
          title: p.title,
          description: p.description,
          domain: p.domain,
          techStack: p.techStack ?? [],
          githubUrl: p.githubUrl,
          githubZipUrl: p.githubUrl ? `${p.githubUrl}/archive/HEAD.zip` : null,
          demoUrl: p.demoUrl,
          projectFileUrl: p.projectFileUrl,
          projectFileName: p.projectFileName,
          pptUrl: p.pptUrl,
          pptFileName: p.pptFileName,
          reportUrl: p.reportUrl,
          reportFileName: p.reportFileName,
          downloadCount: 0,
          status: p.status,
          reviewStatus: p.reviewStatus,
          visibility: p.visibility,
          maxTeamSize: p.maxTeamSize,
          memberCount: 1,
          isMyProject: true,
          canEdit: true,
          canReport: isFaculty,
          canDelete: true,
          batchId:
            submitScope.batchId ||
            sections.find((s) => s.id === p.sectionId)?.batchId ||
            null,
          yearId:
            submitScope.yearId ||
            sections.find((s) => s.id === p.sectionId)?.yearId ||
            null,
          sectionId: p.sectionId,
          sectionLabel: sections.find((s) => s.id === sectionId)?.label ?? "",
          subjectId: p.subjectId,
          subjectName:
            subjects.find((s) => s.id === subjectId)?.name ?? null,
          mentorId: p.mentorId,
          mentorName: mentors.find((m) => m.id === mentorId)?.name ?? null,
          uploaderName: "You",
          uploaderUsername: null,
          uploaderRollNumber: null,
          uploaderRole: null,
          participantUserIds: p.createdById ? [p.createdById] : [],
          teamRolesByUserId: p.createdById ? { [p.createdById]: "LEAD" } : {},
          reports: [],
          createdAt: p.createdAt,
          updatedAt: p.updatedAt,
        },
        ...prev,
      ]);

      setTitle("");
      setDescription("");
      setGithubUrl("");
      setDemoUrl("");
      setSubmitScope(initialFormScope);
      setSubjectId("");
      setProjectFile(null);
      setPptFile(null);
      setReportFile(null);
      setShowForm(false);
      setMessage(`Submitted project "${p.title}".`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to create project.");
    } finally {
      setSubmitting(false);
    }
  }

  function openEditModal(proj: ProjectCardItem) {
    setEditingProj(proj);
    setEditTitle(proj.title);
    setEditDescription(proj.description);
    setEditDomain(proj.domain);
    setEditTechStackRaw(proj.techStack.join(", "));
    setEditGithubUrl(proj.githubUrl ?? "");
    setEditDemoUrl(proj.demoUrl ?? "");
    setEditStatus(proj.status);
    setEditVisibility(proj.visibility);
    setEditProjectFile(null);
    setEditPptFile(null);
    setEditReportFile(null);
    setError(null);
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingProj) return;
    setError(null);
    setMessage(null);
    setSavingEdit(true);

    try {
      const [uploadedProject, uploadedPpt, uploadedReport] = await Promise.all([
        editProjectFile
          ? uploadProjectAsset(
              editProjectFile,
              "PROJECT_FILE",
              editingProj.sectionId
            )
          : Promise.resolve(null),
        editPptFile
          ? uploadProjectAsset(
              editPptFile,
              "PROJECT_PPT",
              editingProj.sectionId
            )
          : Promise.resolve(null),
        editReportFile
          ? uploadProjectAsset(
              editReportFile,
              "PROJECT_REPORT",
              editingProj.sectionId
            )
          : Promise.resolve(null),
      ]);

      const res = await fetch(`/api/projects/${editingProj.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: editTitle,
          description: editDescription,
          domain: editDomain,
          techStack: editTechStackRaw
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean),
          githubUrl: editGithubUrl.trim() || null,
          demoUrl: editDemoUrl.trim() || null,
          status: editStatus,
          visibility:
            !isFaculty &&
            (editVisibility === "DEPARTMENT" ||
              editVisibility === "ORGANIZATION")
              ? "SECTION"
              : editVisibility,
          ...(uploadedProject
            ? {
                projectFileUrl: uploadedProject.url,
                projectFileName: uploadedProject.fileName,
                projectFileMimeType: uploadedProject.mimeType,
                projectFileSizeBytes: uploadedProject.sizeBytes,
              }
            : {}),
          ...(uploadedPpt
            ? {
                pptUrl: uploadedPpt.url,
                pptFileName: uploadedPpt.fileName,
                pptMimeType: uploadedPpt.mimeType,
                pptSizeBytes: uploadedPpt.sizeBytes,
              }
            : {}),
          ...(uploadedReport
            ? {
                reportUrl: uploadedReport.url,
                reportFileName: uploadedReport.fileName,
                reportMimeType: uploadedReport.mimeType,
                reportSizeBytes: uploadedReport.sizeBytes,
              }
            : {}),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Unable to update project.");
        return;
      }

      const updated = json.project;
      setProjects((prev) =>
        prev.map((row) =>
          row.id === editingProj.id
            ? {
                ...row,
                title: updated.title,
                description: updated.description,
                domain: updated.domain,
                techStack: updated.techStack ?? [],
                githubUrl: updated.githubUrl,
                githubZipUrl: updated.githubUrl
                  ? `${updated.githubUrl}/archive/HEAD.zip`
                  : null,
                demoUrl: updated.demoUrl,
                projectFileUrl: updated.projectFileUrl,
                projectFileName: updated.projectFileName,
                pptUrl: updated.pptUrl,
                pptFileName: updated.pptFileName,
                reportUrl: updated.reportUrl,
                reportFileName: updated.reportFileName,
                status: updated.status,
                visibility: updated.visibility,
                updatedAt: updated.updatedAt,
              }
            : row
        )
      );

      setMessage(`Updated project "${updated.title}".`);
      setEditingProj(null);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update project.");
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleDownloadAsset(
    proj: ProjectCardItem,
    kind: "file" | "ppt" | "report" | "github"
  ) {
    setError(null);
    const key = `${proj.id}:${kind}`;
    setDownloadingKey(key);
    try {
      const res = await fetch(`/api/projects/${proj.id}/download`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Download unavailable.");
        return;
      }
      setProjects((prev) =>
        prev.map((row) =>
          row.id === proj.id
            ? { ...row, downloadCount: row.downloadCount + 1 }
            : row
        )
      );
      triggerBrowserDownload(
        json.downloadUrl,
        json.fileName || "project-download",
        kind === "github"
      );
    } finally {
      setDownloadingKey(null);
    }
  }

  function getPrimaryDownloadKind(
    proj: ProjectCardItem
  ): "file" | "ppt" | "report" | "github" | null {
    if (proj.projectFileUrl) return "file";
    if (proj.pptUrl) return "ppt";
    if (proj.reportUrl) return "report";
    if (proj.githubUrl) return "github";
    return null;
  }

  async function handleDeleteProject(proj: ProjectCardItem) {
    const ok = await dialog.confirm({
      title: `Delete "${proj.title}"?`,
      description:
        "This removes the project and its team workspace from active projects.",
      confirmLabel: "Delete Project",
      danger: true,
    });
    if (!ok) return;

    setError(null);
    setDeletingId(proj.id);
    try {
      const res = await fetch(`/api/projects/${proj.id}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Unable to delete project.");
        return;
      }
      setProjects((prev) => prev.filter((item) => item.id !== proj.id));
      undo.pushUndo({
        label: `Removed project "${proj.title}"`,
        undoLabel: "Undo Delete",
        undo: async () => {
          const restoreRes = await fetch(`/api/projects/${proj.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ archived: false }),
          });
          const restoreJson = await restoreRes.json();
          if (!restoreRes.ok) {
            throw new Error(restoreJson.error || "Unable to restore project.");
          }
          setProjects((prev) =>
            prev.some((item) => item.id === proj.id) ? prev : [proj, ...prev]
          );
          setMessage(`Restored project "${proj.title}".`);
          router.refresh();
        },
      });
      router.refresh();
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">
            Student Projects &amp; Teams
          </h1>
          <p className="text-sm text-ink-muted">
            Submit and edit projects with GitHub repos, source archives, PPTs,
            and reports. Faculty can see who uploaded each project, download
            files to develop, and report issues.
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
              onClick={() => setShowForm((v) => !v)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-accent px-5 py-2 text-xs font-semibold text-accent-ink shadow-[0_8px_22px_-8px_var(--glow)] transition hover:brightness-110"
            >
              <Plus className="h-4 w-4" />
              {showForm ? "Cancel" : "Submit Project"}
            </button>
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
        <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-400">
          {error}
        </p>
      )}
      {message && (
        <p className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-sm text-emerald-400">
          {message}
        </p>
      )}

      {showForm && canSubmit && (
        <SpotlightCard beam className="p-6">
          <form onSubmit={handleCreate} className="space-y-4">
            <div className="border-b border-line pb-3">
              <h2 className="text-base font-semibold text-ink">
                Submit a New Project
              </h2>
              <p className="text-xs text-ink-muted">
                Provide a GitHub repo link and/or attach your project ZIP, PPT,
                or report (max {maxUploadMb} MB per file).
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-ink-muted">
                  Project Title *
                </label>
                <input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Smart Campus Navigator"
                  className="mt-1 w-full rounded-xl border border-line bg-bg-subtle px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink-muted">
                  GitHub Repository URL (or attach files below)
                </label>
                <input
                  type="url"
                  value={githubUrl}
                  onChange={(e) => setGithubUrl(e.target.value)}
                  placeholder="https://github.com/team/project-repo"
                  className="mt-1 w-full rounded-xl border border-line bg-bg-subtle px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-ink-muted">
                Description *
              </label>
              <textarea
                required
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="mt-1 w-full rounded-xl border border-line bg-bg-subtle px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-medium text-ink-muted">
                  Domain *
                </label>
                <input
                  required
                  value={domain}
                  onChange={(e) => setDomain(e.target.value)}
                  placeholder="Web, AI, IoT, Mobile"
                  className="mt-1 w-full rounded-xl border border-line bg-bg-subtle px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink-muted">
                  Tech Stack (comma-separated)
                </label>
                <input
                  value={techStackRaw}
                  onChange={(e) => setTechStackRaw(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-line bg-bg-subtle px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink-muted">
                  Website / Demo Link (Optional)
                </label>
                <input
                  type="url"
                  value={demoUrl}
                  onChange={(e) => setDemoUrl(e.target.value)}
                  placeholder="https://demo.vercel.app"
                  className="mt-1 w-full rounded-xl border border-line bg-bg-subtle px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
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
                required
                disabled={submitting}
              />
            ) : (
              <div>
                <label className="block text-xs font-medium text-ink-muted">
                  Section *
                </label>
                <StudioSelect
                  required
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
                  {sections.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </StudioSelect>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-ink-muted">
                  Subject (Optional)
                </label>
                <StudioSelect
                  value={subjectId}
                  onChange={(e) => setSubjectId(e.target.value)}
                  className="mt-1.5 w-full text-xs"
                >
                  <option value="">None</option>
                  {subjects
                    .filter((s) => !sectionId || s.sectionId === sectionId)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                </StudioSelect>
              </div>
              <div>
                <label className="block text-xs font-medium text-ink-muted">
                  Faculty Mentor
                </label>
                <StudioSelect
                  value={mentorId}
                  onChange={(e) => setMentorId(e.target.value)}
                  className="mt-1.5 w-full text-xs"
                >
                  <option value="">Unassigned</option>
                  {mentors.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </StudioSelect>
              </div>
            </div>

            <div className="grid gap-4 lg:grid-cols-3">
              <FileDropzone
                file={projectFile}
                label="Project File / Source ZIP (Optional)"
                onFileSelect={setProjectFile}
                accept={ALLOWED_EXTENSIONS_BY_UPLOAD_KIND.PROJECT_FILE.map(
                  (ext) => `.${ext}`
                ).join(",")}
                allowedExtensions={ALLOWED_EXTENSIONS_BY_UPLOAD_KIND.PROJECT_FILE}
                maxUploadMb={maxUploadMb}
                disabled={submitting}
              />
              <FileDropzone
                file={pptFile}
                label="Project PPT Deck (Optional)"
                onFileSelect={setPptFile}
                accept={ALLOWED_EXTENSIONS_BY_UPLOAD_KIND.PROJECT_PPT.map(
                  (ext) => `.${ext}`
                ).join(",")}
                allowedExtensions={ALLOWED_EXTENSIONS_BY_UPLOAD_KIND.PROJECT_PPT}
                maxUploadMb={maxUploadMb}
                disabled={submitting}
              />
              <FileDropzone
                file={reportFile}
                label="Project Report (Optional)"
                onFileSelect={setReportFile}
                accept={ALLOWED_EXTENSIONS_BY_UPLOAD_KIND.PROJECT_REPORT.map(
                  (ext) => `.${ext}`
                ).join(",")}
                allowedExtensions={
                  ALLOWED_EXTENSIONS_BY_UPLOAD_KIND.PROJECT_REPORT
                }
                maxUploadMb={maxUploadMb}
                disabled={submitting}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
              <div className="flex flex-wrap items-center gap-2">
                <StudioSelect
                  value={status}
                  onChange={(e) =>
                    setStatus(
                      e.target.value as
                        | "IDEA"
                        | "IN_PROGRESS"
                        | "SUBMITTED"
                        | "COMPLETED"
                    )
                  }
                  className="text-xs"
                >
                  <option value="IDEA">Idea</option>
                  <option value="IN_PROGRESS">In progress</option>
                  <option value="SUBMITTED">Submitted</option>
                  <option value="COMPLETED">Completed</option>
                </StudioSelect>
                <StudioSelect
                  value={
                    !isFaculty &&
                    (visibility === "DEPARTMENT" ||
                      visibility === "ORGANIZATION")
                      ? "SECTION"
                      : visibility
                  }
                  onChange={(e) =>
                    setVisibility(
                      e.target.value as
                        | "TEAM_ONLY"
                        | "SECTION"
                        | "DEPARTMENT"
                        | "ORGANIZATION"
                    )
                  }
                  className="text-xs"
                >
                  <option value="SECTION">Visible to Section</option>
                  {isFaculty && (
                    <>
                      <option value="DEPARTMENT">Visible to Department</option>
                      {canPublishOrgWide && (
                        <option value="ORGANIZATION">
                          Visible to Organization
                        </option>
                      )}
                    </>
                  )}
                  <option value="TEAM_ONLY">Team only</option>
                </StudioSelect>
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-accent px-6 py-2 text-xs font-semibold text-accent-ink transition hover:brightness-110 disabled:opacity-60"
              >
                {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {submitting ? "Submitting..." : "Submit Project"}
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
            All Projects ({projects.length})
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
            My Projects ({projects.filter((p) => p.isMyProject).length})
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
            placeholder="Search projects, uploader, roll number, tech stack..."
            className="w-full rounded-xl border border-line bg-bg-elev py-2 pl-9 pr-3 text-sm text-ink placeholder:text-ink-muted/60 focus:border-accent focus:outline-none"
          />
        </div>

        <StudioSelect
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="text-xs"
        >
          <option value="">All statuses</option>
          <option value="IDEA">Idea</option>
          <option value="IN_PROGRESS">In progress</option>
          <option value="SUBMITTED">Submitted</option>
          <option value="COMPLETED">Completed</option>
        </StudioSelect>

        {isFaculty ? (
          <AcademicScopeSelectors
            mode="filter"
            includeDepartment
            sections={sections}
            value={scopeFilter}
            onChange={setScopeFilter}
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
          kind="PROJECT"
          students={sectionStudents}
          sections={sections}
          scopeFilter={scopeFilter}
          submissions={rosterSubmissions}
          filterNote={statusFilter ? `Status: ${statusFilter}` : undefined}
        />
      ) : filtered.length === 0 ? (
        <SpotlightCard className="p-10 text-center text-sm text-ink-muted">
          No matching projects found.
        </SpotlightCard>
      ) : viewMode === "list" ? (
        <SpotlightCard className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-line bg-bg-subtle/60 text-ink-muted">
                  <th className="px-4 py-3 font-semibold">Project</th>
                  <th className="px-4 py-3 font-semibold">Uploaded By &amp; Team</th>
                  <th className="px-4 py-3 font-semibold">Files &amp; Code</th>
                  <th className="px-4 py-3 font-semibold">Status &amp; Reports</th>
                  <th className="px-4 py-3 font-semibold">Submitted</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filtered.map((proj) => {
                  const openReports = proj.reports.filter(
                    (r) => r.status === "OPEN"
                  );
                  const primaryKind = getPrimaryDownloadKind(proj);
                  return (
                    <tr
                      key={proj.id}
                      className="transition hover:bg-bg-subtle/40"
                    >
                      <td className="px-4 py-3.5 align-top">
                        <Link
                          href={`/projects/${proj.id}`}
                          className="inline-flex items-center gap-1.5 font-semibold text-ink hover:text-accent"
                        >
                          <FolderGit2 className="h-3.5 w-3.5 shrink-0 text-accent" />
                          <span>{proj.title}</span>
                        </Link>
                        <p className="mt-0.5 text-[11px] text-ink-muted">
                          {proj.domain} · {proj.sectionLabel}
                          {proj.subjectName ? ` · ${proj.subjectName}` : ""}
                        </p>
                      </td>

                      <td className="px-4 py-3.5 align-top">
                        <div className="font-semibold text-ink">
                          {proj.uploaderName}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-ink-muted">
                          {proj.uploaderRollNumber && (
                            <span className="rounded bg-accent/12 px-1.5 py-0.5 text-accent">
                              {proj.uploaderRollNumber}
                            </span>
                          )}
                          <span>
                            Team {proj.memberCount}/{proj.maxTeamSize}
                          </span>
                          {proj.mentorName && (
                            <span>· Mentor: {proj.mentorName}</span>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 align-top">
                        <div className="flex flex-wrap gap-1.5">
                          {proj.projectFileUrl && (
                            <button
                              type="button"
                              onClick={() =>
                                void handleDownloadAsset(proj, "file")
                              }
                              className="inline-flex items-center gap-1 rounded-md border border-line bg-bg-subtle px-2 py-0.5 text-[11px] font-medium text-ink hover:border-accent/50 hover:text-accent"
                            >
                              <FileArchive className="h-3 w-3" />
                              File
                            </button>
                          )}
                          {proj.pptUrl && (
                            <button
                              type="button"
                              onClick={() =>
                                void handleDownloadAsset(proj, "ppt")
                              }
                              className="inline-flex items-center gap-1 rounded-md border border-line bg-bg-subtle px-2 py-0.5 text-[11px] font-medium text-ink hover:border-accent/50 hover:text-accent"
                            >
                              <Presentation className="h-3 w-3" />
                              PPT
                            </button>
                          )}
                          {proj.reportUrl && (
                            <button
                              type="button"
                              onClick={() =>
                                void handleDownloadAsset(proj, "report")
                              }
                              className="inline-flex items-center gap-1 rounded-md border border-line bg-bg-subtle px-2 py-0.5 text-[11px] font-medium text-ink hover:border-accent/50 hover:text-accent"
                            >
                              <FileText className="h-3 w-3" />
                              Report
                            </button>
                          )}
                          {proj.githubUrl && (
                            <a
                              href={proj.githubUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 rounded-md border border-line bg-bg-subtle px-2 py-0.5 text-[11px] font-medium text-ink hover:border-accent/50 hover:text-accent"
                            >
                              GitHub <ExternalLink className="h-2.5 w-2.5" />
                            </a>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 align-top">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-md bg-accent/15 px-2 py-0.5 text-[11px] font-semibold text-accent">
                            {proj.status}
                          </span>
                          {openReports.length > 0 && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/35 bg-rose-500/15 px-2 py-0.5 text-[11px] font-semibold text-rose-400">
                              <AlertTriangle className="h-3 w-3" />
                              {openReports.length} Reported
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 align-top font-mono text-[11px] text-ink-muted">
                        <UploadedAt value={proj.createdAt} />
                      </td>

                      <td className="px-4 py-3.5 align-top">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          <Link
                            href={`/projects/${proj.id}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-line bg-bg-elev px-2.5 py-1.5 text-[11px] font-semibold text-ink transition hover:border-accent/50 hover:text-accent"
                          >
                            <Eye className="h-3 w-3" /> View
                          </Link>

                          {primaryKind && (
                            <button
                              type="button"
                              disabled={
                                downloadingKey === `${proj.id}:${primaryKind}`
                              }
                              onClick={() =>
                                void handleDownloadAsset(proj, primaryKind)
                              }
                              className="inline-flex items-center gap-1 rounded-lg bg-accent px-2.5 py-1.5 text-[11px] font-semibold text-accent-ink transition hover:brightness-110 disabled:opacity-50"
                            >
                              <Download className="h-3 w-3" />
                              {primaryKind === "github"
                                ? "Download ZIP"
                                : "Download"}
                            </button>
                          )}

                          {proj.canEdit && (
                            <button
                              type="button"
                              onClick={() => openEditModal(proj)}
                              className="inline-flex items-center gap-1 rounded-lg border border-line bg-bg-elev px-2.5 py-1.5 text-[11px] font-semibold text-ink transition hover:border-accent/50"
                            >
                              <Pencil className="h-3 w-3" /> Edit
                            </button>
                          )}

                          {proj.canReport && (
                            <button
                              type="button"
                              onClick={() => setReportingProj(proj)}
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
          {filtered.map((proj) => {
            const openReports = proj.reports.filter((r) => r.status === "OPEN");
            const primaryKind = getPrimaryDownloadKind(proj);
            return (
              <SpotlightCard
                key={proj.id}
                className="flex flex-col justify-between p-5"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <Link
                      href={`/projects/${proj.id}`}
                      className="flex items-center gap-2 text-base font-bold text-ink transition hover:text-accent"
                    >
                      <FolderGit2 className="h-4 w-4 shrink-0 text-accent" />
                      <span>{proj.title}</span>
                    </Link>
                    <div className="flex items-center gap-1.5">
                      {openReports.length > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-rose-500/35 bg-rose-500/15 px-2 py-0.5 text-[11px] font-semibold text-rose-400">
                          <AlertTriangle className="h-3 w-3" />
                          {openReports.length} Reported
                        </span>
                      )}
                      <span className="rounded-md bg-accent/15 px-2 py-0.5 text-[11px] font-semibold text-accent">
                        {proj.status}
                      </span>
                    </div>
                  </div>
                  <p className="mt-1 text-xs text-ink-muted">
                    Uploaded by{" "}
                    <span className="font-semibold text-ink">
                      {proj.uploaderName}
                    </span>
                    {proj.uploaderRollNumber
                      ? ` (${proj.uploaderRollNumber})`
                      : ""}{" "}
                    · <UploadedAt value={proj.createdAt} /> · {proj.domain} ·{" "}
                    {proj.sectionLabel}
                    {proj.mentorName ? ` · Mentor: ${proj.mentorName}` : ""}
                  </p>
                  <p className="mt-2 line-clamp-2 text-xs text-ink-muted">
                    {proj.description}
                  </p>

                  {openReports.length > 0 && proj.isMyProject && (
                    <p className="mt-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-300">
                      Reported: {openReports[0].reason} —{" "}
                      {openReports[0].details}
                    </p>
                  )}

                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {proj.techStack.map((tech) => (
                      <span
                        key={tech}
                        className="rounded bg-bg-subtle px-2 py-0.5 font-mono text-[11px] text-ink-muted"
                      >
                        {tech}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <Link
                      href={`/projects/${proj.id}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-line bg-bg-subtle px-2.5 py-1.5 font-semibold text-ink hover:border-accent/50 hover:text-accent"
                    >
                      <Eye className="h-3.5 w-3.5" /> View
                    </Link>

                    {primaryKind && (
                      <button
                        type="button"
                        disabled={
                          downloadingKey === `${proj.id}:${primaryKind}`
                        }
                        onClick={() =>
                          void handleDownloadAsset(proj, primaryKind)
                        }
                        className="inline-flex items-center gap-1 rounded-lg bg-accent px-2.5 py-1.5 font-semibold text-accent-ink hover:brightness-110 disabled:opacity-50"
                      >
                        <Download className="h-3.5 w-3.5" />
                        {primaryKind === "github" ? "ZIP" : "Download"}
                      </button>
                    )}

                    {proj.canEdit && (
                      <button
                        type="button"
                        onClick={() => openEditModal(proj)}
                        className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1.5 font-semibold text-ink hover:border-accent/50"
                      >
                        <Pencil className="h-3.5 w-3.5" /> Edit
                      </button>
                    )}

                    {proj.canReport && (
                      <button
                        type="button"
                        onClick={() => setReportingProj(proj)}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-500/35 bg-rose-500/10 px-2.5 py-1.5 font-semibold text-rose-400 hover:bg-rose-500/20"
                      >
                        <Flag className="h-3.5 w-3.5" /> Report
                      </button>
                    )}

                    <Link
                      href={`/projects/${proj.id}/team`}
                      className="inline-flex items-center gap-1 text-ink-muted hover:text-accent"
                    >
                      <Users className="h-3.5 w-3.5" />
                      {proj.memberCount}/{proj.maxTeamSize}
                    </Link>
                  </div>

                  <div className="flex items-center gap-2">
                    <ShareButton
                      organizationId={organizationId}
                      targetType="PROJECT"
                      targetId={proj.id}
                      permanentPath={`/projects/${proj.id}`}
                      allowPublicShareLinks={allowPublicShareLinks}
                      compact
                    />
                    {proj.canDelete && (
                      <button
                        type="button"
                        disabled={deletingId === proj.id}
                        onClick={() => void handleDeleteProject(proj)}
                        title="Delete project"
                        aria-label={`Delete ${proj.title}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-xs font-medium text-rose-400 transition hover:bg-rose-500/20 disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </SpotlightCard>
            );
          })}
        </div>
      )}

      {editingProj && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 px-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Edit Project"
          onClick={() => setEditingProj(null)}
        >
          <div
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-line-strong bg-bg-elev p-6 text-ink shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-line pb-3">
              <div>
                <h2 className="text-base font-semibold text-ink">
                  Edit Project
                </h2>
                <p className="text-xs text-ink-muted">
                  Update details or replace attached project files, PPT, or
                  report.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingProj(null)}
                aria-label="Close edit dialog"
                className="rounded-lg p-1 text-ink-muted hover:bg-bg-subtle hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="mt-4 space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-ink-muted">
                    Title *
                  </label>
                  <input
                    required
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-line bg-bg-subtle px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-ink-muted">
                    Domain *
                  </label>
                  <input
                    required
                    value={editDomain}
                    onChange={(e) => setEditDomain(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-line bg-bg-subtle px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-ink-muted">
                  Description *
                </label>
                <textarea
                  required
                  rows={2}
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-line bg-bg-subtle px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-ink-muted">
                    GitHub Repository URL
                  </label>
                  <input
                    type="url"
                    value={editGithubUrl}
                    onChange={(e) => setEditGithubUrl(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-line bg-bg-subtle px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-ink-muted">
                    Website / Demo URL
                  </label>
                  <input
                    type="url"
                    value={editDemoUrl}
                    onChange={(e) => setEditDemoUrl(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-line bg-bg-subtle px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-medium text-ink-muted">
                    Tech Stack
                  </label>
                  <input
                    value={editTechStackRaw}
                    onChange={(e) => setEditTechStackRaw(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-line bg-bg-subtle px-3 py-2 text-xs text-ink focus:border-accent focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-ink-muted">
                    Status
                  </label>
                  <StudioSelect
                    value={editStatus}
                    onChange={(e) =>
                      setEditStatus(
                        e.target.value as
                          | "IDEA"
                          | "IN_PROGRESS"
                          | "SUBMITTED"
                          | "COMPLETED"
                      )
                    }
                    className="mt-1 w-full text-xs"
                  >
                    <option value="IDEA">Idea</option>
                    <option value="IN_PROGRESS">In progress</option>
                    <option value="SUBMITTED">Submitted</option>
                    <option value="COMPLETED">Completed</option>
                  </StudioSelect>
                </div>
                <div>
                  <label className="block text-xs font-medium text-ink-muted">
                    Visibility
                  </label>
                  <StudioSelect
                    value={
                      !isFaculty &&
                      (editVisibility === "DEPARTMENT" ||
                        editVisibility === "ORGANIZATION")
                        ? "SECTION"
                        : editVisibility
                    }
                    onChange={(e) =>
                      setEditVisibility(
                        e.target.value as
                          | "TEAM_ONLY"
                          | "SECTION"
                          | "DEPARTMENT"
                          | "ORGANIZATION"
                      )
                    }
                    className="mt-1 w-full text-xs"
                  >
                    <option value="SECTION">Section</option>
                    {isFaculty && (
                      <>
                        <option value="DEPARTMENT">Department</option>
                        {canPublishOrgWide && (
                          <option value="ORGANIZATION">Organization</option>
                        )}
                      </>
                    )}
                    <option value="TEAM_ONLY">Team only</option>
                  </StudioSelect>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <FileDropzone
                  file={editProjectFile}
                  label={
                    editingProj.projectFileName
                      ? `Replace File (${editingProj.projectFileName})`
                      : "Attach Project File"
                  }
                  onFileSelect={setEditProjectFile}
                  accept={ALLOWED_EXTENSIONS_BY_UPLOAD_KIND.PROJECT_FILE.map(
                    (ext) => `.${ext}`
                  ).join(",")}
                  allowedExtensions={
                    ALLOWED_EXTENSIONS_BY_UPLOAD_KIND.PROJECT_FILE
                  }
                  maxUploadMb={maxUploadMb}
                  disabled={savingEdit}
                />
                <FileDropzone
                  file={editPptFile}
                  label={
                    editingProj.pptFileName
                      ? `Replace PPT (${editingProj.pptFileName})`
                      : "Attach Project PPT"
                  }
                  onFileSelect={setEditPptFile}
                  accept={ALLOWED_EXTENSIONS_BY_UPLOAD_KIND.PROJECT_PPT.map(
                    (ext) => `.${ext}`
                  ).join(",")}
                  allowedExtensions={
                    ALLOWED_EXTENSIONS_BY_UPLOAD_KIND.PROJECT_PPT
                  }
                  maxUploadMb={maxUploadMb}
                  disabled={savingEdit}
                />
                <FileDropzone
                  file={editReportFile}
                  label={
                    editingProj.reportFileName
                      ? `Replace Report (${editingProj.reportFileName})`
                      : "Attach Project Report"
                  }
                  onFileSelect={setEditReportFile}
                  accept={ALLOWED_EXTENSIONS_BY_UPLOAD_KIND.PROJECT_REPORT.map(
                    (ext) => `.${ext}`
                  ).join(",")}
                  allowedExtensions={
                    ALLOWED_EXTENSIONS_BY_UPLOAD_KIND.PROJECT_REPORT
                  }
                  maxUploadMb={maxUploadMb}
                  disabled={savingEdit}
                />
              </div>

              <div className="flex justify-end gap-2 border-t border-line pt-3">
                <button
                  type="button"
                  onClick={() => setEditingProj(null)}
                  className="rounded-xl border border-line bg-bg-subtle px-4 py-2 text-xs font-semibold text-ink-muted hover:text-ink"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-5 py-2 text-xs font-semibold text-accent-ink hover:brightness-110 disabled:opacity-60"
                >
                  {savingEdit && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  )}
                  {savingEdit ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {reportingProj && (
        <SubmissionReportModal
          open={Boolean(reportingProj)}
          targetType="PROJECT"
          targetId={reportingProj.id}
          targetTitle={reportingProj.title}
          onClose={() => setReportingProj(null)}
          onSubmitted={(report) => {
            setProjects((prev) =>
              prev.map((row) =>
                row.id === reportingProj.id
                  ? {
                      ...row,
                      reviewStatus: "CHANGES_REQUESTED",
                      reports: [report, ...row.reports],
                    }
                  : row
              )
            );
            setMessage(`Report submitted on "${reportingProj.title}".`);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}
