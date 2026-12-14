"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Check,
  Crown,
  Download,
  ExternalLink,
  FileArchive,
  FileText,
  Loader2,
  MessageSquare,
  Pencil,
  Presentation,
  Search,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import { PptxSlideViewer } from "@/components/pptx-slide-viewer";
import { ShareButton } from "@/components/share-button";
import { UploadedAt } from "@/components/uploaded-at";
import type { SubmissionReportItem } from "@/components/submission-report-modal";
import { SubmissionReportsPanel } from "@/components/submission-reports-panel";
import { FileDropzone } from "@/components/ui/file-dropzone";
import { useStudioDialog } from "@/components/ui/studio-dialog";
import { StudioSelect } from "@/components/ui/studio-select";
import {
  triggerBrowserDownload,
  uploadOrgFile,
} from "@/lib/client-upload";
import { ALLOWED_EXTENSIONS_BY_UPLOAD_KIND } from "@/lib/upload-rules";

interface TeamMemberRow {
  id: string;
  userId: string;
  name: string;
  username: string | null;
  rollNumber: string | null;
  role: "LEAD" | "MEMBER";
  status: "INVITED" | "ACCEPTED" | "DECLINED";
}

interface ReviewCommentRow {
  id: string;
  authorName: string;
  authorUsername: string | null;
  body: string;
  reviewAction: string;
  createdAt: string;
}

interface SearchUserCandidate {
  user: {
    id: string;
    name: string;
    username: string | null;
    email?: string | null;
  };
  rollNumber: string | null;
  role: { name: string };
}

interface ProjectDetailClientProps {
  organizationId: string;
  currentUserId: string;
  project: {
    id: string;
    sectionId: string;
    title: string;
    description: string;
    domain: string;
    techStack: string[];
    githubUrl: string | null;
    githubZipUrl: string | null;
    demoUrl: string | null;
    projectFileUrl: string | null;
    projectFileName: string | null;
    projectFileMimeType: string | null;
    projectFilePreviewUrl: string | null;
    pptUrl: string | null;
    pptFileName: string | null;
    pptMimeType: string | null;
    pptPreviewUrl: string | null;
    reportUrl: string | null;
    reportFileName: string | null;
    reportMimeType: string | null;
    reportPreviewUrl: string | null;
    downloadCount: number;
    status: "IDEA" | "IN_PROGRESS" | "SUBMITTED" | "COMPLETED";
    reviewStatus: string;
    visibility: "TEAM_ONLY" | "SECTION" | "DEPARTMENT" | "ORGANIZATION";
    maxTeamSize: number;
    sectionLabel: string;
    subjectName: string | null;
    mentorName: string | null;
    uploaderName: string;
    uploaderUsername: string | null;
    uploaderRollNumber: string | null;
    createdAt: string;
    updatedAt?: string;
  };
  initialMembers: TeamMemberRow[];
  initialComments: ReviewCommentRow[];
  initialReports: SubmissionReportItem[];
  canEdit: boolean;
  isFaculty?: boolean;
  canPublishOrgWide?: boolean;
  canReview: boolean;
  canReport: boolean;
  canChangeTeamLimit: boolean;
  canDelete?: boolean;
  allowPublicShareLinks: boolean;
  maxUploadMb: number;
  defaultTab?: "overview" | "team";
}

