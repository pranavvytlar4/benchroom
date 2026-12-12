"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  History,
  Trash2,
  Upload,
} from "lucide-react";
import { ShareButton } from "@/components/share-button";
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
    version: number;
    downloadCount: number;
    allowDownload: boolean;
    approved: boolean;
    uploaderName: string;
    uploaderUsername: string | null;
    subjectId: string | null;
    subjectName: string | null;
    semesterLabel?: string | null;
    previewUrl: string;
    versions: VersionRow[];
  };
  canEdit: boolean;
  canApprove: boolean;
  canDelete: boolean;
  allowPublicShareLinks: boolean;
  permanentPath: string;
}

export function ContentDetailView({
  organizationId,
  item,
  canEdit,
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
  const [error, setError] = useState<string | null>(null);

  const isPdf =
    item.mimeType.includes("pdf") ||
    item.fileName.toLowerCase().endsWith(".pdf");
  const isImage = item.mimeType.startsWith("image/");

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
    window.open(json.downloadUrl, "_blank", "noopener,noreferrer");
  }

  async function handleReplaceFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const presignRes = await fetch(
        `/api/org/${organizationId}/uploads/presign`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contentType: item.type,
            fileName: file.name,
            mimeType: file.type || "application/octet-stream",
            sizeBytes: file.size,
            nodeLevel: "ORG",
            nodeId: organizationId,
          }),
        }
      );
      const presign = await presignRes.json();
      if (!presignRes.ok) {
        setError(presign.error || "File validation failed.");
        return;
      }

      const putRes = await fetch(presign.uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": file.type || "application/octet-stream" },
        body: file,
      });
      if (!putRes.ok) {
        setError("Failed to upload replacement file.");
        return;
      }

      const patchRes = await fetch(`/api/content/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          newVersion: {
            fileUrl: presign.fileUrl,
            fileName: file.name,
            mimeType: file.type || "application/octet-stream",
            fileSizeBytes: file.size,
          },
        }),
      });
      if (!patchRes.ok) {
        const err = await patchRes.json();
        setError(err.error || "Failed to save new version.");
        return;
      }

      router.refresh();
    } finally {
      setUploading(false);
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
      title: "Archive this item?",
      description:
        "This item will be hidden from the active Content Library.",
      confirmLabel: "Archive",
      danger: true,
    });
    if (!ok) return;
    const res = await fetch(`/api/content/${item.id}`, { method: "DELETE" });
    if (res.ok) {
      router.push("/content");
      router.refresh();
    }
  }

  return (
    <div className="space-y-6">
      <Link
        href="/content"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Back to Content Library
      </Link>

      {error && (
        <p className="rounded-xl bg-red-50 px-4 py-2.5 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </p>
      )}

      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 sm:flex-row sm:items-start dark:border-slate-800 dark:bg-slate-900">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
              {item.type}
            </span>
            <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs dark:bg-slate-800">
              v{item.version}
            </span>
            {item.semesterLabel && (
              <span className="rounded-md bg-cyan-50 px-2 py-0.5 text-xs font-semibold text-cyan-700 dark:bg-cyan-950/60 dark:text-cyan-300">
                {item.semesterLabel}
              </span>
            )}
            {approved && (
              <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                <CheckCircle2 className="h-3 w-3" /> Approved
              </span>
            )}
          </div>
          <h1 className="text-2xl font-bold">{item.title}</h1>
          {item.description && (
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {item.description}
            </p>
          )}
          <p className="text-xs text-slate-500">
            {item.fileName} · {(item.fileSizeBytes / 1024).toFixed(1)} KB ·{" "}
            {downloadCount} downloads · Uploaded by{" "}
            <Link
              href={item.uploaderUsername ? `/u/${item.uploaderUsername}` : "#"}
              className="font-medium hover:underline"
            >
              {item.uploaderName}
            </Link>
            {item.subjectId && item.subjectName && (
              <>
                {" "}
                ·{" "}
                <Link
                  href={`/subjects/${item.subjectId}`}
                  className="text-indigo-600 hover:underline"
                >
                  {item.subjectName}
                </Link>
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(item.allowDownload || canEdit) && (
            <button
              type="button"
              onClick={() => void handleDownload()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-700 dark:bg-slate-100 dark:text-slate-900"
            >
              <Download className="h-3.5 w-3.5" /> Download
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
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium hover:bg-slate-100 dark:border-slate-700"
            >
              {approved ? "Unapprove" : "Approve"}
            </button>
          )}
          {canDelete && (
            <button
              type="button"
              onClick={() => void handleDelete()}
              className="rounded-xl border border-red-200 p-2 text-red-600 hover:bg-red-50 dark:border-red-900/50"
              title="Archive item"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-sm font-semibold">In-Browser Preview</h2>
        <div className="mt-3 overflow-hidden rounded-xl border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-950">
          {isPdf ? (
            <iframe
              src={item.previewUrl}
              title={item.title}
              className="h-[540px] w-full"
            />
          ) : isImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={item.previewUrl}
              alt={item.title}
              className="mx-auto max-h-[540px] object-contain"
            />
          ) : (
            <div className="p-8 text-center text-sm text-slate-500">
              Direct inline preview is available for PDFs and images. Use the
              Download button above to open <span className="font-mono">{item.fileName}</span>.
            </div>
          )}
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-indigo-600" />
            <h2 className="text-sm font-semibold">
              Version History ({item.versions.length})
            </h2>
          </div>

          {canEdit && (
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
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
              className="flex items-center justify-between rounded-xl border border-slate-100 px-3 py-2 text-xs dark:border-slate-800"
            >
              <div>
                <span className="font-mono font-semibold">
                  v{v.versionNumber}
                </span>{" "}
                · {v.fileName} · {(v.fileSizeBytes / 1024).toFixed(1)} KB · by{" "}
                {v.uploaderName}
              </div>
              {item.allowDownload && (
                <a
                  href={v.previewUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold text-indigo-600 hover:underline"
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
