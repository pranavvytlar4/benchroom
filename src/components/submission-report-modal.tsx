"use client";

import { useState } from "react";
import { Flag, Loader2, X } from "lucide-react";
import { StudioSelect } from "@/components/ui/studio-select";

export interface SubmissionReportItem {
  id: string;
  reason: string;
  details: string;
  status: "OPEN" | "RESOLVED";
  resolutionNote: string | null;
  resolvedAt: string | null;
  createdAt: string;
  reporter: {
    id: string;
    name: string;
    username: string | null;
  };
  resolvedBy: {
    id: string;
    name: string;
    username: string | null;
  } | null;
}

const REPORT_REASONS = [
  "Incomplete / Missing Content",
  "Needs Revision / Quality Issue",
  "Wrong Topic or Formatting",
  "Plagiarism / Copied Submission",
  "Inappropriate / Policy Violation",
  "Other",
] as const;

interface SubmissionReportModalProps {
  open: boolean;
  targetType: "PPT" | "PROJECT";
  targetId: string;
  targetTitle: string;
  onClose: () => void;
  onSubmitted: (report: SubmissionReportItem) => void;
}

export function SubmissionReportModal({
  open,
  targetType,
  targetId,
  targetTitle,
  onClose,
  onSubmitted,
}: SubmissionReportModalProps) {
  const [reason, setReason] = useState<string>(REPORT_REASONS[0]);
  const [details, setDetails] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const endpoint =
        targetType === "PPT"
          ? `/api/content/${targetId}/reports`
          : `/api/projects/${targetId}/reports`;

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason, details }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Unable to submit report.");
        return;
      }

      setDetails("");
      onSubmitted(json.report);
      onClose();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 px-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`Report ${targetType}`}
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-line-strong bg-bg-elev p-6 text-ink shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-line pb-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-rose-500/30 bg-rose-500/15 text-rose-400">
              <Flag className="h-4 w-4" />
            </span>
            <div>
              <h3 className="text-base font-semibold text-ink">
                Report {targetType === "PPT" ? "PPT" : "Project"}
              </h3>
              <p className="line-clamp-1 text-xs text-ink-muted">
                {targetTitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close report modal"
            className="rounded-lg p-1 text-ink-muted hover:bg-bg-subtle hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {error && (
            <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-400">
              {error}
            </p>
          )}

          <div>
            <label className="block text-xs font-medium text-ink-muted">
              Report Reason *
            </label>
            <StudioSelect
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="mt-1.5 w-full text-xs"
            >
              {REPORT_REASONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </StudioSelect>
          </div>

          <div>
            <label className="block text-xs font-medium text-ink-muted">
              Feedback / Details for Student *
            </label>
            <textarea
              required
              minLength={3}
              rows={4}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Explain what needs to be corrected or why this submission was reported..."
              className="mt-1.5 w-full rounded-xl border border-line bg-bg-subtle px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted/60 focus:border-accent focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-line bg-bg-subtle px-4 py-2 text-xs font-semibold text-ink-muted hover:text-ink"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-rose-500 disabled:opacity-60"
            >
              {submitting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Flag className="h-3.5 w-3.5" />
              )}
              {submitting ? "Submitting..." : "Submit Report"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
