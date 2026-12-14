"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Search,
  Users,
} from "lucide-react";
import { SpotlightCard } from "@/components/ui/spotlight-card";
import { UploadedAt } from "@/components/uploaded-at";
import type {
  AcademicScopeSelection,
  SectionHierarchyOption,
} from "@/lib/academic-hierarchy";
import {
  buildRosterCsvFilename,
  buildSectionSubmissionChecklist,
  buildSubmissionChecklistCsv,
  triggerCsvDownload,
  type SectionStudentRosterEntry,
  type SubmissionRosterInput,
} from "@/lib/submission-roster";

interface SubmissionRosterPanelProps {
  kind: "PPT" | "PROJECT";
  students: ReadonlyArray<SectionStudentRosterEntry>;
  sections: ReadonlyArray<SectionHierarchyOption>;
  scopeFilter: AcademicScopeSelection;
  submissions: ReadonlyArray<SubmissionRosterInput>;
  filterNote?: string;
}

export function SubmissionRosterPanel({
  kind,
  students,
  sections,
  scopeFilter,
  submissions,
  filterNote,
}: SubmissionRosterPanelProps) {
  const [statusFilter, setStatusFilter] = useState<
    "ALL" | "SUBMITTED" | "NOT_SUBMITTED"
  >("ALL");
  const [studentQuery, setStudentQuery] = useState("");

  const checklist = useMemo(
    () =>
      buildSectionSubmissionChecklist({
        students,
        sections,
        scopeFilter,
        submissions,
      }),
    [students, sections, scopeFilter, submissions]
  );

  const visibleRows = useMemo(() => {
    const q = studentQuery.trim().toLowerCase();
    return checklist.rows.filter((row) => {
      if (statusFilter === "SUBMITTED" && !row.submitted) return false;
      if (statusFilter === "NOT_SUBMITTED" && row.submitted) return false;
      if (!q) return true;
      return (
        row.student.name.toLowerCase().includes(q) ||
        (row.student.rollNumber ?? "").toLowerCase().includes(q) ||
        row.student.email.toLowerCase().includes(q) ||
        (row.student.username ?? "").toLowerCase().includes(q) ||
        (row.latestSubmission?.title ?? "").toLowerCase().includes(q)
      );
    });
  }, [checklist.rows, statusFilter, studentQuery]);

  const scopeHeading = useMemo(() => {
    if (scopeFilter.sectionId) {
      const sec = sections.find((s) => s.id === scopeFilter.sectionId);
      if (sec) return sec.label;
    }
    if (scopeFilter.yearId) {
      const sec = sections.find((s) => s.yearId === scopeFilter.yearId);
      if (sec) return `${sec.batchName} · ${sec.yearLabel}`;
    }
    if (scopeFilter.batchId) {
      const sec = sections.find((s) => s.batchId === scopeFilter.batchId);
      if (sec) return `${sec.batchName}${sec.departmentCode ? ` (${sec.departmentCode})` : ""}`;
    }
    return "All Authorized Sections";
  }, [sections, scopeFilter]);

  function handleDownloadCsv(
    exportStatus: "ALL" | "SUBMITTED" | "NOT_SUBMITTED" = statusFilter
  ) {
    const rowsToExport =
      exportStatus === "SUBMITTED"
        ? checklist.rows.filter((r) => r.submitted)
        : exportStatus === "NOT_SUBMITTED"
          ? checklist.rows.filter((r) => !r.submitted)
          : checklist.rows;

    const csv = buildSubmissionChecklistCsv({
      kind,
      rows: rowsToExport,
    });
    const filename = buildRosterCsvFilename({
      kind,
      sections,
      scopeFilter,
      statusFilter: exportStatus,
    });
    triggerCsvDownload(filename, csv);
  }

  return (
    <SpotlightCard className="overflow-hidden p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Users className="h-4 w-4 text-accent" />
            <h2 className="text-base font-semibold text-ink">
              Section {kind === "PPT" ? "PPT" : "Project"} Submission Checklist
            </h2>
            <span className="rounded-full border border-line bg-bg-subtle px-2.5 py-0.5 text-[11px] font-medium text-ink-muted">
              {scopeHeading}
            </span>
          </div>
          <p className="mt-1 text-xs text-ink-muted">
            {checklist.submittedCount} of {checklist.totalStudents} students in
            this selection have submitted
            {filterNote ? ` (${filterNote})` : ""}.
            {!scopeFilter.sectionId &&
              " Tip: narrow Batch, Year, and Section above for an exact section sheet."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={
              scopeFilter.sectionId
                ? `/members?tab=students&sectionId=${scopeFilter.sectionId}`
                : "/members?tab=students"
            }
            className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-bg-subtle px-3 py-2 text-xs font-medium text-ink transition hover:border-accent/40"
          >
            <Users className="h-3.5 w-3.5" />
            Manage Section Students
          </Link>
          <button
            type="button"
            disabled={visibleRows.length === 0}
            onClick={() => handleDownloadCsv(statusFilter)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-3.5 py-2 text-xs font-semibold text-accent-ink shadow-sm transition hover:brightness-110 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            Download List (CSV)
          </button>
          {statusFilter !== "ALL" && checklist.rows.length > 0 && (
            <button
              type="button"
              onClick={() => handleDownloadCsv("ALL")}
              className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-bg-subtle px-3 py-2 text-xs font-medium text-ink transition hover:border-accent/40"
            >
              <Download className="h-3.5 w-3.5" />
              Full Sheet
            </button>
          )}
        </div>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-line bg-bg-subtle/60 px-3.5 py-2.5">
          <p className="text-[11px] text-ink-muted">Total Students</p>
          <p className="mt-0.5 font-mono text-lg font-bold text-ink">
            {checklist.totalStudents}
          </p>
        </div>
        <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/8 px-3.5 py-2.5">
          <p className="text-[11px] text-emerald-400">Submitted</p>
          <p className="mt-0.5 font-mono text-lg font-bold text-emerald-400">
            {checklist.submittedCount}
          </p>
        </div>
        <div className="rounded-xl border border-amber-500/25 bg-amber-500/8 px-3.5 py-2.5">
          <p className="text-[11px] text-amber-400">Not Submitted</p>
          <p className="mt-0.5 font-mono text-lg font-bold text-amber-400">
            {checklist.notSubmittedCount}
          </p>
        </div>
        <div className="rounded-xl border border-line bg-bg-subtle/60 px-3.5 py-2.5">
          <div className="flex items-center justify-between text-[11px] text-ink-muted">
            <span>Completion</span>
            <span className="font-mono font-semibold text-ink">
              {checklist.completionPercent}%
            </span>
          </div>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-bg-elev">
            <div
              className="h-full rounded-full bg-accent transition-all"
              style={{ width: `${checklist.completionPercent}%` }}
            />
          </div>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-line bg-bg-subtle/80 p-1 text-xs">
          <button
            type="button"
            onClick={() => setStatusFilter("ALL")}
            className={`rounded-lg px-3 py-1.5 font-semibold transition ${
              statusFilter === "ALL"
                ? "bg-accent text-accent-ink"
                : "text-ink-muted hover:text-ink"
            }`}
          >
            All ({checklist.totalStudents})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter("SUBMITTED")}
            className={`rounded-lg px-3 py-1.5 font-semibold transition ${
              statusFilter === "SUBMITTED"
                ? "bg-emerald-600 text-white"
                : "text-ink-muted hover:text-ink"
            }`}
          >
            Submitted ({checklist.submittedCount})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter("NOT_SUBMITTED")}
            className={`rounded-lg px-3 py-1.5 font-semibold transition ${
              statusFilter === "NOT_SUBMITTED"
                ? "bg-amber-600 text-white"
                : "text-ink-muted hover:text-ink"
            }`}
          >
            Not Submitted ({checklist.notSubmittedCount})
          </button>
        </div>

        <div className="relative min-w-[210px] flex-1 sm:max-w-xs">
          <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-ink-muted" />
          <input
            value={studentQuery}
            onChange={(e) => setStudentQuery(e.target.value)}
            placeholder="Filter roll no, student name, email..."
            className="w-full rounded-xl border border-line bg-bg-subtle py-1.5 pl-8 pr-3 text-xs text-ink placeholder:text-ink-muted/60 focus:border-accent focus:outline-none"
          />
        </div>
      </div>

      {visibleRows.length === 0 ? (
        <div className="mt-4 rounded-xl border border-dashed border-line p-8 text-center text-xs text-ink-muted">
          No students match the selected Batch / Year / Section or status filter.
        </div>
      ) : (
        <div className="mt-4 overflow-x-auto rounded-xl border border-line">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-line bg-bg-subtle/70 text-ink-muted">
                <th className="px-3.5 py-2.5 font-semibold">Roll No.</th>
                <th className="px-3.5 py-2.5 font-semibold">Student</th>
                {!scopeFilter.sectionId && (
                  <th className="px-3.5 py-2.5 font-semibold">Section</th>
                )}
                <th className="px-3.5 py-2.5 font-semibold">Status</th>
                <th className="px-3.5 py-2.5 font-semibold">
                  {kind === "PPT" ? "PPT Submission" : "Project Submission"}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {visibleRows.map((row) => {
                const latest = row.latestSubmission;
                return (
                  <tr
                    key={row.student.id}
                    className="transition hover:bg-bg-subtle/40"
                  >
                    <td className="px-3.5 py-3 align-top font-mono text-[11px] font-semibold text-ink">
                      {row.student.rollNumber || "—"}
                    </td>
                    <td className="px-3.5 py-3 align-top">
                      <div className="flex flex-wrap items-center gap-1.5 font-semibold text-ink">
                        <span>{row.student.name}</span>
                        {row.student.roleName !== "Student" && (
                          <span className="rounded bg-accent/12 px-1.5 py-0.5 text-[10px] font-semibold text-accent">
                            {row.student.roleName}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] text-ink-muted">
                        {row.student.username ? `@${row.student.username} · ` : ""}
                        {row.student.email}
                      </p>
                    </td>
                    {!scopeFilter.sectionId && (
                      <td className="px-3.5 py-3 align-top text-[11px] text-ink-muted">
                        {row.sectionLabels.join(", ") || "—"}
                      </td>
                    )}
                    <td className="px-3.5 py-3 align-top">
                      {row.submitted ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-400">
                          <CheckCircle2 className="h-3 w-3" />
                          Submitted
                        </span>
                      ) : row.student.isPendingInvite ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-line bg-bg-subtle px-2.5 py-0.5 text-[11px] font-medium text-ink-muted">
                          <Clock className="h-3 w-3" />
                          Pending signup
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-amber-400">
                          <Clock className="h-3 w-3" />
                          Not submitted
                        </span>
                      )}
                    </td>
                    <td className="px-3.5 py-3 align-top">
                      {latest ? (
                        <div>
                          <Link
                            href={latest.href}
                            className="inline-flex items-center gap-1 font-semibold text-ink hover:text-accent"
                          >
                            <span>{latest.title}</span>
                            <ExternalLink className="h-3 w-3 shrink-0" />
                          </Link>
                          <p className="mt-0.5 text-[11px] text-ink-muted">
                            {latest.teamRole ? `${latest.teamRole} · ` : ""}
                            {latest.detailLabel} · {latest.statusLabel} ·{" "}
                            <UploadedAt value={latest.createdAt} />
                            {row.submissionCount > 1
                              ? ` (+${row.submissionCount - 1} more)`
                              : ""}
                          </p>
                        </div>
                      ) : (
                        <span className="text-[11px] text-ink-muted">
                          No {kind === "PPT" ? "PPT" : "project"} submitted yet
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </SpotlightCard>
  );
}
