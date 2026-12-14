"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  History,
  Loader2,
  Pencil,
  Trash2,
  Upload,
} from "lucide-react";
import { PptxSlideViewer } from "@/components/pptx-slide-viewer";
import { ShareButton } from "@/components/share-button";
import { UploadedAt } from "@/components/uploaded-at";
import type { SubmissionReportItem } from "@/components/submission-report-modal";
import { SubmissionReportsPanel } from "@/components/submission-reports-panel";
import {
  triggerBrowserDownload,
  uploadOrgFile,
} from "@/lib/client-upload";
import { StudioSelect } from "@/components/ui/studio-select";
import { UndoBanner } from "@/components/ui/undo-banner";
import { useStudioDialog } from "@/components/ui/studio-dialog";

interface VersionRow {
  id: string;
  versionNumber: number;
  fileName: string;
  fileSizeBytes: number;
  uploaderName: string;
  createdAt: string;
  previewUrl: string;
}

interface ContentDetailViewProps {
  organizationId: string;
  item: {
    id: string;
    type: "NOTE" | "DOCUMENT" | "PPT";
    title: string;
    description: string | null;
    fileName: string;
    mimeType: string;
    fileSizeBytes: number;
    unitTag: string | null;
    category: string;
    tags: string[];
    visibility: "SECTION" | "DEPARTMENT" | "ORGANIZATION";
    version: number;
    downloadCount: number;
    allowDownload: boolean;
    approved: boolean;
    uploaderName: string;
    uploaderUsername: string | null;
    uploaderRollNumber?: string | null;
    sectionId: string | null;
    subjectId: string | null;
    subjectName: string | null;
    semesterLabel?: string | null;
    previewUrl: string;
    createdAt: string;
    updatedAt?: string;
    versions: VersionRow[];
    reports: SubmissionReportItem[];
  };
  isOwner: boolean;
  isFaculty?: boolean;
  canPublishOrgWide?: boolean;
  canEdit: boolean;
  canDownload: boolean;
  canReport: boolean;
  canApprove: boolean;
  canDelete: boolean;
  allowPublicShareLinks: boolean;
  permanentPath: string;
}