export function ProjectDetailClient({
  organizationId,
  currentUserId,
  project,
  initialMembers,
  initialComments,
  initialReports,
  canEdit,
  isFaculty = false,
  canPublishOrgWide = false,
  canReview,
  canReport,
  canChangeTeamLimit,
  canDelete = false,
  allowPublicShareLinks,
  maxUploadMb,
  defaultTab = "overview",
}: ProjectDetailClientProps) {
  const router = useRouter();
  const dialog = useStudioDialog();
  const [deletingProject, setDeletingProject] = useState(false);
  const [tab, setTab] = useState<"overview" | "team">(defaultTab);
  const [status, setStatus] = useState(project.status);
  const [reviewStatus, setReviewStatus] = useState(project.reviewStatus);
  const [maxTeamSize, setMaxTeamSize] = useState(project.maxTeamSize);
  const [downloadCount, setDownloadCount] = useState(project.downloadCount);
  const [members, setMembers] = useState(initialMembers);
  const [comments, setComments] = useState(initialComments);

  // Edit project state
  const [editing, setEditing] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editTitle, setEditTitle] = useState(project.title);
  const [editDescription, setEditDescription] = useState(project.description);
  const [editDomain, setEditDomain] = useState(project.domain);
  const [editTechStackRaw, setEditTechStackRaw] = useState(
    project.techStack.join(", ")
  );
  const [editGithubUrl, setEditGithubUrl] = useState(project.githubUrl ?? "");
  const [editDemoUrl, setEditDemoUrl] = useState(project.demoUrl ?? "");
  const [editVisibility, setEditVisibility] = useState(project.visibility);
  const [editProjectFile, setEditProjectFile] = useState<File | null>(null);
  const [editPptFile, setEditPptFile] = useState<File | null>(null);
  const [editReportFile, setEditReportFile] = useState<File | null>(null);

  // Team search & invite
  const [searchQuery, setSearchQuery] = useState("");
  const [candidates, setCandidates] = useState<SearchUserCandidate[]>([]);
  const [inviteQuery, setInviteQuery] = useState("");

  // Review comment
  const [commentBody, setCommentBody] = useState("");
  const [reviewAction, setReviewAction] = useState<
    "COMMENT" | "APPROVE" | "REQUEST_CHANGES"
  >("COMMENT");

  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const myMember = members.find((m) => m.userId === currentUserId);
  const isAcceptedMember = myMember?.status === "ACCEPTED";
  const isLead = isAcceptedMember && myMember?.role === "LEAD";

  async function uploadProjectAsset(
    selectedFile: File,
    kind: "PROJECT_FILE" | "PROJECT_PPT" | "PROJECT_REPORT"
  ) {
    const uploaded = await uploadOrgFile({
      organizationId,
      contentType: kind,
      file: selectedFile,
      nodeLevel: "SECTION",
      nodeId: project.sectionId,
    });
    return {
      url: uploaded.fileUrl,
      fileName: uploaded.fileName,
      mimeType: uploaded.mimeType,
      sizeBytes: uploaded.fileSizeBytes,
    };
  }

  async function handleSaveProjectEdit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setSavingEdit(true);

    try {
      const [uploadedProject, uploadedPpt, uploadedReport] = await Promise.all([
        editProjectFile
          ? uploadProjectAsset(editProjectFile, "PROJECT_FILE")
          : Promise.resolve(null),
        editPptFile
          ? uploadProjectAsset(editPptFile, "PROJECT_PPT")
          : Promise.resolve(null),
        editReportFile
          ? uploadProjectAsset(editReportFile, "PROJECT_REPORT")
          : Promise.resolve(null),
      ]);

      const res = await fetch(`/api/projects/${project.id}`, {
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

      setEditing(false);
      setEditProjectFile(null);
      setEditPptFile(null);
      setEditReportFile(null);
      setMessage("Saved project updates.");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save project.");
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleDownload(kind: "file" | "ppt" | "report" | "github") {
    setError(null);
    const res = await fetch(`/api/projects/${project.id}/download`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Download unavailable.");
      return;
    }
    setDownloadCount((c) => c + 1);
    triggerBrowserDownload(
      json.downloadUrl,
      json.fileName || "project-download",
      kind === "github"
    );
  }

  async function handleStatusUpdate(nextStatus: typeof status) {
    setError(null);
    const res = await fetch(`/api/projects/${project.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Unable to update status.");
      return;
    }
    setStatus(nextStatus);
    router.refresh();
  }

  async function handleUpdateLimit() {
    setError(null);
    const res = await fetch(`/api/projects/${project.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ maxTeamSize }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Unable to update team size limit.");
      return;
    }
    setMessage(`Max team size set to ${maxTeamSize}.`);
  }

  async function handleSearchUsers(q: string) {
    setSearchQuery(q);
    if (!q.trim()) {
      setCandidates([]);
      return;
    }
    const res = await fetch(
      `/api/org/${organizationId}/users/search?q=${encodeURIComponent(q)}`
    );
    const json = await res.json();
    if (res.ok) {
      setCandidates(json.users ?? []);
    }
  }

  async function handleInvite(payload: { userId?: string; query?: string }) {
    setError(null);
    setMessage(null);
    const res = await fetch(`/api/projects/${project.id}/team`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Unable to invite teammate.");
      return;
    }
    setInviteQuery("");
    setSearchQuery("");
    setCandidates([]);
    if (
      json.emailDelivery?.ok &&
      json.emailDelivery?.provider !== "dev-preview"
    ) {
      setMessage(
        `Teammate invited and email sent via ${String(json.emailDelivery.provider).toUpperCase()}!`
      );
    } else if (json.emailDelivery && !json.emailDelivery.ok) {
      setMessage(
        `Teammate invited (in-app notification sent, email delivery failed: ${json.emailDelivery.error ?? "check mail config"}).`
      );
    } else {
      setMessage(
        "Teammate invited! Configure SMTP or Resend env vars to also deliver emails."
      );
    }
    router.refresh();
    setMembers((prev) => [
      ...prev.filter((m) => m.id !== json.member.id),
      {
        id: json.member.id,
        userId: json.member.user.id,
        name: json.member.user.name,
        username: json.member.user.username,
        rollNumber: null,
        role: "MEMBER",
        status: "INVITED",
      },
    ]);
  }

  async function handleTeamAction(
    memberId: string,
    action: "ACCEPT" | "DECLINE" | "TRANSFER_LEAD" | "REMOVE" | "LEAVE"
  ) {
    setError(null);
    const res = await fetch(`/api/projects/${project.id}/team/${memberId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Action failed.");
      return;
    }

    if (action === "REMOVE" || action === "LEAVE") {
      setMembers((prev) => prev.filter((m) => m.id !== memberId));
    } else if (action === "ACCEPT") {
      setMembers((prev) =>
        prev.map((m) => (m.id === memberId ? { ...m, status: "ACCEPTED" } : m))
      );
    } else if (action === "DECLINE") {
      setMembers((prev) =>
        prev.map((m) => (m.id === memberId ? { ...m, status: "DECLINED" } : m))
      );
    } else if (action === "TRANSFER_LEAD") {
      setMembers((prev) =>
        prev.map((m) =>
          m.id === memberId
            ? { ...m, role: "LEAD" }
            : m.role === "LEAD"
              ? { ...m, role: "MEMBER" }
              : m
        )
      );
    }
    router.refresh();
  }

  async function handlePostReview(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const res = await fetch(`/api/projects/${project.id}/reviews`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body: commentBody, reviewAction }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Unable to post comment.");
      return;
    }
    setComments((prev) => [
      {
        id: json.comment.id,
        authorName: json.comment.author.name,
        authorUsername: json.comment.author.username,
        body: json.comment.body,
        reviewAction: json.comment.reviewAction,
        createdAt: json.comment.createdAt,
      },
      ...prev,
    ]);
    if (reviewAction === "APPROVE") setReviewStatus("APPROVED");
    if (reviewAction === "REQUEST_CHANGES")
      setReviewStatus("CHANGES_REQUESTED");
    setCommentBody("");
    router.refresh();
  }

  async function handleDeleteProject() {
    const ok = await dialog.confirm({
      title: `Delete "${project.title}"?`,
      description:
        "This removes the project and its team workspace from active projects.",
      confirmLabel: "Delete Project",
      danger: true,
    });
    if (!ok) return;

    setError(null);
    setDeletingProject(true);
    try {
      const res = await fetch(`/api/projects/${project.id}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Unable to delete project.");
        return;
      }
      router.push("/projects");
      router.refresh();
    } finally {
      setDeletingProject(false);
    }
  }

  return (
    <div className="space-y-6">
      <Link
        href="/projects"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-ink"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Back to Projects
      </Link>

      {myMember?.status === "INVITED" && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-accent/35 bg-accent/10 p-4">
          <p className="text-sm font-medium text-ink">
            You have been invited to join this project team!
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void handleTeamAction(myMember.id, "ACCEPT")}
              className="inline-flex items-center gap-1 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-accent-ink"
            >
              <Check className="h-3.5 w-3.5" /> Accept
            </button>
            <button
              type="button"
              onClick={() => void handleTeamAction(myMember.id, "DECLINE")}
              className="inline-flex items-center gap-1 rounded-lg border border-line bg-bg-elev px-3 py-1.5 text-xs font-semibold text-ink hover:bg-bg-subtle"
            >
              <X className="h-3.5 w-3.5" /> Decline
            </button>
          </div>
        </div>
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

      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-line bg-bg-elev p-6 sm:flex-row sm:items-start">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-accent/15 px-2 py-0.5 text-xs font-semibold text-accent">
              {status}
            </span>
            <span className="rounded-md bg-bg-subtle px-2 py-0.5 text-xs font-semibold text-ink-muted">
              Review: {reviewStatus}
            </span>
            <span className="rounded-md bg-bg-subtle px-2 py-0.5 font-mono text-xs text-ink-muted">
              {downloadCount} downloads
            </span>
          </div>
          <h1 className="text-2xl font-bold text-ink">{editTitle}</h1>
          <p className="text-xs text-ink-muted">
            Uploaded by{" "}
            <Link
              href={
                project.uploaderUsername ? `/u/${project.uploaderUsername}` : "#"
              }
              className="font-semibold text-ink hover:underline"
            >
              {project.uploaderName}
            </Link>
            {project.uploaderRollNumber
              ? ` (${project.uploaderRollNumber})`
              : ""}{" "}
            <UploadedAt value={project.createdAt} prefix="on" />
            {project.updatedAt && project.updatedAt !== project.createdAt && (
              <>
                {" "}
                · <UploadedAt value={project.updatedAt} prefix="Updated" />
              </>
            )}{" "}
            · {editDomain} · {project.sectionLabel}
            {project.subjectName ? ` · ${project.subjectName}` : ""}
            {project.mentorName ? ` · Mentor: ${project.mentorName}` : ""}
          </p>
          <p className="text-sm text-ink-muted">{editDescription}</p>
          <div className="flex flex-wrap gap-1.5 pt-1">
            {editTechStackRaw
              .split(",")
              .map((t) => t.trim())
              .filter(Boolean)
              .map((t) => (
                <span
                  key={t}
                  className="rounded bg-bg-subtle px-2 py-0.5 font-mono text-xs text-ink-muted"
                >
                  {t}
                </span>
              ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {project.githubUrl && (
            <a
              href={project.githubUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-bg-subtle px-3.5 py-2 text-xs font-semibold text-ink hover:border-accent/50"
            >
              GitHub Repo <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
          {project.githubZipUrl && (
            <button
              type="button"
              onClick={() => void handleDownload("github")}
              className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-3.5 py-2 text-xs font-semibold text-accent-ink hover:brightness-110"
            >
              <Download className="h-3.5 w-3.5" /> Download Repo ZIP
            </button>
          )}
          {canEdit && (
            <button
              type="button"
              onClick={() => setEditing((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-bg-subtle px-3 py-2 text-xs font-semibold text-ink hover:border-accent/50"
            >
              <Pencil className="h-3.5 w-3.5" />
              {editing ? "Close Edit" : "Edit Project"}
            </button>
          )}
          <ShareButton
            organizationId={organizationId}
            targetType="PROJECT"
            targetId={project.id}
            permanentPath={`/projects/${project.id}`}
            allowPublicShareLinks={allowPublicShareLinks}
          />
          {canDelete && (
            <button
              type="button"
              disabled={deletingProject}
              onClick={() => void handleDeleteProject()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2 text-xs font-semibold text-rose-400 transition hover:bg-rose-500/20 disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {deletingProject ? "Deleting..." : "Delete"}
            </button>
          )}
        </div>
      </div>

      {editing && canEdit && (
        <form
          onSubmit={handleSaveProjectEdit}
          className="space-y-4 rounded-2xl border border-accent/35 bg-bg-elev p-5"
        >
          <h2 className="text-sm font-semibold text-ink">
            Edit Project &amp; Deliverables
          </h2>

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

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-ink-muted">
                GitHub Repo URL
              </label>
              <input
                type="url"
                value={editGithubUrl}
                onChange={(e) => setEditGithubUrl(e.target.value)}
                className="mt-1 w-full rounded-xl border border-line bg-bg-subtle px-3 py-2 text-xs text-ink focus:border-accent focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-muted">
                Demo Link
              </label>
              <input
                type="url"
                value={editDemoUrl}
                onChange={(e) => setEditDemoUrl(e.target.value)}
                className="mt-1 w-full rounded-xl border border-line bg-bg-subtle px-3 py-2 text-xs text-ink focus:border-accent focus:outline-none"
              />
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

          <div>
            <label className="block text-xs font-medium text-ink-muted">
              Tech Stack (comma-separated)
            </label>
            <input
              value={editTechStackRaw}
              onChange={(e) => setEditTechStackRaw(e.target.value)}
              className="mt-1 w-full rounded-xl border border-line bg-bg-subtle px-3 py-2 text-xs text-ink focus:border-accent focus:outline-none"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <FileDropzone
              file={editProjectFile}
              label={
                project.projectFileName
                  ? `Replace Project File (${project.projectFileName})`
                  : "Upload Project File / ZIP"
              }
              onFileSelect={setEditProjectFile}
              accept={ALLOWED_EXTENSIONS_BY_UPLOAD_KIND.PROJECT_FILE.map(
                (ext) => `.${ext}`
              ).join(",")}
              allowedExtensions={ALLOWED_EXTENSIONS_BY_UPLOAD_KIND.PROJECT_FILE}
              maxUploadMb={maxUploadMb}
              disabled={savingEdit}
            />
            <FileDropzone
              file={editPptFile}
              label={
                project.pptFileName
                  ? `Replace PPT (${project.pptFileName})`
                  : "Upload Project PPT"
              }
              onFileSelect={setEditPptFile}
              accept={ALLOWED_EXTENSIONS_BY_UPLOAD_KIND.PROJECT_PPT.map(
                (ext) => `.${ext}`
              ).join(",")}
              allowedExtensions={ALLOWED_EXTENSIONS_BY_UPLOAD_KIND.PROJECT_PPT}
              maxUploadMb={maxUploadMb}
              disabled={savingEdit}
            />
            <FileDropzone
              file={editReportFile}
              label={
                project.reportFileName
                  ? `Replace Report (${project.reportFileName})`
                  : "Upload Project Report"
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

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="rounded-xl border border-line bg-bg-subtle px-4 py-2 text-xs font-semibold text-ink-muted hover:text-ink"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingEdit}
              className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-5 py-2 text-xs font-semibold text-accent-ink hover:brightness-110 disabled:opacity-60"
            >
              {savingEdit && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {savingEdit ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </form>
      )}

      <SubmissionReportsPanel
        targetType="PROJECT"
        targetId={project.id}
        targetTitle={editTitle}
        initialReports={initialReports}
        canReport={canReport}
        isOwnerOrTeam={canEdit}
      />

      <div className="flex w-fit rounded-xl border border-line bg-bg-elev p-1">
        <button
          type="button"
          onClick={() => setTab("overview")}
          className={`rounded-lg px-4 py-1.5 text-xs font-semibold ${
            tab === "overview"
              ? "bg-accent text-accent-ink"
              : "text-ink-muted hover:text-ink"
          }`}
        >
          Overview, Files &amp; Reviews
        </button>
        <button
          type="button"
          onClick={() => setTab("team")}
          className={`rounded-lg px-4 py-1.5 text-xs font-semibold ${
            tab === "team"
              ? "bg-accent text-accent-ink"
              : "text-ink-muted hover:text-ink"
          }`}
        >
          Team ({members.filter((m) => m.status === "ACCEPTED").length}/
          {maxTeamSize})
        </button>
      </div>

      {tab === "overview" ? (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="space-y-4 rounded-2xl border border-line bg-bg-elev p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-ink">
                  Project Deliverables &amp; Downloads
                </h2>
                <span className="text-[11px] text-ink-muted">
                  Uploaded <UploadedAt value={project.createdAt} />
                  {project.updatedAt &&
                    project.updatedAt !== project.createdAt && (
                      <>
                        {" "}
                        · Updated <UploadedAt value={project.updatedAt} />
                      </>
                    )}
                </span>
              </div>
              {isAcceptedMember && (
                <div>
                  <label className="block text-xs font-medium text-ink-muted">
                    Update Project Status
                  </label>
                  <StudioSelect
                    value={status}
                    onChange={(e) =>
                      void handleStatusUpdate(e.target.value as typeof status)
                    }
                    className="mt-1"
                  >
                    <option value="IDEA">Idea</option>
                    <option value="IN_PROGRESS">In progress</option>
                    <option value="SUBMITTED">Submitted</option>
                    <option value="COMPLETED">Completed</option>
                  </StudioSelect>
                </div>
              )}

              <div className="space-y-2.5 text-xs">
                {project.githubUrl && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-bg-subtle/50 px-3 py-2.5">
                    <span className="truncate font-medium text-ink">
                      GitHub: {project.githubUrl}
                    </span>
                    <div className="flex items-center gap-2">
                      <a
                        href={project.githubUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-accent hover:underline"
                      >
                        Open <ExternalLink className="h-3 w-3" />
                      </a>
                      <button
                        type="button"
                        onClick={() => void handleDownload("github")}
                        className="inline-flex items-center gap-1 rounded-lg bg-accent px-2.5 py-1 font-semibold text-accent-ink"
                      >
                        <Download className="h-3 w-3" /> ZIP
                      </button>
                    </div>
                  </div>
                )}

                {project.projectFileUrl && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-bg-subtle/50 px-3 py-2.5">
                    <span className="inline-flex items-center gap-1.5 truncate font-medium text-ink">
                      <FileArchive className="h-3.5 w-3.5 text-accent" />
                      {project.projectFileName || "Project Archive"}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleDownload("file")}
                      className="inline-flex items-center gap-1 rounded-lg bg-accent px-2.5 py-1 font-semibold text-accent-ink"
                    >
                      <Download className="h-3 w-3" /> Download
                    </button>
                  </div>
                )}

                {project.pptUrl && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-bg-subtle/50 px-3 py-2.5">
                    <span className="inline-flex items-center gap-1.5 truncate font-medium text-ink">
                      <Presentation className="h-3.5 w-3.5 text-accent" />
                      {project.pptFileName || "Project Presentation"}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleDownload("ppt")}
                      className="inline-flex items-center gap-1 rounded-lg bg-accent px-2.5 py-1 font-semibold text-accent-ink"
                    >
                      <Download className="h-3 w-3" /> Download PPT
                    </button>
                  </div>
                )}

                {project.reportUrl && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-bg-subtle/50 px-3 py-2.5">
                    <span className="inline-flex items-center gap-1.5 truncate font-medium text-ink">
                      <FileText className="h-3.5 w-3.5 text-accent" />
                      {project.reportFileName || "Project Report"}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleDownload("report")}
                      className="inline-flex items-center gap-1 rounded-lg bg-accent px-2.5 py-1 font-semibold text-accent-ink"
                    >
                      <Download className="h-3 w-3" /> Download Report
                    </button>
                  </div>
                )}

                {project.demoUrl && (
                  <p className="pt-1">
                    <span className="font-semibold text-ink">Live Demo:</span>{" "}
                    <a
                      href={project.demoUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-accent hover:underline"
                    >
                      {project.demoUrl}
                    </a>
                  </p>
                )}
              </div>
            </div>

            <div className="space-y-4 rounded-2xl border border-line bg-bg-elev p-5">
              <div className="flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-accent" />
                <h2 className="text-base font-semibold text-ink">
                  Faculty Mentor Comments &amp; Reviews
                </h2>
              </div>

              <form onSubmit={handlePostReview} className="space-y-2">
                <textarea
                  required
                  rows={2}
                  value={commentBody}
                  onChange={(e) => setCommentBody(e.target.value)}
                  placeholder="Write feedback or review notes..."
                  className="w-full rounded-xl border border-line bg-bg-subtle p-2.5 text-sm text-ink focus:border-accent focus:outline-none"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {canReview ? (
                    <StudioSelect
                      value={reviewAction}
                      onChange={(e) =>
                        setReviewAction(
                          e.target.value as
                            | "COMMENT"
                            | "APPROVE"
                            | "REQUEST_CHANGES"
                        )
                      }
                      className="text-xs"
                    >
                      <option value="COMMENT">Comment only</option>
                      <option value="APPROVE">Approve project</option>
                      <option value="REQUEST_CHANGES">Request changes</option>
                    </StudioSelect>
                  ) : (
                    <span />
                  )}
                  <button
                    type="submit"
                    className="rounded-xl bg-accent px-4 py-1.5 text-xs font-semibold text-accent-ink hover:brightness-110"
                  >
                    Post
                  </button>
                </div>
              </form>

              <div className="space-y-2">
                {comments.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-xl border border-line p-3 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-ink">
                        {c.authorName}
                      </span>
                      <span className="rounded bg-bg-subtle px-1.5 py-0.5 text-[10px] font-medium text-ink-muted">
                        {c.reviewAction}
                      </span>
                    </div>
                    <p className="mt-1 text-ink-muted">{c.body}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {project.pptUrl && project.pptPreviewUrl && (
            <div className="rounded-2xl border border-line bg-bg-elev p-5">
              <h2 className="text-sm font-semibold text-ink">
                Attached Project PPT Preview
              </h2>
              <div className="mt-3 overflow-hidden rounded-xl border border-line bg-bg-subtle/60">
                <PptxSlideViewer
                  previewEndpoint={`/api/projects/${project.id}/preview?kind=ppt`}
                  fileName={project.pptFileName || "presentation.pptx"}
                  mimeType={project.pptMimeType || ""}
                  fallbackPreviewUrl={project.pptPreviewUrl}
                  title={`${project.title} PPT`}
                />
              </div>
            </div>
          )}

          {project.reportUrl && project.reportPreviewUrl && (
            <div className="rounded-2xl border border-line bg-bg-elev p-5">
              <h2 className="text-sm font-semibold text-ink">
                Attached Project Report Preview
              </h2>
              <div className="mt-3 overflow-hidden rounded-xl border border-line bg-bg-subtle/60">
                <PptxSlideViewer
                  previewEndpoint={`/api/projects/${project.id}/preview?kind=report`}
                  fileName={project.reportFileName || "report.pdf"}
                  mimeType={project.reportMimeType || ""}
                  fallbackPreviewUrl={project.reportPreviewUrl}
                  title={`${project.title} Report`}
                />
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {canChangeTeamLimit && (
            <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-bg-elev p-4">
              <span className="text-xs font-semibold text-ink">
                Faculty / HOD Team Size Limit:
              </span>
              <input
                type="number"
                min={1}
                max={20}
                value={maxTeamSize}
                onChange={(e) => setMaxTeamSize(Number(e.target.value) || 4)}
                className="w-20 rounded-lg border border-line bg-bg-subtle px-2.5 py-1 text-sm text-ink"
              />
              <button
                type="button"
                onClick={() => void handleUpdateLimit()}
                className="rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-accent-ink"
              >
                Save Limit
              </button>
            </div>
          )}

          {isLead && (
            <div className="space-y-3 rounded-2xl border border-line bg-bg-elev p-5">
              <h2 className="text-base font-semibold text-ink">
                Invite Teammates by Name, Username, Roll Number, or Email
              </h2>
              <div className="flex flex-wrap gap-2">
                <div className="relative min-w-[220px] flex-1">
                  <Search className="absolute left-3 top-2.5 h-4 w-4 text-ink-muted" />
                  <input
                    value={searchQuery}
                    onChange={(e) => void handleSearchUsers(e.target.value)}
                    placeholder="Search students by name, @username, roll number, or email..."
                    className="w-full rounded-lg border border-line bg-bg-subtle py-2 pl-9 pr-3 text-sm text-ink"
                  />
                </div>
                <div className="flex gap-2">
                  <input
                    value={inviteQuery}
                    onChange={(e) => setInviteQuery(e.target.value)}
                    placeholder="Username, roll, or email"
                    className="rounded-lg border border-line bg-bg-subtle px-3 py-2 text-sm text-ink"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      inviteQuery.trim() &&
                      void handleInvite({ query: inviteQuery.trim() })
                    }
                    className="inline-flex items-center gap-1 rounded-lg bg-accent px-3.5 py-2 text-xs font-semibold text-accent-ink"
                  >
                    <UserPlus className="h-3.5 w-3.5" /> Invite
                  </button>
                </div>
              </div>

              {candidates.length > 0 && (
                <div className="divide-y divide-line rounded-xl border border-line">
                  {candidates.map((c) => (
                    <div
                      key={c.user.id}
                      className="flex items-center justify-between px-3 py-2 text-xs"
                    >
                      <div>
                        <span className="font-semibold text-ink">
                          {c.user.name}
                        </span>{" "}
                        <span className="font-mono text-ink-muted">
                          @{c.user.username}
                          {c.rollNumber ? ` · ${c.rollNumber}` : ""}
                          {c.user.email ? ` · ${c.user.email}` : ""}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleInvite({ userId: c.user.id })}
                        className="rounded-lg bg-accent/15 px-2.5 py-1 font-semibold text-accent hover:bg-accent/25"
                      >
                        Send Invite
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="space-y-2 rounded-2xl border border-line bg-bg-elev p-5">
            <h2 className="text-base font-semibold text-ink">Team Roster</h2>
            {members.map((m) => (
              <div
                key={m.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line px-3 py-2.5 text-sm"
              >
                <div>
                  <Link
                    href={m.username ? `/u/${m.username}` : "#"}
                    className="font-semibold text-ink hover:text-accent"
                  >
                    {m.name}
                  </Link>
                  <p className="font-mono text-xs text-ink-muted">
                    @{m.username ?? "user"}
                    {m.rollNumber ? ` · ${m.rollNumber}` : ""} · {m.role} ·{" "}
                    {m.status}
                  </p>
                </div>

                <div className="flex items-center gap-2 text-xs">
                  {isLead &&
                    m.userId !== currentUserId &&
                    m.status === "ACCEPTED" && (
                      <button
                        type="button"
                        onClick={() =>
                          void handleTeamAction(m.id, "TRANSFER_LEAD")
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1 text-ink hover:bg-bg-subtle"
                      >
                        <Crown className="h-3.5 w-3.5 text-amber-500" /> Make
                        Lead
                      </button>
                    )}
                  {isLead && m.userId !== currentUserId && (
                    <button
                      type="button"
                      onClick={() => void handleTeamAction(m.id, "REMOVE")}
                      className="rounded-lg border border-rose-500/35 px-2.5 py-1 text-rose-400 hover:bg-rose-500/10"
                    >
                      Remove
                    </button>
                  )}
                  {m.userId === currentUserId &&
                    m.status === "ACCEPTED" &&
                    m.role !== "LEAD" && (
                      <button
                        type="button"
                        onClick={() => void handleTeamAction(m.id, "LEAVE")}
                        className="rounded-lg border border-rose-500/35 px-2.5 py-1 text-rose-400"
                      >
                        Leave Team
                      </button>
                    )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
