"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Calendar,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  Pencil,
  Trash2,
} from "lucide-react";
import { ScheduleDocumentViewer } from "@/components/schedule-document-preview";
import { ShareButton } from "@/components/share-button";
import { UploadedAt } from "@/components/uploaded-at";
import { FileDropzone } from "@/components/ui/file-dropzone";
import { SpotlightCard } from "@/components/ui/spotlight-card";
import { StudioSelect } from "@/components/ui/studio-select";
import { useStudioDialog } from "@/components/ui/studio-dialog";
import { uploadOrgFile } from "@/lib/client-upload";
import { buildGoogleCalendarUrl } from "@/lib/ics";
import type {
  ScheduleDocumentMeta,
  ScheduleEntry,
} from "@/lib/schedule-document";
import { SEMESTER_OPTIONS } from "@/lib/semesters";
import { ALLOWED_EXTENSIONS_BY_UPLOAD_KIND } from "@/lib/upload-rules";

interface ScheduleDetailItem {
  id: string;
  organizationId: string;
  nodeLevel: "ORG" | "REGULATION" | "DEPARTMENT" | "BATCH" | "YEAR" | "SECTION";
  sectionId: string | null;
  departmentId: string | null;
  type: "CLASS" | "EXAM" | "PROJECT";
  title: string;
  description: string | null;
  sectionLabel: string | null;
  subjectName: string | null;
  semesterNumber: number | null;
  semesterLabel: string | null;
  createdByName: string;
  createdAt: string;
  updatedAt?: string;
  entries: ScheduleEntry[];
  document:
    | (ScheduleDocumentMeta & {
        previewUrl: string;
        downloadUrl: string;
      })
    | null;
}

