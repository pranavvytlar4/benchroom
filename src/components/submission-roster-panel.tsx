"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileText,
  FileUp,
  GitBranch,
  Globe,
  Loader2,
  Search,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { SpotlightCard } from "@/components/ui/spotlight-card";
import { UploadedAt } from "@/components/uploaded-at";
import type {
  AcademicScopeSelection,
  SectionHierarchyOption,
} from "@/lib/academic-hierarchy";
import {
  autoFillChecklistDocument,
  DOCUMENT_AUTOFILL_ACCEPT,
  triggerBinaryDownload,
  type AutoFillDocumentResult,
} from "@/lib/document-autofill";
import {
  buildChecklistAutoFillRecords,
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
  const [autoFillSubmittedOnly, setAutoFillSubmittedOnly] = useState(true);
  const [isDraggingDoc, setIsDraggingDoc] = useState(false);
  const [isAutoFilling, setIsAutoFilling] = useState(false);
  const [autoFillError, setAutoFillError] = useState<string | null>(null);
  const [lastAutoFill, setLastAutoFill] =
    useState<AutoFillDocumentResult | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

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

  const autoFillRecords = useMemo(
    () =>
      buildChecklistAutoFillRecords({
        kind,
        rows: checklist.rows,
        onlySubmitted: autoFillSubmittedOnly,
        groupProjectsByTeam: true,
      }),
    [kind, checklist.rows, autoFillSubmittedOnly]
  );

  async function processEmptyDocument(file: File) {
    setAutoFillError(null);

    if (autoFillRecords.length === 0) {
      setAutoFillError(
        autoFillSubmittedOnly
          ? `No submitted ${kind === "PPT" ? "PPT" : "project"} records found in this section selection. Switch to "Include not submitted" if you want all listed students filled.`
          : "No students match this section filter yet."
      );
      return;
    }

    setIsAutoFilling(true);
    try {
      const arrayBuffer = await file.arrayBuffer();
      const result = await autoFillChecklistDocument({
        fileBytes: new Uint8Array(arrayBuffer),
        fileName: file.name,
        kind,
        scopeHeading: `${kind === "PPT" ? "PPT" : "Project"} Submission Checklist — ${scopeHeading}`,
        records: autoFillRecords,
      });
      setLastAutoFill(result);
      triggerBinaryDownload(
        result.outputFileName,
        result.bytes,
        result.mimeType
      );
    } catch (error) {
      setAutoFillError(
        error instanceof Error
          ? error.message
          : "Could not auto-fill the uploaded document."
      );
    } finally {
      setIsAutoFilling(false);
    }
  }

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
          <input
            ref={fileInputRef}
            type="file"
            accept={DOCUMENT_AUTOFILL_ACCEPT}
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) {
                void processEmptyDocument(file);
              }
            }}
          />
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
            disabled={isAutoFilling || autoFillRecords.length === 0}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-accent/40 bg-accent/12 px-3.5 py-2 text-xs font-semibold text-accent transition hover:bg-accent/20 disabled:opacity-50"
          >
            {isAutoFilling ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <FileUp className="h-3.5 w-3.5" />
            )}
            Add Empty Document
          </button>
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

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDraggingDoc(true);
        }}
        onDragLeave={() => setIsDraggingDoc(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDraggingDoc(false);
          const file = e.dataTransfer.files?.[0];
          if (file) {
            void processEmptyDocument(file);
          }
        }}
        className={`mt-4 rounded-xl border border-dashed p-3.5 transition ${
          isDraggingDoc
            ? "border-accent bg-accent/10"
            : "border-line bg-bg-subtle/40"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <Sparkles className="h-3.5 w-3.5 text-accent" />
              <p className="text-xs font-semibold text-ink">
                Auto-Fill Empty Document
              </p>
              <span className="rounded-md border border-line bg-bg px-2 py-0.5 font-mono text-[10px] text-ink-muted">
                .docx · .xlsx · .csv · .txt · .md
              </span>
            </div>
            <p className="mt-1 text-[11px] text-ink-muted">
              Drop or upload a blank or header-template document and the site
              automatically fills{" "}
              {kind === "PPT" ? (
                <span className="font-medium text-ink">
                  Name, Roll No, Title, and Date of Submitted
                </span>
              ) : (
                <span className="font-medium text-ink">
                  Name of Team, Title, Date of Submitted, GitHub Link, and
                  Website Link (when available)
                </span>
              )}{" "}
              ({autoFillRecords.length}{" "}
              {kind === "PROJECT" ? "team/project" : "student"} row
              {autoFillRecords.length === 1 ? "" : "s"} ready).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-bg px-2.5 py-1.5 text-[11px] font-medium text-ink-muted transition hover:text-ink">
              <input
                type="checkbox"
                checked={autoFillSubmittedOnly}
                onChange={(e) => setAutoFillSubmittedOnly(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-line accent-accent"
              />
              Submitted only
            </label>
            <button
              type="button"
              disabled={isAutoFilling || autoFillRecords.length === 0}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-bg-elev px-3 py-1.5 text-xs font-semibold text-ink ring-1 ring-line transition hover:border-accent/40 hover:ring-accent/40 disabled:opacity-50"
            >
              {isAutoFilling ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" />
              ) : (
                <FileText className="h-3.5 w-3.5 text-accent" />
              )}
              {isAutoFilling ? "Filling..." : "Select & Auto-Fill"}
            </button>
          </div>
        </div>

        {autoFillError && (
          <div className="mt-2.5 flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-[11px] text-red-400">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span className="flex-1">{autoFillError}</span>
            <button
              type="button"
              onClick={() => setAutoFillError(null)}
              className="text-red-300 hover:text-white"
              aria-label="Dismiss auto-fill error"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {lastAutoFill && !autoFillError && (
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-300">
            <div className="flex flex-wrap items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
              <span>
                Filled{" "}
                <strong className="font-semibold text-white">
                  {lastAutoFill.filledRowCount}
                </strong>{" "}
                row{lastAutoFill.filledRowCount === 1 ? "" : "s"} into{" "}
                <span className="font-mono text-white">
                  {lastAutoFill.outputFileName}
                </span>
                {lastAutoFill.matchedTemplateHeaders
                  ? " (matched your document headers)"
                  : ` (${lastAutoFill.columnHeaders.join(", ")})`}
                .
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  triggerBinaryDownload(
                    lastAutoFill.outputFileName,
                    lastAutoFill.bytes,
                    lastAutoFill.mimeType
                  )
                }
                className="inline-flex items-center gap-1 rounded-md border border-emerald-400/40 bg-emerald-500/20 px-2 py-1 font-semibold text-emerald-200 transition hover:bg-emerald-500/30"
              >
                <Download className="h-3 w-3" />
                Download Again
              </button>
              <button
                type="button"
                onClick={() => setLastAutoFill(null)}
                className="text-emerald-300/80 hover:text-white"
                aria-label="Dismiss confirmation"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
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
                  <>
                    <th className="px-3.5 py-2.5 font-semibold">Regulation</th>
                    <th className="px-3.5 py-2.5 font-semibold">Department</th>
                    <th className="px-3.5 py-2.5 font-semibold">Batch</th>
                    <th className="px-3.5 py-2.5 font-semibold">Year</th>
                    <th className="px-3.5 py-2.5 font-semibold">Section</th>
                  </>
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
                      <>
                        <td className="px-3.5 py-3 align-top whitespace-nowrap text-[11px] text-ink-muted">
                          {row.hierarchyColumns?.regulation || "—"}
                        </td>
                        <td className="px-3.5 py-3 align-top whitespace-nowrap text-[11px] font-medium text-ink">
                          {row.hierarchyColumns?.department || "—"}
                        </td>
                        <td className="px-3.5 py-3 align-top whitespace-nowrap text-[11px] text-ink-muted">
                          {row.hierarchyColumns?.batch || "—"}
                        </td>
                        <td className="px-3.5 py-3 align-top whitespace-nowrap text-[11px] text-ink-muted">
                          {row.hierarchyColumns?.year || "—"}
                        </td>
                        <td className="px-3.5 py-3 align-top whitespace-nowrap text-[11px] font-medium text-ink">
                          {row.hierarchyColumns?.section ||
                            row.sectionLabels.join(", ") ||
                            "—"}
                        </td>
                      </>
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
                          {kind === "PROJECT" && latest.teamMembersLabel && (
                            <p className="mt-0.5 text-[11px] font-medium text-ink">
                              Team: {latest.teamMembersLabel}
                            </p>
                          )}
                          <p className="mt-0.5 text-[11px] text-ink-muted">
                            {latest.teamRole ? `${latest.teamRole} · ` : ""}
                            {latest.detailLabel} · {latest.statusLabel} ·{" "}
                            <UploadedAt value={latest.createdAt} />
                            {row.submissionCount > 1
                              ? ` (+${row.submissionCount - 1} more)`
                              : ""}
                          </p>
                          {kind === "PROJECT" &&
                            (latest.githubUrl || latest.websiteUrl) && (
                              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                                {latest.githubUrl && (
                                  <a
                                    href={latest.githubUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 rounded-md border border-line bg-bg-subtle px-2 py-0.5 text-[10px] font-medium text-ink transition hover:border-accent/40 hover:text-accent"
                                  >
                                    <GitBranch className="h-3 w-3" />
                                    GitHub
                                  </a>
                                )}
                                {latest.websiteUrl && (
                                  <a
                                    href={latest.websiteUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 rounded-md border border-line bg-bg-subtle px-2 py-0.5 text-[10px] font-medium text-accent transition hover:border-accent/40"
                                  >
                                    <Globe className="h-3 w-3" />
                                    Website
                                  </a>
                                )}
                              </div>
                            )}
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