export function ContentDetailView({
  organizationId,
  item,
  isOwner,
  isFaculty = false,
  canPublishOrgWide = false,
  canEdit,
  canDownload,
  canReport,
  canApprove,
  canDelete,
  allowPublicShareLinks,
  permanentPath,
}: ContentDetailViewProps) {
  const router = useRouter();
  const dialog = useStudioDialog();
  const [downloadCount, setDownloadCount] = useState(item.downloadCount);
  const [approved, setApproved] = useState(item.approved);
  const [uploading, setUploading] = useState(false);
  const [editing, setEditing] = useState(false);
  const [savingMeta, setSavingMeta] = useState(false);
  const [title, setTitle] = useState(item.title);
  const [description, setDescription] = useState(item.description ?? "");
  const [unitTag, setUnitTag] = useState(item.unitTag ?? "");
  const [visibility, setVisibility] = useState(item.visibility);
  const [allowDownload, setAllowDownload] = useState(item.allowDownload);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [archived, setArchived] = useState(false);
  const [restoring, setRestoring] = useState(false);

  const backHref = item.type === "PPT" ? "/ppt" : "/content";
  const backLabel = item.type === "PPT" ? "Back to PPT" : "Back to Content Library";

  async function handleDownload() {
    setError(null);
    const res = await fetch(`/api/content/${item.id}/download`, {
      method: "POST",
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Download unavailable.");
      return;
    }
    setDownloadCount((c) => c + 1);
    triggerBrowserDownload(json.downloadUrl, json.fileName || item.fileName);
  }

  async function handleSaveMetadata(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setSavingMeta(true);
    try {
      const res = await fetch(`/api/content/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          description,
          unitTag,
          visibility: isFaculty ? visibility : "SECTION",
          allowDownload,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Unable to save changes.");
        return;
      }
      setEditing(false);
      setMessage("Updated details.");
      router.refresh();
    } finally {
      setSavingMeta(false);
    }
  }

  async function handleReplaceFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    setMessage(null);
    try {
      const uploaded = await uploadOrgFile({
        organizationId,
        contentType: item.type,
        file,
        nodeLevel: item.sectionId ? "SECTION" : "ORG",
        nodeId: item.sectionId || organizationId,
      });

      const patchRes = await fetch(`/api/content/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          newVersion: uploaded,
        }),
      });
      if (!patchRes.ok) {
        const err = await patchRes.json();
        setError(err.error || "Failed to save new version.");
        return;
      }

      setMessage(`Uploaded new version (${file.name}).`);
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to save new version."
      );
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  async function handleToggleApprove() {
    const res = await fetch(`/api/content/${item.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ approved: !approved }),
    });
    if (res.ok) {
      setApproved(!approved);
      router.refresh();
    }
  }

  async function handleDelete() {
    const ok = await dialog.confirm({
      title: `Archive this ${item.type === "PPT" ? "PPT" : "item"}?`,
      description: `This ${item.type === "PPT" ? "PPT" : "item"} will be hidden from active listings. You can undo immediately afterward.`,
      confirmLabel: "Archive",
      danger: true,
    });
    if (!ok) return;
    setError(null);
    const res = await fetch(`/api/content/${item.id}`, { method: "DELETE" });
    if (res.ok) {
      setArchived(true);
      setMessage(
        `Archived ${item.type === "PPT" ? "PPT" : "item"} "${title}". Click Undo Archive below to restore it, or use Back to return.`
      );
      router.refresh();
    } else {
      const json = await res.json().catch(() => ({}));
      setError(json.error || "Unable to archive this item.");
    }
  }

  async function handleUndoArchive() {
    setError(null);
    setRestoring(true);
    try {
      const res = await fetch(`/api/content/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ archived: false }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || "Unable to restore this item.");
        return;
      }
      setArchived(false);
      setMessage(`Restored "${title}" back to active listings.`);
      router.refresh();
    } finally {
      setRestoring(false);
    }
  }

  return (
    <div className="space-y-6">
      <Link
        href={backHref}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-ink"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> {backLabel}
      </Link>

      {archived && (
        <UndoBanner
          label={`This ${item.type === "PPT" ? "PPT" : "item"} is currently archived and hidden from active listings.`}
          undoLabel="Undo Archive"
          busy={restoring}
          shortcutHint=""
          onUndo={() => void handleUndoArchive()}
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

      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-line bg-bg-elev p-6 sm:flex-row sm:items-start">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-accent/15 px-2 py-0.5 text-xs font-semibold text-accent">
              {item.type}
            </span>
            <span className="rounded-md bg-bg-subtle px-2 py-0.5 font-mono text-xs text-ink-muted">
              v{item.version}
            </span>
            {item.semesterLabel && (
              <span className="rounded-md bg-cyan-500/15 px-2 py-0.5 text-xs font-semibold text-cyan-400">
                {item.semesterLabel}
              </span>
            )}
            {approved && (
              <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-2 py-0.5 text-xs font-semibold text-emerald-400">
                <CheckCircle2 className="h-3 w-3" /> Approved
              </span>
            )}
          </div>
          <h1 className="text-2xl font-bold text-ink">{title}</h1>
          {description && (
            <p className="text-sm text-ink-muted">{description}</p>
          )}
          <p className="text-xs text-ink-muted">
            {item.fileName} · {(item.fileSizeBytes / 1024).toFixed(1)} KB ·{" "}
            {downloadCount} downloads · Uploaded by{" "}
            <Link
              href={item.uploaderUsername ? `/u/${item.uploaderUsername}` : "#"}
              className="font-medium text-ink hover:underline"
            >
              {item.uploaderName}
            </Link>
            {item.uploaderRollNumber ? ` (${item.uploaderRollNumber})` : ""}{" "}
            <UploadedAt value={item.createdAt} prefix="on" />
            {item.updatedAt && item.updatedAt !== item.createdAt && (
              <>
                {" "}
                · <UploadedAt value={item.updatedAt} prefix="Updated" />
              </>
            )}
            {item.subjectId && item.subjectName && (
              <>
                {" "}
                ·{" "}
                <Link
                  href={`/subjects/${item.subjectId}`}
                  className="text-accent hover:underline"
                >
                  {item.subjectName}
                </Link>
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canDownload && (
            <button
              type="button"
              onClick={() => void handleDownload()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-3.5 py-2 text-xs font-semibold text-accent-ink transition hover:brightness-110"
            >
              <Download className="h-3.5 w-3.5" /> Download
            </button>
          )}
          {canEdit && (
            <button
              type="button"
              onClick={() => setEditing((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-bg-subtle px-3 py-2 text-xs font-semibold text-ink transition hover:border-accent/50"
            >
              <Pencil className="h-3.5 w-3.5" />
              {editing ? "Close Edit" : "Edit"}
            </button>
          )}
          <ShareButton
            organizationId={organizationId}
            targetType={item.type}
            targetId={item.id}
            permanentPath={permanentPath}
            allowPublicShareLinks={allowPublicShareLinks}
          />
          {canApprove && (
            <button
              type="button"
              onClick={() => void handleToggleApprove()}
              className="rounded-xl border border-line px-3 py-2 text-xs font-medium text-ink hover:bg-bg-subtle"
            >
              {approved ? "Unapprove" : "Approve"}
            </button>
          )}
          {canDelete && (
            <button
              type="button"
              onClick={() => void handleDelete()}
              className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-2 text-rose-400 hover:bg-rose-500/20"
              title="Archive item"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {editing && canEdit && (
        <form
          onSubmit={handleSaveMetadata}
          className="space-y-4 rounded-2xl border border-accent/35 bg-bg-elev p-5"
        >
          <h2 className="text-sm font-semibold text-ink">
            Edit {item.type === "PPT" ? "PPT" : "Content"} Details
          </h2>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-ink-muted">
                Title *
              </label>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="mt-1 w-full rounded-xl border border-line bg-bg-subtle px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-muted">
                Unit / Topic Tag
              </label>
              <input
                value={unitTag}
                onChange={(e) => setUnitTag(e.target.value)}
                className="mt-1 w-full rounded-xl border border-line bg-bg-subtle px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-ink-muted">
                Description
              </label>
              <input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="mt-1 w-full rounded-xl border border-line bg-bg-subtle px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-muted">
                Visibility
              </label>
              <StudioSelect
                value={isFaculty ? visibility : "SECTION"}
                onChange={(e) =>
                  setVisibility(
                    e.target.value as "SECTION" | "DEPARTMENT" | "ORGANIZATION"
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

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-ink">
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
              disabled={savingMeta}
              className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-accent-ink hover:brightness-110 disabled:opacity-60"
            >
              {savingMeta && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {savingMeta ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </form>
      )}

      {item.type === "PPT" && (
        <SubmissionReportsPanel
          targetType="PPT"
          targetId={item.id}
          targetTitle={title}
          initialReports={item.reports}
          canReport={canReport}
          isOwnerOrTeam={isOwner}
        />
      )}

      <div className="rounded-2xl border border-line bg-bg-elev p-5">
        <h2 className="text-sm font-semibold text-ink">In-Browser Preview</h2>
        <div className="mt-3 overflow-hidden rounded-xl border border-line bg-bg-subtle/60">
          <PptxSlideViewer
            previewEndpoint={`/api/content/${item.id}/preview`}
            fileName={item.fileName}
            mimeType={item.mimeType}
            fallbackPreviewUrl={item.previewUrl}
            title={title}
          />
        </div>
      </div>

      <div className="rounded-2xl border border-line bg-bg-elev p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-accent" />
            <h2 className="text-sm font-semibold text-ink">
              Version History ({item.versions.length})
            </h2>
          </div>

          {canEdit && (
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-line px-3 py-1.5 text-xs font-semibold text-ink hover:bg-bg-subtle">
              <Upload className="h-3.5 w-3.5" />
              {uploading ? "Uploading..." : "Replace File (New Version)"}
              <input
                type="file"
                disabled={uploading}
                onChange={(e) => void handleReplaceFile(e)}
                className="hidden"
              />
            </label>
          )}
        </div>

        <div className="mt-3 space-y-2">
          {item.versions.map((v) => (
            <div
              key={v.id}
              className="flex items-center justify-between rounded-xl border border-line px-3 py-2 text-xs"
            >
              <div>
                <span className="font-mono font-semibold text-ink">
                  v{v.versionNumber}
                </span>{" "}
                · {v.fileName} · {(v.fileSizeBytes / 1024).toFixed(1)} KB · by{" "}
                {v.uploaderName} · <UploadedAt value={v.createdAt} />
              </div>
              {canDownload && (
                <a
                  href={v.previewUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold text-accent hover:underline"
                >
                  Open
                </a>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