interface ScheduleDetailClientProps {
  initialSchedule: ScheduleDetailItem;
  canManage: boolean;
  allowPublicShareLinks: boolean;
  maxUploadMb: number;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function ScheduleDetailClient({
  initialSchedule,
  canManage,
  allowPublicShareLinks,
  maxUploadMb,
}: ScheduleDetailClientProps) {
  const router = useRouter();
  const dialog = useStudioDialog();
  const [schedule, setSchedule] = useState(initialSchedule);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [editType, setEditType] = useState(schedule.type);
  const [editTitle, setEditTitle] = useState(schedule.title);
  const [editDescription, setEditDescription] = useState(
    schedule.description ?? ""
  );
  const [editSemester, setEditSemester] = useState(
    schedule.semesterNumber ? String(schedule.semesterNumber) : ""
  );
  const [editEntries, setEditEntries] = useState<ScheduleEntry[]>(
    schedule.entries
  );
  const [replacementFile, setReplacementFile] = useState<File | null>(null);
  const [removeDocument, setRemoveDocument] = useState(false);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      let uploadedDoc: ScheduleDocumentMeta | undefined;
      if (replacementFile) {
        uploadedDoc = await uploadOrgFile({
          organizationId: schedule.organizationId,
          contentType: "SCHEDULE_DOCUMENT",
          file: replacementFile,
          nodeLevel: schedule.nodeLevel,
          nodeId:
            schedule.nodeLevel === "SECTION"
              ? schedule.sectionId
              : schedule.nodeLevel === "DEPARTMENT"
                ? schedule.departmentId
                : schedule.organizationId,
        });
      }

      const cleanedEntries = editEntries
        .filter((row) => row.title.trim())
        .map((row, idx) => ({
          ...row,
          id: row.id || `entry-${idx + 1}`,
          title: row.title.trim(),
          startIso: row.startIso
            ? new Date(row.startIso).toISOString()
            : new Date().toISOString(),
        }));

      const res = await fetch(`/api/schedules/${schedule.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: editType,
          title: editTitle,
          description: editDescription,
          semesterNumber: editSemester ? Number(editSemester) : null,
          entries: cleanedEntries,
          ...(uploadedDoc ? { document: uploadedDoc } : {}),
          ...(removeDocument && !uploadedDoc ? { removeDocument: true } : {}),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Unable to update schedule.");
        return;
      }

      setSchedule((prev) => ({
        ...prev,
        type: json.schedule.type,
        title: json.schedule.title,
        description: json.schedule.description,
        semesterNumber: json.schedule.semesterNumber ?? null,
        semesterLabel: json.schedule.semester?.label ?? prev.semesterLabel,
        entries: json.schedule.entries ?? cleanedEntries,
        document: json.schedule.document ?? null,
        updatedAt: json.schedule.updatedAt ?? prev.updatedAt,
      }));
      setEditing(false);
      setReplacementFile(null);
      setRemoveDocument(false);
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to save schedule changes."
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    const confirmed = await dialog.confirm({
      title: `Delete "${schedule.title}"?`,
      description:
        "This schedule and its attached schedule document will be removed for faculty and students.",
      confirmLabel: "Delete Schedule",
      danger: true,
    });
    if (!confirmed) return;

    setDeleting(true);
    setError(null);
    try {
      const res = await fetch(`/api/schedules/${schedule.id}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Unable to delete schedule.");
        return;
      }
      router.push("/schedules");
      router.refresh();
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-6">
      <Link
        href="/schedules"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted transition hover:text-ink"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Back to Schedule
      </Link>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-400">
          {error}
        </div>
      )}

      <SpotlightCard className="p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-xs font-semibold text-emerald-400">
                {schedule.type}
              </span>
              {schedule.semesterLabel && (
                <span className="rounded-md bg-cyan-500/15 px-2 py-0.5 text-xs font-semibold text-cyan-400">
                  {schedule.semesterLabel}
                </span>
              )}
              {schedule.document && (
                <span className="inline-flex items-center gap-1 rounded-md bg-accent/15 px-2 py-0.5 text-xs font-semibold text-accent">
                  <FileText className="h-3 w-3" /> Document Attached
                </span>
              )}
            </div>
            <h1 className="mt-2 text-2xl font-bold text-ink">{schedule.title}</h1>
            <p className="mt-1 text-xs text-ink-muted">
              {schedule.sectionLabel || "Organization-wide"}
              {schedule.subjectName ? ` · ${schedule.subjectName}` : ""} · Posted by{" "}
              {schedule.createdByName}{" "}
              <UploadedAt value={schedule.createdAt} prefix="on" />
              {schedule.updatedAt &&
                schedule.updatedAt !== schedule.createdAt && (
                  <>
                    {" "}
                    · <UploadedAt value={schedule.updatedAt} prefix="Updated" />
                  </>
                )}
            </p>
            {schedule.description && (
              <p className="mt-2 text-sm text-ink-muted">
                {schedule.description}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {schedule.entries.length > 0 && (
              <a
                href={`/api/schedules/${schedule.id}/ics`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-bg-subtle px-3 py-2 text-xs font-semibold text-ink transition hover:border-line-strong"
              >
                <Download className="h-3.5 w-3.5" /> Export .ics
              </a>
            )}
            <ShareButton
              organizationId={schedule.organizationId}
              targetType="SCHEDULE"
              targetId={schedule.id}
              permanentPath={`/schedules/${schedule.id}`}
              allowPublicShareLinks={allowPublicShareLinks}
            />
            {canManage && (
              <>
                <button
                  type="button"
                  onClick={() => setEditing((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-bg-subtle px-3 py-2 text-xs font-semibold text-ink transition hover:border-accent/50"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  {editing ? "Close Edit" : "Edit"}
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => void handleDelete()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs font-semibold text-rose-400 transition hover:bg-rose-500/25 disabled:opacity-50"
                >
                  {deleting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="h-3.5 w-3.5" />
                  )}
                  Delete
                </button>
              </>
            )}
          </div>
        </div>
      </SpotlightCard>

      {editing && canManage && (
        <SpotlightCard className="p-6">
          <form onSubmit={handleSave} className="space-y-4">
            <h2 className="text-base font-semibold text-ink">Edit Schedule</h2>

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
                  className="mt-1 w-full rounded-xl border border-line bg-bg-subtle px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
                />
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
                  Notes
                </label>
                <input
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-line bg-bg-subtle px-3 py-2 text-xs text-ink focus:border-accent focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-2">
              {schedule.document && !removeDocument && !replacementFile && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-bg-subtle/60 px-3.5 py-2.5 text-xs">
                  <span className="font-mono text-ink">
                    Current document: {schedule.document.fileName} (
                    {formatFileSize(schedule.document.fileSizeBytes)})
                  </span>
                  <button
                    type="button"
                    onClick={() => setRemoveDocument(true)}
                    className="text-rose-400 hover:underline"
                  >
                    Remove current document
                  </button>
                </div>
              )}
              {removeDocument && !replacementFile && (
                <div className="flex items-center justify-between rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-300">
                  <span>Current document will be removed on save.</span>
                  <button
                    type="button"
                    onClick={() => setRemoveDocument(false)}
                    className="font-semibold underline"
                  >
                    Keep it
                  </button>
                </div>
              )}

              <FileDropzone
                file={replacementFile}
                onFileSelect={(f) => {
                  setReplacementFile(f);
                  if (f) setRemoveDocument(false);
                }}
                allowedExtensions={
                  ALLOWED_EXTENSIONS_BY_UPLOAD_KIND.SCHEDULE_DOCUMENT
                }
                maxUploadMb={maxUploadMb}
                disabled={saving}
                label={
                  schedule.document
                    ? "Replace Schedule Document (Optional)"
                    : "Upload Schedule Document (Optional)"
                }
              />
            </div>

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
                  className="grid gap-2 rounded-xl border border-line bg-bg-subtle/40 p-3 sm:grid-cols-6"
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
                    placeholder="Time / Period"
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

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="rounded-xl border border-line px-4 py-2 text-xs font-medium text-ink"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-accent-ink disabled:opacity-50"
              >
                {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Save Changes
              </button>
            </div>
          </form>
        </SpotlightCard>
      )}

      {schedule.document && (
        <SpotlightCard className="p-6">
          <div className="mb-4 flex items-center justify-between border-b border-line pb-3">
            <h2 className="text-base font-semibold text-ink">
              Schedule Document
            </h2>
            <span className="font-mono text-xs text-ink-muted">
              {formatFileSize(schedule.document.fileSizeBytes)}{" "}
              <UploadedAt
                value={
                  schedule.document.uploadedAt ??
                  schedule.updatedAt ??
                  schedule.createdAt
                }
                prefix="· Uploaded"
              />
            </span>
          </div>
          <ScheduleDocumentViewer
            scheduleId={schedule.id}
            title={schedule.title}
            fileName={schedule.document.fileName}
            mimeType={schedule.document.mimeType}
            previewUrl={schedule.document.previewUrl}
            downloadUrl={schedule.document.downloadUrl}
          />
        </SpotlightCard>
      )}

      {schedule.entries.length > 0 && (
        <SpotlightCard className="overflow-x-auto p-5">
          <div className="mb-3 flex items-center gap-2">
            <Calendar className="h-4 w-4 text-accent" />
            <h2 className="text-base font-semibold text-ink">Schedule Rows</h2>
          </div>
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-line text-xs text-ink-muted">
                <th className="py-2 pr-4">Item / Subject</th>
                <th className="py-2 pr-4">Day</th>
                <th className="py-2 pr-4">Period / Time</th>
                <th className="py-2 pr-4">Room / Venue</th>
                <th className="py-2 text-right">Google Calendar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {schedule.entries.map((entry, idx) => (
                <tr key={entry.id ?? idx}>
                  <td className="py-3 pr-4 font-medium text-ink">
                    {entry.title}
                  </td>
                  <td className="py-3 pr-4 text-ink-muted">
                    {entry.day || "—"}
                  </td>
                  <td className="py-3 pr-4 text-ink-muted">
                    {entry.period ||
                      (entry.startIso
                        ? new Date(entry.startIso).toLocaleString()
                        : "—")}
                  </td>
                  <td className="py-3 pr-4 text-ink-muted">
                    {entry.room || "—"}
                  </td>
                  <td className="py-3 text-right">
                    {entry.startIso && (
                      <a
                        href={buildGoogleCalendarUrl({
                          uid: `${schedule.id}-${idx}`,
                          title: entry.title,
                          location: entry.room,
                          startIso: entry.startIso,
                          endIso: entry.endIso,
                        })}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline"
                      >
                        Add <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </SpotlightCard>
      )}
    </div>
  );
}
