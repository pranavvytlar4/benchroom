"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Archive,
  Copy,
  Edit3,
  FolderPlus,
  MailPlus,
  RotateCcw,
  Users,
} from "lucide-react";
import { AnimatePresence } from "motion/react";
import { SectionStudentsModal } from "@/components/section-students-modal";
import { useStudioDialog } from "@/components/ui/studio-dialog";
import { getDefaultSemestersForYear } from "@/lib/semesters";

interface SemesterNode {
  id: string;
  semesterNumber: number;
  label: string;
  archivedAt: string | null;
  _count?: {
    subjects: number;
    contentItems: number;
    schedules: number;
  };
}

interface SectionSemesterLink {
  number: number;
  subjects: number;
}

interface SectionNode {
  id: string;
  name: string;
  archivedAt: string | null;
  semesterLinks?: SectionSemesterLink[];
  _count: {
    memberships: number;
    subjects: number;
    contentItems: number;
    projects: number;
  };
}

interface YearNode {
  id: string;
  yearNumber: number;
  label: string;
  archivedAt: string | null;
  semesters: SemesterNode[];
  sections: SectionNode[];
}

interface BatchNode {
  id: string;
  name: string;
  startYear: number | null;
  endYear: number | null;
  archivedAt: string | null;
  years: YearNode[];
}

interface DepartmentNode {
  id: string;
  name: string;
  code: string;
  archivedAt: string | null;
  batches: BatchNode[];
}

export interface RegulationNode {
  id: string;
  name: string;
  archivedAt: string | null;
  departments: DepartmentNode[];
}

interface StructureBrowserProps {
  organizationId: string;
  organizationSlug: string;
  initialRegulations: RegulationNode[];
  canManageStructure: boolean;
  canInviteMembers?: boolean;
  focusNodeId?: string;
}

