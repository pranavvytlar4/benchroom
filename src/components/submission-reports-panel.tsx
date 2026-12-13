"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, Flag, RotateCcw } from "lucide-react";
import {
  SubmissionReportModal,
  type SubmissionReportItem,
} from "@/components/submission-report-modal";

interface SubmissionReportsPanelProps {
  targetType: "PPT" | "PROJECT";
  targetId: string;
  targetTitle: string;
  initialReports: SubmissionReportItem[];
  canReport: boolean;
  isOwnerOrTeam: boolean;
}

export function SubmissionReportsPanel({
  targetType,
  targetId,
  targetTitle,
  initialReports,
  canReport,
  isOwnerOrTeam,
}: SubmissionReportsPanelProps) {
  const router = useRouter();
  const [reports, setReports] = useState(initialReports);
  const [modalOpen, setModalOpen] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const openReports = reports.filter((r) => r.status === "OPEN");

  async function handleToggleStatus(
    report: SubmissionReportItem,
    nextStatus: "OPEN" | "RESOLVED"
  ) {
    setError(null);
    setUpdatingId(report.id);
    try {
      const endpoint =
        targetType === "PPT"
          ? `/api/content/${targetId}/reports/${report.id}`
          : `/api/projects/${targetId}/reports/${report.id}`;
      const res = await fetch(endpoint, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Unable to update report status.");
        return;
      }
      setReports((prev) =>
        prev.map((r) => (r.id === report.id ? json.report : r))
      );
      router.refresh();
    } finally {
      setUpdatingId(null);
    }
  }

  return (
    <div className="space-y-3 rounded-2xl border border-line bg-bg-elev p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Flag
            className={`h-4 w-4 ${
              openReports.length > 0 ? "text-rose-400" : "text-accent"
            }`}
          />
          <h2 className="text-sm font-semibold text-ink">
            Faculty Reports ({reports.length})
          </h2>
          {openReports.length > 0 && (
            <span className="rounded-full border border-rose-500/35 bg-rose-500/15 px-2 py-0.5 text-[11px] font-semibold text-rose-400">
              {openReports.length} Open
            </span>
          )}
        </div>

        {canReport && (
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-400 transition hover:bg-rose-500/20"
          >
            <Flag className="h-3.5 w-3.5" /> Report{" "}
            {targetType === "PPT" ? "PPT" : "Project"}
          </button>
        )}
      </div>

      {isOwnerOrTeam && openReports.length > 0 && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-300">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            Faculty reported {openReports.length} issue
            {openReports.length === 1 ? "" : "s"} on this{" "}
            {targetType === "PPT" ? "PPT" : "project"}. Edit your submission or
            upload an updated version to address the feedback below.
          </p>
        </div>
      )}

      {error && (
        <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-400">
          {error}
        </p>
      )}

      {reports.length === 0 ? (
        <p className="text-xs text-ink-muted">
          No faculty reports filed on this{" "}
          {targetType === "PPT" ? "PPT" : "project"}.
        </p>
      ) : (
        <div className="space-y-2.5">
          {reports.map((report) => {
            const isOpen = report.status === "OPEN";
            return (
              <div
                key={report.id}
                className={`rounded-xl border p-3.5 text-xs ${
                  isOpen
                    ? "border-rose-500/30 bg-rose-500/5"
                    : "border-line bg-bg-subtle/50"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                        isOpen
                          ? "bg-rose-500/15 text-rose-400"
                          : "bg-emerald-500/15 text-emerald-400"
                      }`}
                    >
                      {isOpen ? (
                        <AlertTriangle className="h-3 w-3" />
                      ) : (
                        <CheckCircle2 className="h-3 w-3" />
                      )}
                      {isOpen ? "Reported (Open)" : "Resolved"}
                    </span>
                    <span className="font-semibold text-ink">
                      {report.reason}
                    </span>
                  </div>
                  <span className="text-[11px] text-ink-muted">
                    by {report.reporter.name} ·{" "}
                    {new Date(report.createdAt).toLocaleDateString()}
                  </span>
                </div>

                <p className="mt-2 whitespace-pre-wrap text-ink-muted">
                  {report.details}
                </p>

                {canReport && (
                  <div className="mt-2.5 flex justify-end">
                    <button
                      type="button"
                      disabled={updatingId === report.id}
                      onClick={() =>
                        void handleToggleStatus(
                          report,
                          isOpen ? "RESOLVED" : "OPEN"
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-line bg-bg-elev px-2.5 py-1 text-[11px] font-medium text-ink transition hover:border-line-strong disabled:opacity-50"
                    >
                      {isOpen ? (
                        <>
                          <CheckCircle2 className="h-3 w-3 text-emerald-400" />
                          Mark Resolved
                        </>
                      ) : (
                        <>
                          <RotateCcw className="h-3 w-3" /> Reopen
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <SubmissionReportModal
        open={modalOpen}
        targetType={targetType}
        targetId={targetId}
        targetTitle={targetTitle}
        onClose={() => setModalOpen(false)}
        onSubmitted={(created) => {
          setReports((prev) => [created, ...prev]);
          router.refresh();
        }}
      />
    </div>
  );
}
