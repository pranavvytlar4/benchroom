"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  Download,
  GraduationCap,
  Search,
  UserCheck,
  UserPlus,
  Users,
  Clock,
  X,
} from "lucide-react";
import { AcademicScopeSelectors } from "@/components/academic-scope-selectors";
import { SpotlightCard } from "@/components/ui/spotlight-card";
import type { SectionHierarchyOption } from "@/lib/academic-hierarchy";
import {
  buildSectionStudentsCsv,
  buildSectionStudentsCsvFilename,
  describeStudentDirectoryScope,
  filterSectionStudentDirectory,
  getInitialSectionStudentScope,
  type StudentAccountStatusFilter,
} from "@/lib/section-students";
import {
  triggerCsvDownload,
  type SectionStudentRosterEntry,
} from "@/lib/submission-roster";

interface StudentsDirectoryProps {
  sections: SectionHierarchyOption[];
  students: SectionStudentRosterEntry[];
  defaultSectionId?: string | null;
  canManageMembers: boolean;
  canManageStructure: boolean;
}

export function StudentsDirectory({
  sections,
  students,
  defaultSectionId,
  canManageMembers,
  canManageStructure,
}: StudentsDirectoryProps) {
  const [scopeFilter, setScopeFilter] = useState(() =>
    getInitialSectionStudentScope(sections, defaultSectionId)
  );
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] =
    useState<StudentAccountStatusFilter>("ALL");

  const directory = useMemo(
    () =>
      filterSectionStudentDirectory({
        students,
        sections,
        scopeFilter,
        query,
        statusFilter,
      }),
    [students, sections, scopeFilter, query, statusFilter]
  );

  const scopeLabel = useMemo(
    () => describeStudentDirectoryScope(sections, scopeFilter),
    [sections, scopeFilter]
  );

  const hasScopeSelection = Boolean(
    scopeFilter.departmentId ||
      scopeFilter.batchId ||
      scopeFilter.yearId ||
      scopeFilter.sectionId
  );

  function handleExportCsv() {
    if (directory.rows.length === 0) return;
    const csv = buildSectionStudentsCsv(directory.rows);
    const filename = buildSectionStudentsCsvFilename({
      sections,
      scopeFilter,
    });
    triggerCsvDownload(filename, csv);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">
            Students
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Every student enrolled or invited in the selected section within your academic scope.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={directory.rows.length === 0}
            className="inline-flex items-center gap-2 rounded-xl border border-line bg-bg-elev px-3.5 py-2 text-xs font-medium text-ink transition hover:border-accent/50 hover:text-accent disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>

          {canManageMembers && (
            <Link
              href="/members?tab=students"
              className="inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-accent-ink transition hover:opacity-95"
            >
              <UserPlus className="h-3.5 w-3.5" />
              Add / Manage Students
            </Link>
          )}
        </div>
      </div>

      {sections.length === 0 ? (
        <SpotlightCard className="p-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-accent/25 bg-accent/10 text-accent">
            <GraduationCap className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-base font-semibold text-ink">
            No sections available in your scope
          </h2>
          <p className="mx-auto mt-1 max-w-md text-xs text-ink-muted">
            Once departments, batches, years, and sections are created and assigned to your account, every student in those sections will appear here.
          </p>
          {canManageStructure && (
            <Link
              href="/structure"
              className="mt-4 inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-accent-ink transition hover:opacity-95"
            >
              Open Structure
            </Link>
          )}
        </SpotlightCard>
      ) : (
        <>
          <SpotlightCard className="p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold uppercase tracking-wider text-ink-muted">
                  Section Scope:
                </span>
                <span className="rounded-lg border border-accent/25 bg-accent/10 px-2.5 py-1 font-medium text-accent">
                  {scopeLabel}
                </span>
              </div>

              {hasScopeSelection && (
                <button
                  type="button"
                  onClick={() =>
                    setScopeFilter({
                      departmentId: "",
                      batchId: "",
                      yearId: "",
                      sectionId: "",
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-ink-muted transition hover:bg-bg-subtle hover:text-ink"
                >
                  <X className="h-3.5 w-3.5" />
                  All authorized sections
                </button>
              )}
            </div>

            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
              <AcademicScopeSelectors
                sections={sections}
                value={scopeFilter}
                onChange={setScopeFilter}
                mode="filter"
                includeDepartment={true}
              />
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-line/70 pt-3">
              <div className="relative min-w-[220px] flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search roll number, student name, @username, or email..."
                  aria-label="Search students"
                  className="w-full rounded-xl border border-line bg-bg-elev px-3 py-2 pl-9 text-xs text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
                />
              </div>

              <div className="inline-flex rounded-xl border border-line bg-bg-elev p-0.5 text-xs">
                {(
                  [
                    { key: "ALL", label: `All (${directory.scopedTotalCount})` },
                    { key: "ACTIVE", label: `Active (${directory.activeCount})` },
                    { key: "PENDING", label: `Pending (${directory.pendingCount})` },
                  ] as const
                ).map((tab) => {
                  const active = statusFilter === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setStatusFilter(tab.key)}
                      className={`rounded-lg px-3 py-1.5 font-medium transition ${
                        active
                          ? "bg-accent text-accent-ink shadow-sm"
                          : "text-ink-muted hover:text-ink"
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </SpotlightCard>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <SpotlightCard className="p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-ink-muted">
                  Students in Scope
                </span>
                <Users className="h-4 w-4 text-accent" />
              </div>
              <p className="mt-2 text-2xl font-bold text-ink">
                {directory.scopedTotalCount}
              </p>
              <p className="mt-0.5 text-[11px] text-ink-muted">
                Across {directory.matchingSectionCount}{" "}
                {directory.matchingSectionCount === 1 ? "section" : "sections"}
              </p>
            </SpotlightCard>

            <SpotlightCard className="p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-ink-muted">
                  Active Students
                </span>
                <UserCheck className="h-4 w-4 text-emerald-500" />
              </div>
              <p className="mt-2 text-2xl font-bold text-ink">
                {directory.activeCount}
              </p>
              <p className="mt-0.5 text-[11px] text-ink-muted">
                Signed in & active
              </p>
            </SpotlightCard>

            <SpotlightCard className="p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-ink-muted">
                  Pending Invites
                </span>
                <Clock className="h-4 w-4 text-amber-500" />
              </div>
              <p className="mt-2 text-2xl font-bold text-ink">
                {directory.pendingCount}
              </p>
              <p className="mt-0.5 text-[11px] text-ink-muted">
                Awaiting first sign-in
              </p>
            </SpotlightCard>

            <SpotlightCard className="p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-ink-muted">
                  Class Representatives
                </span>
                <GraduationCap className="h-4 w-4 text-sky-500" />
              </div>
              <p className="mt-2 text-2xl font-bold text-ink">
                {directory.crCount}
              </p>
              <p className="mt-0.5 text-[11px] text-ink-muted">
                Section CR accounts
              </p>
            </SpotlightCard>
          </div>

          <SpotlightCard className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-line px-4 py-3 sm:px-5">
              <h2 className="text-sm font-semibold text-ink">
                Section Student Roster
              </h2>
              <span className="text-xs text-ink-muted">
                Showing {directory.rows.length} of {directory.scopedTotalCount}{" "}
                {directory.scopedTotalCount === 1 ? "student" : "students"}
              </span>
            </div>

            {directory.rows.length === 0 ? (
              <div className="px-6 py-12 text-center">
                <p className="text-sm font-medium text-ink">
                  {directory.scopedTotalCount === 0
                    ? "No students found in this section yet."
                    : "No students match your current search or filter."}
                </p>
                <p className="mt-1 text-xs text-ink-muted">
                  {directory.scopedTotalCount === 0
                    ? "Try selecting another section above or add students to this section."
                    : "Clear the search input or switch the status tab to view all students."}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-xs">
                  <thead className="border-b border-line bg-bg-subtle/60 text-[11px] uppercase tracking-wider text-ink-muted">
                    <tr>
                      <th className="px-4 py-3 font-semibold">#</th>
                      <th className="px-4 py-3 font-semibold">Roll No</th>
                      <th className="px-4 py-3 font-semibold">Student</th>
                      <th className="px-4 py-3 font-semibold">Role</th>
                      <th className="px-4 py-3 font-semibold">Email</th>
                      <th className="px-4 py-3 font-semibold">Regulation</th>
                      <th className="px-4 py-3 font-semibold">Department</th>
                      <th className="px-4 py-3 font-semibold">Batch</th>
                      <th className="px-4 py-3 font-semibold">Year</th>
                      <th className="px-4 py-3 font-semibold">Section</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line/70">
                    {directory.rows.map((row, index) => {
                      const { student, hierarchyColumns, sectionShortNames } = row;
                      const isCr = student.roleName === "CR";
                      return (
                        <tr
                          key={student.id}
                          className="transition hover:bg-bg-subtle/40"
                        >
                          <td className="px-4 py-3 tabular-nums text-ink-muted">
                            {index + 1}
                          </td>
                          <td className="px-4 py-3 font-mono font-medium text-ink">
                            {student.rollNumber || "—"}
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-semibold text-ink">
                              {student.name}
                            </div>
                            {student.username && (
                              <div className="text-[11px] text-ink-muted">
                                @{student.username}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${
                                isCr
                                  ? "border border-sky-500/30 bg-sky-500/10 text-sky-400"
                                  : "border border-line bg-bg-elev text-ink-muted"
                              }`}
                            >
                              {student.roleName}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-ink-muted">
                            {student.email}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-ink-muted">
                            {hierarchyColumns?.regulation || "—"}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap font-medium text-ink">
                            {hierarchyColumns?.department || "—"}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-ink-muted">
                            {hierarchyColumns?.batch || "—"}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-ink-muted">
                            {hierarchyColumns?.year || "—"}
                          </td>
                          <td className="px-4 py-3">
                            <span className="inline-flex rounded-md border border-line bg-bg-elev px-2 py-0.5 text-[11px] font-medium text-ink">
                              {hierarchyColumns?.section ||
                                sectionShortNames.join(", ") ||
                                "—"}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${
                                student.isPendingInvite
                                  ? "border border-amber-500/30 bg-amber-500/10 text-amber-400"
                                  : "border border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
                              }`}
                            >
                              {student.isPendingInvite ? "Pending Invite" : "Active"}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </SpotlightCard>
        </>
      )}
    </div>
  );
}