export function StructureBrowser({
  organizationId,
  organizationSlug,
  initialRegulations,
  canManageStructure,
  canInviteMembers = false,
  focusNodeId,
}: StructureBrowserProps) {
  const router = useRouter();
  const dialog = useStudioDialog();
  const [regulations, setRegulations] = useState(initialRegulations);
  const [includeArchived, setIncludeArchived] = useState(false);
  const [newRegName, setNewRegName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [managingSection, setManagingSection] = useState<{
    id: string;
    label: string;
  } | null>(null);

  async function refreshTree(showArchived = includeArchived) {
    const res = await fetch(
      `/api/org/${organizationId}/structure?includeArchived=${showArchived}`
    );
    const json = await res.json();
    if (res.ok) {
      setRegulations(json.regulations ?? []);
    }
    router.refresh();
  }

  async function createNode(payload: Record<string, unknown>) {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/org/${organizationId}/structure`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to add node.");
        return;
      }
      await refreshTree();
    } finally {
      setBusy(false);
    }
  }

  async function renameNode(nodeType: string, nodeId: string, current: string) {
    const next = await dialog.prompt({
      title: `Rename ${nodeType}`,
      label: "New name",
      defaultValue: current,
      confirmLabel: "Save Name",
    });
    if (!next || next.trim() === current) return;

    const payload =
      nodeType === "year" || nodeType === "semester"
        ? { label: next.trim() }
        : { name: next.trim() };

    const res = await fetch(
      `/api/org/${organizationId}/structure/${nodeType}/${nodeId}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }
    );
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Unable to rename node.");
      return;
    }
    await refreshTree();
  }

  async function toggleArchive(
    nodeType: string,
    nodeId: string,
    archived: boolean
  ) {
    const res = await fetch(
      `/api/org/${organizationId}/structure/${nodeType}/${nodeId}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ archived }),
      }
    );
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Unable to update archive state.");
      return;
    }
    await refreshTree();
  }

  async function copyRegulation(regId: string, sourceName: string) {
    const targetName = await dialog.prompt({
      title: `Copy "${sourceName}"`,
      description:
        "Duplicates all departments, batches, years, semesters, and sections into a new regulation.",
      label: "Target regulation name",
      defaultValue: "R26 Regulation",
      placeholder: "e.g. R26 Regulation",
      confirmLabel: "Copy Regulation",
    });
    if (!targetName?.trim()) return;

    setBusy(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/org/${organizationId}/regulations/${regId}/copy`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ targetName: targetName.trim() }),
        }
      );
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Unable to copy regulation.");
        return;
      }
      await refreshTree();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Organization Structure
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Navigate Regulation → Department → Batch → Year (2 semesters per year, Sem 1–8)
            → Section. Deleted nodes are archived first so content is never lost.
          </p>
        </div>

        <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
          <input
            type="checkbox"
            checked={includeArchived}
            onChange={(e) => {
              const checked = e.target.checked;
              setIncludeArchived(checked);
              void refreshTree(checked);
            }}
            className="rounded border-slate-300"
          />
          Show archived nodes
        </label>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      {canManageStructure && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!newRegName.trim()) return;
            void createNode({
              nodeType: "REGULATION",
              name: newRegName.trim(),
            });
            setNewRegName("");
          }}
          className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
        >
          <input
            type="text"
            value={newRegName}
            onChange={(e) => setNewRegName(e.target.value)}
            placeholder="New regulation name (e.g. R25 Regulation)"
            className="flex-1 min-w-[220px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
          >
            <FolderPlus className="h-4 w-4" />
            Add Regulation
          </button>
        </form>
      )}

      <div className="space-y-4">
        {regulations.length === 0 && (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white/70 p-8 text-center text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-900/50 dark:text-slate-400">
            No regulations yet. Add your first regulation above to start building your academic hierarchy.
          </div>
        )}
        {regulations.map((reg) => (
          <div
            key={reg.id}
            className={`rounded-2xl border bg-white p-5 dark:bg-slate-900 ${
              focusNodeId === reg.id
                ? "border-indigo-500 ring-2 ring-indigo-500/20"
                : "border-slate-200 dark:border-slate-800"
            }`}
          >
            {/* Level 1: Regulation */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Link
                  href={`/org/${organizationSlug}/${reg.id}`}
                  className="text-lg font-bold hover:text-indigo-600"
                >
                  {reg.name}
                </Link>
                {reg.archivedAt && (
                  <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                    Archived
                  </span>
                )}
              </div>

              {canManageStructure && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void copyRegulation(reg.id, reg.name)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                  >
                    <Copy className="h-3.5 w-3.5" /> Duplicate
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const values = await dialog.formPrompt({
                        title: `Add Department to ${reg.name}`,
                        description:
                          "Create an academic department inside this regulation.",
                        confirmLabel: "Add Department",
                        fields: [
                          {
                            name: "code",
                            label: "Department code (e.g. CSM, CSE, ECE)",
                            defaultValue: "CSM",
                            placeholder: "CSM",
                            uppercase: true,
                          },
                          {
                            name: "name",
                            label: "Department full name",
                            defaultValue: "Computer Science & Engineering (AI & ML)",
                            placeholder: "Computer Science & Engineering",
                          },
                        ],
                      });
                      if (!values?.code?.trim() || !values?.name?.trim()) return;
                      void createNode({
                        nodeType: "DEPARTMENT",
                        regulationId: reg.id,
                        code: values.code.trim(),
                        name: values.name.trim(),
                      });
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                  >
                    <FolderPlus className="h-3.5 w-3.5" /> + Department
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void renameNode("regulation", reg.id, reg.name)
                    }
                    className="rounded-lg border border-slate-200 p-1.5 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                    title="Rename regulation"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void toggleArchive("regulation", reg.id, !reg.archivedAt)
                    }
                    className="rounded-lg border border-slate-200 p-1.5 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                    title={reg.archivedAt ? "Restore" : "Archive"}
                  >
                    {reg.archivedAt ? (
                      <RotateCcw className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <Archive className="h-3.5 w-3.5 text-amber-600" />
                    )}
                  </button>
                </div>
              )}
            </div>

            {/* Level 2: Departments */}
            <div className="mt-4 space-y-4">
              {reg.departments.map((dept) => (
                <div
                  key={dept.id}
                  className={`ml-2 rounded-xl border-l-2 pl-4 ${
                    focusNodeId === dept.id
                      ? "border-indigo-500 bg-indigo-50/30 py-2 pr-3 dark:bg-indigo-950/20"
                      : "border-indigo-300 dark:border-indigo-800"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Link
                      href={`/org/${organizationSlug}/${dept.id}`}
                      className="text-sm font-semibold hover:text-indigo-600"
                    >
                      {dept.code} — {dept.name}
                      {dept.archivedAt && " (Archived)"}
                    </Link>

                    {canManageStructure && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={async () => {
                            const batchName = await dialog.prompt({
                              title: `Add Batch to ${dept.code}`,
                              description:
                                "Specify the cohort batch span (e.g. 2025 to 2029 batch).",
                              label: "Batch name",
                              defaultValue: "2025 to 2029 batch",
                              placeholder: "2025 to 2029 batch",
                              confirmLabel: "Add Batch",
                            });
                            if (!batchName?.trim()) return;
                            void createNode({
                              nodeType: "BATCH",
                              departmentId: dept.id,
                              name: batchName.trim(),
                            });
                          }}
                          className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                        >
                          + Batch
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void renameNode("department", dept.id, dept.name)
                          }
                          className="rounded-lg border border-slate-200 p-1 hover:bg-slate-100 dark:border-slate-700"
                          title="Rename department"
                        >
                          <Edit3 className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void toggleArchive(
                              "department",
                              dept.id,
                              !dept.archivedAt
                            )
                          }
                          className="rounded-lg border border-slate-200 p-1 hover:bg-slate-100 dark:border-slate-700"
                        >
                          {dept.archivedAt ? (
                            <RotateCcw className="h-3 w-3 text-emerald-600" />
                          ) : (
                            <Archive className="h-3 w-3 text-amber-600" />
                          )}
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Level 3: Batches */}
                  <div className="mt-3 space-y-3">
                    {dept.batches.map((batch) => (
                      <div
                        key={batch.id}
                        className={`rounded-xl border p-3.5 ${
                          focusNodeId === batch.id
                            ? "border-indigo-500 bg-indigo-50/40 dark:bg-indigo-950/20"
                            : "border-slate-200 bg-slate-50/60 dark:border-slate-800 dark:bg-slate-950/60"
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <Link
                            href={`/org/${organizationSlug}/${batch.id}`}
                            className="text-xs font-semibold uppercase tracking-wide text-indigo-700 hover:underline dark:text-indigo-300"
                          >
                            {batch.name}
                            {batch.archivedAt && " (Archived)"}
                          </Link>

                          {canManageStructure && (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={async () => {
                                  const values = await dialog.formPrompt({
                                    title: `Add Year to ${batch.name}`,
                                    description:
                                      "Create an academic year inside this batch (e.g. 1 year).",
                                    confirmLabel: "Add Year",
                                    fields: [
                                      {
                                        name: "yearNumber",
                                        label: "Year number (1-6)",
                                        type: "number",
                                        min: 1,
                                        max: 6,
                                        defaultValue: "1",
                                      },
                                      {
                                        name: "label",
                                        label: "Year label",
                                        defaultValue: "1 year",
                                        placeholder: "1 year",
                                      },
                                    ],
                                  });
                                  if (!values?.yearNumber) return;
                                  const yearNumber = Number(values.yearNumber);
                                  if (yearNumber >= 1 && yearNumber <= 6) {
                                    void createNode({
                                      nodeType: "YEAR",
                                      batchId: batch.id,
                                      yearNumber,
                                      label:
                                        values.label?.trim() ||
                                        `${yearNumber} year`,
                                    });
                                  }
                                }}
                                className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900"
                              >
                                + Year
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void renameNode("batch", batch.id, batch.name)
                                }
                                className="rounded p-1 hover:bg-slate-200 dark:hover:bg-slate-800"
                                title="Rename batch"
                              >
                                <Edit3 className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void toggleArchive(
                                    "batch",
                                    batch.id,
                                    !batch.archivedAt
                                  )
                                }
                                className="rounded p-1 hover:bg-slate-200 dark:hover:bg-slate-800"
                              >
                                {batch.archivedAt ? (
                                  <RotateCcw className="h-3 w-3 text-emerald-600" />
                                ) : (
                                  <Archive className="h-3 w-3 text-amber-600" />
                                )}
                              </button>
                            </div>
                          )}
                        </div>

                        {/* Level 4: Years */}
                        <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2">
                          {batch.years.map((yr) => (
                            <div
                              key={yr.id}
                              className={`rounded-xl border p-3 ${
                                focusNodeId === yr.id
                                  ? "border-indigo-500 bg-indigo-50/40 dark:bg-indigo-950/30"
                                  : "border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/90"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <Link
                                  href={`/org/${organizationSlug}/${yr.id}`}
                                  className="text-xs font-semibold hover:text-indigo-600"
                                >
                                  {yr.label}
                                  {yr.archivedAt && " (Archived)"}
                                </Link>

                                {canManageStructure && (
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        const secName = await dialog.prompt({
                                          title: `Add Section to ${dept.code} · ${yr.label}`,
                                          label: `Section name (e.g. ${dept.code}-A)`,
                                          defaultValue: `${dept.code}-A`,
                                          placeholder: `${dept.code}-A`,
                                          confirmLabel: "Add Section",
                                        });
                                        if (!secName?.trim()) return;
                                        void createNode({
                                          nodeType: "SECTION",
                                          yearId: yr.id,
                                          name: secName.trim(),
                                        });
                                      }}
                                      className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800"
                                    >
                                      + Section
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void renameNode("year", yr.id, yr.label)
                                      }
                                      className="rounded p-1 hover:bg-slate-200 dark:hover:bg-slate-800"
                                      title="Rename year"
                                    >
                                      <Edit3 className="h-3 w-3" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void toggleArchive(
                                          "year",
                                          yr.id,
                                          !yr.archivedAt
                                        )
                                      }
                                      className="rounded p-1 hover:bg-slate-200 dark:hover:bg-slate-800"
                                    >
                                      {yr.archivedAt ? (
                                        <RotateCcw className="h-3 w-3 text-emerald-600" />
                                      ) : (
                                        <Archive className="h-3 w-3 text-amber-600" />
                                      )}
                                    </button>
                                  </div>
                                )}
                              </div>

                              {/* 2 Semesters inside Year */}
                              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                {(yr.semesters && yr.semesters.length > 0
                                  ? yr.semesters
                                  : getDefaultSemestersForYear(yr.yearNumber).map((sem) => ({
                                      id: `${yr.id}-s${sem.semesterNumber}`,
                                      semesterNumber: sem.semesterNumber,
                                      label: sem.label,
                                      archivedAt: null,
                                      _count: undefined,
                                    }))
                                ).map((sem) => (
                                  <span
                                    key={sem.id}
                                    className="inline-flex items-center gap-1.5 rounded-md border border-indigo-200/70 bg-indigo-50/70 px-2 py-0.5 text-[11px] font-medium text-indigo-700 dark:border-indigo-800/70 dark:bg-indigo-950/50 dark:text-indigo-300"
                                  >
                                    <span>{sem.label}</span>
                                    {sem._count && (
                                      <span className="text-[10px] opacity-75">
                                        {sem._count.subjects}s · {sem._count.contentItems}c
                                      </span>
                                    )}
                                    {canManageStructure && !sem.id.includes("-s") && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          void renameNode("semester", sem.id, sem.label)
                                        }
                                        title="Rename semester"
                                        className="opacity-70 hover:opacity-100"
                                      >
                                        <Edit3 className="h-2.5 w-2.5" />
                                      </button>
                                    )}
                                  </span>
                                ))}
                              </div>

                              {/* Level 5: Sections */}
                              <div className="mt-2 flex flex-wrap gap-2">
                                {yr.sections.map((sec) => {
                                  const secSemLinks =
                                    sec.semesterLinks ??
                                    getDefaultSemestersForYear(yr.yearNumber).map((s) => ({
                                      number: s.semesterNumber,
                                      subjects: 0,
                                    }));
                                  return (
                                  <div
                                    key={sec.id}
                                    className={`flex flex-wrap items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs ${
                                      focusNodeId === sec.id
                                        ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-950/60"
                                        : "border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-950/70"
                                    }`}
                                  >
                                    <Link
                                      href={`/org/${organizationSlug}/${sec.id}`}
                                      className="font-semibold hover:text-indigo-600"
                                    >
                                      {sec.name}
                                    </Link>
                                    <span className="text-[11px] text-slate-400">
                                      {sec._count.memberships}m ·{" "}
                                      {sec._count.subjects}s ·{" "}
                                      {sec._count.contentItems}c
                                    </span>
                                    <div className="inline-flex items-center gap-1">
                                      {secSemLinks.map((sl) => (
                                        <Link
                                          key={sl.number}
                                          href={`/subjects?sectionId=${sec.id}&semester=${sl.number}`}
                                          title={`View Semester ${sl.number} subjects`}
                                          className="rounded border border-line bg-bg-elev px-1.5 py-0.5 text-[10px] font-medium text-ink-muted hover:text-ink"
                                        >
                                          Sem {sl.number} ({sl.subjects})
                                        </Link>
                                      ))}
                                    </div>
                                    <Link
                                      href={`/members?sectionId=${sec.id}`}
                                      title="Members in this section"
                                      className="text-slate-500 hover:text-indigo-600"
                                    >
                                      <Users className="h-3.5 w-3.5" />
                                    </Link>
                                    {canInviteMembers && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setManagingSection({
                                            id: sec.id,
                                            label: `${reg.name} → ${dept.code} → ${batch.name} → ${yr.label} → ${sec.name}`,
                                          })
                                        }
                                        title="Add or manage allowed student emails for this section"
                                        className="inline-flex items-center gap-1 rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[11px] font-medium text-indigo-700 hover:bg-indigo-100 dark:border-indigo-800/70 dark:bg-indigo-950/60 dark:text-indigo-300 dark:hover:bg-indigo-900/70"
                                      >
                                        <MailPlus className="h-3 w-3" />
                                        <span>Students</span>
                                      </button>
                                    )}
                                    {canManageStructure && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          void renameNode(
                                            "section",
                                            sec.id,
                                            sec.name
                                          )
                                        }
                                        title="Rename section"
                                      >
                                        <Edit3 className="h-3 w-3 text-slate-400 hover:text-indigo-600" />
                                      </button>
                                    )}
                                    {canManageStructure && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          void toggleArchive(
                                            "section",
                                            sec.id,
                                            !sec.archivedAt
                                          )
                                        }
                                        title={
                                          sec.archivedAt ? "Restore" : "Archive"
                                        }
                                      >
                                        {sec.archivedAt ? (
                                          <RotateCcw className="h-3 w-3 text-emerald-600" />
                                        ) : (
                                          <Archive className="h-3 w-3 text-amber-600" />
                                        )}
                                      </button>
                                    )}
                                  </div>
                                  );
                                })}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      <AnimatePresence>
        {managingSection && (
          <SectionStudentsModal
            organizationId={organizationId}
            sectionId={managingSection.id}
            sectionLabel={managingSection.label}
            onClose={() => setManagingSection(null)}
            onChanged={() => void refreshTree()}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
