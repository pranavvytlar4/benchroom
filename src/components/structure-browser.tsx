"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Archive,
  ClipboardCheck,
  ClipboardPaste,
  Copy,
  Edit3,
  FolderPlus,
  MailPlus,
  RotateCcw,
  Undo2,
  Users,
  X,
} from "lucide-react";
import { AnimatePresence } from "motion/react";
import { DepartmentFacultyModal } from "@/components/department-faculty-modal";
import { SectionStudentsModal } from "@/components/section-students-modal";
import { UndoBanner, useUndoStack } from "@/components/ui/undo-banner";
import { useStudioDialog } from "@/components/ui/studio-dialog";
import { getDefaultSemestersForYear } from "@/lib/semesters";
import {
  parseMultipleDepartments,
  parseMultipleSections,
  parseMultipleYears,
} from "@/lib/batch-input";
import {
  suggestCopyLabel,
  suggestNextSectionName,
  type StructureCopySourceType,
  type StructureCopyTargetType,
} from "@/lib/structure-copy";
import {
  collectArchivedStructureNodes,
  type ArchivedStructureNodeItem,
  type StructureNodeTypeSlug,
} from "@/lib/undo-history";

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
  initialArchivedNodes?: ArchivedStructureNodeItem[];
  canManageStructure: boolean;
  canManageOrgRoot?: boolean;
  canInviteMembers?: boolean;
  focusNodeId?: string;
}

export function StructureBrowser({
  organizationId,
  organizationSlug,
  initialRegulations,
  initialArchivedNodes = [],
  canManageStructure,
  canManageOrgRoot = true,
  canInviteMembers = false,
  focusNodeId,
}: StructureBrowserProps) {
  const router = useRouter();
  const dialog = useStudioDialog();
  const [regulations, setRegulations] = useState(initialRegulations);
  const [archivedNodes, setArchivedNodes] =
    useState<ArchivedStructureNodeItem[]>(initialArchivedNodes);
  const [includeArchived, setIncludeArchived] = useState(false);
  const [showArchivedTray, setShowArchivedTray] = useState(false);
  const [newRegName, setNewRegName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const undo = useUndoStack({
    enableShortcut: canManageStructure,
    onError: (msg) => setError(msg),
  });
  const [copiedNode, setCopiedNode] = useState<
    | { type: "REGULATION"; id: string; label: string; detail: string }
    | {
        type: "DEPARTMENT";
        id: string;
        label: string;
        code: string;
        name: string;
        detail: string;
      }
    | { type: "BATCH"; id: string; label: string; detail: string }
    | {
        type: "YEAR";
        id: string;
        label: string;
        yearNumber: number;
        detail: string;
      }
    | { type: "SEMESTER"; id: string; label: string; detail: string }
    | {
        type: "SECTION";
        id: string;
        label: string;
        name: string;
        deptCode: string;
        detail: string;
      }
    | null
  >(null);
  const [managingSection, setManagingSection] = useState<{
    id: string;
    label: string;
  } | null>(null);
  const [managingDepartment, setManagingDepartment] = useState<{
    id: string;
    label: string;
  } | null>(null);

  async function refreshTree(showArchived = includeArchived) {
    if (showArchived) {
      const res = await fetch(
        `/api/org/${organizationId}/structure?includeArchived=true`
      );
      const json = await res.json();
      if (res.ok) {
        const list = (json.regulations ?? []) as RegulationNode[];
        setRegulations(list);
        setArchivedNodes(collectArchivedStructureNodes(list));
      }
    } else {
      const [activeRes, allRes] = await Promise.all([
        fetch(`/api/org/${organizationId}/structure?includeArchived=false`),
        fetch(`/api/org/${organizationId}/structure?includeArchived=true`),
      ]);
      const [activeJson, allJson] = await Promise.all([
        activeRes.json(),
        allRes.json(),
      ]);
      if (activeRes.ok) {
        setRegulations(activeJson.regulations ?? []);
      }
      if (allRes.ok) {
        setArchivedNodes(
          collectArchivedStructureNodes(allJson.regulations ?? [])
        );
      }
    }
    router.refresh();
  }

  async function patchNodeArchive(
    nodeType: StructureNodeTypeSlug,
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
      throw new Error(json.error || "Unable to update archive state.");
    }
    return json;
  }

  async function patchNodeName(
    nodeType: StructureNodeTypeSlug,
    nodeId: string,
    value: string
  ) {
    const payload =
      nodeType === "year" || nodeType === "semester"
        ? { label: value }
        : { name: value };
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
      throw new Error(json.error || "Unable to rename node.");
    }
    return json;
  }

  function resolveSingleSlug(
    nodeType: string
  ): StructureNodeTypeSlug | null {
    switch (nodeType) {
      case "REGULATION":
      case "DEPARTMENTS":
      case "DEPARTMENT":
        return nodeType === "REGULATION" ? "regulation" : "department";
      case "BATCH":
        return "batch";
      case "YEAR":
      case "YEARS":
        return "year";
      case "SEMESTER":
        return "semester";
      case "SECTION":
      case "SECTIONS":
        return "section";
      default:
        return null;
    }
  }

  async function createNode(payload: Record<string, unknown>) {
    setError(null);
    setNotice(null);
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
      if (typeof json.createdCount === "number") {
        setNotice(
          `Added ${json.createdCount} item${json.createdCount === 1 ? "" : "s"}${
            json.skippedCount ? ` (${json.skippedCount} already existed)` : ""
          }.`
        );
      }
      const slug = resolveSingleSlug(String(payload.nodeType ?? ""));
      const singleId = json.node?.id as string | undefined;
      const singleName =
        (json.node?.name as string | undefined) ??
        (json.node?.label as string | undefined) ??
        (json.node?.code as string | undefined) ??
        "item";
      const batchNodes = Array.isArray(json.nodes)
        ? (json.nodes as Array<{ id: string }>)
        : null;

      if (slug && singleId) {
        undo.pushUndo({
          label: `Added ${slug} "${singleName}"`,
          undoLabel: "Undo Add",
          undo: async () => {
            await patchNodeArchive(slug, singleId, true);
            setNotice(`Undid adding ${slug} "${singleName}".`);
            await refreshTree();
          },
        });
      } else if (slug && batchNodes && batchNodes.length > 0) {
        const createdIds = batchNodes.map((n) => n.id);
        undo.pushUndo({
          label: `Added ${createdIds.length} ${slug}${createdIds.length === 1 ? "" : "s"}`,
          undoLabel: "Undo Add",
          undo: async () => {
            await Promise.all(
              createdIds.map((id) => patchNodeArchive(slug, id, true))
            );
            setNotice(`Undid adding ${createdIds.length} ${slug}(s).`);
            await refreshTree();
          },
        });
      }

      await refreshTree();
    } finally {
      setBusy(false);
    }
  }

  async function renameNode(
    nodeType: StructureNodeTypeSlug,
    nodeId: string,
    current: string
  ) {
    const next = await dialog.prompt({
      title: `Rename ${nodeType}`,
      label: "New name",
      defaultValue: current,
      confirmLabel: "Save Name",
    });
    const nextTrimmed = next?.trim();
    if (!nextTrimmed || nextTrimmed === current) return;

    setError(null);
    setBusy(true);
    try {
      await patchNodeName(nodeType, nodeId, nextTrimmed);
      undo.pushUndo({
        label: `Renamed ${nodeType} "${current}" → "${nextTrimmed}"`,
        undoLabel: "Undo Rename",
        undo: async () => {
          await patchNodeName(nodeType, nodeId, current);
          setNotice(`Restored ${nodeType} name to "${current}".`);
          await refreshTree();
        },
      });
      await refreshTree();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to rename node.");
    } finally {
      setBusy(false);
    }
  }

  async function toggleArchive(
    nodeType: StructureNodeTypeSlug,
    nodeId: string,
    archived: boolean,
    displayLabel?: string
  ) {
    setError(null);
    setNotice(null);
    setBusy(true);
    const labelText = displayLabel || nodeType;
    try {
      await patchNodeArchive(nodeType, nodeId, archived);
      if (archived) {
        undo.pushUndo({
          label: `Archived ${nodeType} "${labelText}"`,
          undoLabel: "Undo Archive",
          undo: async () => {
            await patchNodeArchive(nodeType, nodeId, false);
            setNotice(`Restored ${nodeType} "${labelText}".`);
            await refreshTree();
          },
        });
      } else {
        undo.pushUndo({
          label: `Restored ${nodeType} "${labelText}"`,
          undoLabel: "Undo Restore",
          undo: async () => {
            await patchNodeArchive(nodeType, nodeId, true);
            setNotice(`Re-archived ${nodeType} "${labelText}".`);
            await refreshTree();
          },
        });
      }
      await refreshTree();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to update archive state."
      );
    } finally {
      setBusy(false);
    }
  }

  async function executePaste(payload: {
    sourceType: StructureCopySourceType;
    sourceId: string;
    targetType: StructureCopyTargetType;
    targetId: string;
    targetName?: string;
    targetCode?: string;
    targetYearNumber?: number;
  }) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/org/${organizationId}/structure/copy`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Unable to paste structure item.");
        return;
      }
      const desc = json.summary?.description || "Pasted successfully.";
      setNotice(desc);

      const pastedSlug = resolveSingleSlug(payload.sourceType);
      const createdTargetId = json.summary?.targetId as string | undefined;
      const createdNewContainer =
        (payload.sourceType as string) !== (payload.targetType as string) &&
        ((payload.sourceType === "REGULATION" &&
          json.summary?.createdRegulations === 1) ||
          (payload.sourceType === "DEPARTMENT" &&
            json.summary?.createdDepartments === 1) ||
          (payload.sourceType === "BATCH" &&
            json.summary?.createdBatches === 1) ||
          (payload.sourceType === "YEAR" &&
            json.summary?.createdYears === 1) ||
          (payload.sourceType === "SECTION" &&
            json.summary?.createdSections === 1));

      if (pastedSlug && createdTargetId && createdNewContainer) {
        undo.pushUndo({
          label: desc,
          undoLabel: "Undo Paste",
          undo: async () => {
            await patchNodeArchive(pastedSlug, createdTargetId, true);
            setNotice(`Undid paste: archived newly created ${pastedSlug}.`);
            await refreshTree();
          },
        });
      }

      await refreshTree();
    } finally {
      setBusy(false);
    }
  }

  async function pasteRegulationAtRoot() {
    if (copiedNode?.type !== "REGULATION") return;
    const defaultName = suggestCopyLabel(
      copiedNode.label,
      regulations.map((r) => r.name)
    );
    const targetName = await dialog.prompt({
      title: `Paste Regulation "${copiedNode.label}"`,
      description:
        "Creates a new regulation with all departments, batches, years, semesters, sections, and subjects.",
      label: "New regulation name",
      defaultValue: defaultName,
      placeholder: "e.g. R26 Regulation",
      confirmLabel: "Paste Regulation",
    });
    if (!targetName?.trim()) return;
    await executePaste({
      sourceType: "REGULATION",
      sourceId: copiedNode.id,
      targetType: "ORGANIZATION",
      targetId: organizationId,
      targetName: targetName.trim(),
    });
  }

  async function pasteDepartmentIntoRegulation(reg: RegulationNode) {
    if (copiedNode?.type !== "DEPARTMENT") return;
    const codeConflict = reg.departments.some(
      (d) => d.code.toUpperCase() === copiedNode.code.toUpperCase()
    );
    if (!codeConflict) {
      await executePaste({
        sourceType: "DEPARTMENT",
        sourceId: copiedNode.id,
        targetType: "REGULATION",
        targetId: reg.id,
        targetCode: copiedNode.code,
        targetName: copiedNode.name,
      });
      return;
    }

    const values = await dialog.formPrompt({
      title: `Paste Department into ${reg.name}`,
      description: `Code "${copiedNode.code}" already exists in ${reg.name}. Choose a new code and name for the copy.`,
      confirmLabel: "Paste Department",
      fields: [
        {
          name: "code",
          label: "Department code",
          defaultValue: suggestCopyLabel(
            copiedNode.code,
            reg.departments.map((d) => d.code),
            "2"
          ),
          uppercase: true,
        },
        {
          name: "name",
          label: "Department name",
          defaultValue: suggestCopyLabel(
            copiedNode.name,
            reg.departments.map((d) => d.name)
          ),
        },
      ],
    });
    if (!values?.code?.trim() || !values?.name?.trim()) return;
    await executePaste({
      sourceType: "DEPARTMENT",
      sourceId: copiedNode.id,
      targetType: "REGULATION",
      targetId: reg.id,
      targetCode: values.code.trim(),
      targetName: values.name.trim(),
    });
  }

  async function pasteBatchIntoDepartment(dept: DepartmentNode) {
    if (copiedNode?.type !== "BATCH") return;
    const nameConflict = dept.batches.some(
      (b) => b.name.toLowerCase() === copiedNode.label.toLowerCase()
    );
    if (!nameConflict) {
      await executePaste({
        sourceType: "BATCH",
        sourceId: copiedNode.id,
        targetType: "DEPARTMENT",
        targetId: dept.id,
        targetName: copiedNode.label,
      });
      return;
    }

    const targetName = await dialog.prompt({
      title: `Paste Batch into ${dept.code}`,
      description: `Batch "${copiedNode.label}" already exists in ${dept.code}. Enter a name for the pasted batch.`,
      label: "New batch name",
      defaultValue: suggestCopyLabel(
        copiedNode.label,
        dept.batches.map((b) => b.name)
      ),
      confirmLabel: "Paste Batch",
    });
    if (!targetName?.trim()) return;
    await executePaste({
      sourceType: "BATCH",
      sourceId: copiedNode.id,
      targetType: "DEPARTMENT",
      targetId: dept.id,
      targetName: targetName.trim(),
    });
  }

  async function pasteSectionIntoYear(dept: DepartmentNode, yr: YearNode) {
    if (copiedNode?.type !== "SECTION") return;
    const conflict = yr.sections.some(
      (s) => s.name.toUpperCase() === copiedNode.name.toUpperCase()
    );
    if (!conflict) {
      await executePaste({
        sourceType: "SECTION",
        sourceId: copiedNode.id,
        targetType: "YEAR",
        targetId: yr.id,
        targetName: copiedNode.name,
      });
      return;
    }

    const nextName = suggestNextSectionName(
      copiedNode.name,
      dept.code,
      yr.sections.map((s) => s.name)
    );
    const chosen = await dialog.prompt({
      title: `Paste Section into ${dept.code} · ${yr.label}`,
      description: `Section "${copiedNode.name}" already exists in ${yr.label}. Enter a new section name.`,
      label: "Section name",
      defaultValue: nextName,
      confirmLabel: "Paste Section",
    });
    if (!chosen?.trim()) return;
    await executePaste({
      sourceType: "SECTION",
      sourceId: copiedNode.id,
      targetType: "YEAR",
      targetId: yr.id,
      targetName: chosen.trim(),
    });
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

        <div className="flex flex-wrap items-center gap-2.5">
          {canManageStructure && (
            <>
              <button
                type="button"
                disabled={busy || undo.undoing || undo.undoCount === 0}
                onClick={() => void undo.triggerUndo()}
                title={
                  undo.latestEntry
                    ? `Undo: ${undo.latestEntry.label} (Ctrl+Z)`
                    : "No recent action to undo"
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/35 bg-amber-500/12 px-3 py-1.5 text-xs font-semibold text-amber-400 transition hover:bg-amber-500/20 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Undo2 className="h-3.5 w-3.5" />
                Undo
                {undo.undoCount > 0 ? ` (${undo.undoCount})` : ""}
              </button>

              <button
                type="button"
                onClick={() => {
                  const next = !showArchivedTray;
                  setShowArchivedTray(next);
                  if (next) {
                    void refreshTree(includeArchived);
                  }
                }}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                  showArchivedTray
                    ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-400"
                    : archivedNodes.length > 0
                      ? "border-amber-500/30 bg-bg-elev text-amber-300 hover:border-amber-400/50"
                      : "border-line bg-bg-elev text-ink-muted hover:text-ink"
                }`}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Restore Archived ({archivedNodes.length})
              </button>
            </>
          )}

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
      </div>

      {canManageStructure && undo.bannerEntry && (
        <UndoBanner
          label={undo.bannerEntry.label}
          undoLabel={undo.bannerEntry.undoLabel ?? "Undo"}
          remainingCount={undo.undoCount}
          busy={undo.undoing}
          onUndo={() => void undo.triggerUndo(undo.bannerEntry!.id)}
          onDismiss={undo.dismissBanner}
        />
      )}

      {canManageStructure && showArchivedTray && (
        <div className="rounded-2xl border border-line bg-bg-elev p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2.5">
            <div>
              <h2 className="text-sm font-semibold text-ink">
                Archived Structure Nodes — Undo Archive / Restore
              </h2>
              <p className="text-xs text-ink-muted">
                Anything archived earlier (even before refreshing the page) can
                be restored in one click without losing its subjects or files.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowArchivedTray(false)}
              className="rounded-lg p-1 text-ink-muted hover:bg-bg-subtle hover:text-ink"
              aria-label="Close archived items tray"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {archivedNodes.length === 0 ? (
            <p className="py-4 text-center text-xs text-ink-muted">
              No archived regulations, departments, batches, years, semesters,
              or sections.
            </p>
          ) : (
            <div className="mt-3 max-h-72 space-y-2 overflow-y-auto pr-1">
              {archivedNodes.map((item) => (
                <div
                  key={`${item.nodeType}-${item.nodeId}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-bg-subtle/60 px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-amber-300">
                        {item.nodeTypeLabel}
                      </span>
                      <span className="font-semibold text-ink">
                        {item.label}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-ink-muted">
                      Location: {item.parentPath}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void toggleArchive(
                        item.nodeType,
                        item.nodeId,
                        false,
                        item.label
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-400 transition hover:bg-emerald-500/25 disabled:opacity-50"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Restore
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-400">
          {error}
        </div>
      )}

      {notice && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs font-medium text-emerald-400">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="opacity-70 hover:opacity-100"
            aria-label="Dismiss notice"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {canManageStructure && canManageOrgRoot && (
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
          {copiedNode?.type === "REGULATION" && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void pasteRegulationAtRoot()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-accent/40 bg-accent/15 px-3.5 py-2 text-xs font-semibold text-accent transition hover:bg-accent/25 disabled:opacity-60"
            >
              <ClipboardPaste className="h-4 w-4" />
              Paste Regulation
            </button>
          )}
        </form>
      )}

      {canManageStructure && copiedNode && (
        <div className="sticky top-3 z-20 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-accent/40 bg-bg-elev/95 px-4 py-3 text-xs shadow-lg backdrop-blur">
          <div className="flex flex-wrap items-center gap-2">
            <ClipboardCheck className="h-4 w-4 shrink-0 text-accent" />
            <span className="font-semibold text-ink">
              Copied {copiedNode.type.toLowerCase()}:{" "}
              <span className="text-accent">{copiedNode.label}</span>
            </span>
            <span className="text-ink-muted">· {copiedNode.detail}</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden text-[11px] text-ink-muted sm:inline">
              Click Paste on any compatible destination below
            </span>
            <button
              type="button"
              onClick={() => setCopiedNode(null)}
              className="inline-flex items-center gap-1 rounded-lg border border-line bg-bg-subtle px-2.5 py-1 text-[11px] font-semibold text-ink hover:border-line-strong"
            >
              <X className="h-3 w-3" /> Clear
            </button>
          </div>
        </div>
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

              {canManageStructure && canManageOrgRoot && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setCopiedNode({
                        type: "REGULATION",
                        id: reg.id,
                        label: reg.name,
                        detail: `${reg.departments.length} department${reg.departments.length === 1 ? "" : "s"}`,
                      });
                    }}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                      copiedNode?.type === "REGULATION" && copiedNode.id === reg.id
                        ? "border-accent/50 bg-accent/15 text-accent"
                        : "border-slate-200 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                    }`}
                  >
                    <Copy className="h-3.5 w-3.5" />
                    {copiedNode?.type === "REGULATION" && copiedNode.id === reg.id
                      ? "Copied"
                      : "Copy"}
                  </button>
                  {copiedNode?.type === "DEPARTMENT" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void pasteDepartmentIntoRegulation(reg)}
                      className="inline-flex items-center gap-1 rounded-lg border border-accent/40 bg-accent/15 px-2.5 py-1 text-xs font-semibold text-accent transition hover:bg-accent/25 disabled:opacity-60"
                    >
                      <ClipboardPaste className="h-3.5 w-3.5" /> Paste Dept
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={async () => {
                      const raw = await dialog.prompt({
                        title: `Add Department(s) to ${reg.name}`,
                        description:
                          "Enter one or multiple departments (comma or line separated: CODE - Full Name, or just CODE).",
                        label: "Departments",
                        multiline: true,
                        rows: 4,
                        defaultValue:
                          "CSM - Computer Science & Engineering (AI & ML)",
                        placeholder:
                          "CSM - Computer Science & Engineering (AI & ML)\nCSD - Computer Science & Engineering (DS)\nCSE - Computer Science & Engineering",
                        presets: [
                          {
                            label: "CSE · CSM · CSD",
                            value:
                              "CSE - Computer Science & Engineering\nCSM - Computer Science & Engineering (AI & ML)\nCSD - Computer Science & Engineering (Data Science)",
                          },
                          {
                            label: "ECE · EEE · MECH · CIVIL",
                            value:
                              "ECE - Electronics & Communication Engineering\nEEE - Electrical & Electronics Engineering\nMECH - Mechanical Engineering\nCIVIL - Civil Engineering",
                          },
                        ],
                        confirmLabel: "Add Department(s)",
                      });
                      if (!raw?.trim()) return;
                      const parsed = parseMultipleDepartments(raw);
                      if (parsed.length === 0) {
                        setError(
                          "Enter at least one department code (2-16 characters)."
                        );
                        return;
                      }
                      if (parsed.length === 1) {
                        void createNode({
                          nodeType: "DEPARTMENT",
                          regulationId: reg.id,
                          code: parsed[0].code,
                          name: parsed[0].name,
                        });
                      } else {
                        void createNode({
                          nodeType: "DEPARTMENTS",
                          regulationId: reg.id,
                          departments: parsed,
                        });
                      }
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
                      void toggleArchive(
                        "regulation",
                        reg.id,
                        !reg.archivedAt,
                        reg.name
                      )
                    }
                    className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-medium transition ${
                      reg.archivedAt
                        ? "border-emerald-500/35 bg-emerald-500/12 text-emerald-500 hover:bg-emerald-500/20"
                        : "border-slate-200 p-1.5 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                    }`}
                    title={
                      reg.archivedAt
                        ? `Restore ${reg.name}`
                        : `Archive ${reg.name}`
                    }
                  >
                    {reg.archivedAt ? (
                      <>
                        <RotateCcw className="h-3.5 w-3.5" />
                        Restore
                      </>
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

                    <div className="flex flex-wrap items-center gap-1.5">
                      {(canInviteMembers || canManageStructure) &&
                        !dept.archivedAt && (
                          <button
                            type="button"
                            onClick={() =>
                              setManagingDepartment({
                                id: dept.id,
                                label: `${reg.name} → ${dept.code} — ${dept.name}`,
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-accent/35 bg-accent/10 px-2.5 py-1 text-[11px] font-semibold text-accent transition hover:bg-accent/20"
                          >
                            <Users className="h-3 w-3" /> Faculty
                          </button>
                        )}
                      {canManageStructure && (
                        <>
                          <button
                          type="button"
                          onClick={() => {
                            setError(null);
                            setCopiedNode({
                              type: "DEPARTMENT",
                              id: dept.id,
                              label: dept.code,
                              code: dept.code,
                              name: dept.name,
                              detail: `${dept.batches.length} batch${dept.batches.length === 1 ? "" : "es"}`,
                            });
                          }}
                          className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
                            copiedNode?.type === "DEPARTMENT" &&
                            copiedNode.id === dept.id
                              ? "border-accent/50 bg-accent/15 text-accent"
                              : "border-slate-200 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                          }`}
                        >
                          <Copy className="h-3 w-3" />
                          {copiedNode?.type === "DEPARTMENT" &&
                          copiedNode.id === dept.id
                            ? "Copied"
                            : "Copy"}
                        </button>
                        {copiedNode?.type === "BATCH" && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void pasteBatchIntoDepartment(dept)}
                            className="inline-flex items-center gap-1 rounded-lg border border-accent/40 bg-accent/15 px-2 py-1 text-[11px] font-semibold text-accent transition hover:bg-accent/25 disabled:opacity-60"
                          >
                            <ClipboardPaste className="h-3 w-3" /> Paste Batch
                          </button>
                        )}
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
                              !dept.archivedAt,
                              `${dept.code} — ${dept.name}`
                            )
                          }
                          title={
                            dept.archivedAt
                              ? `Restore ${dept.code}`
                              : `Archive ${dept.code}`
                          }
                          className={`inline-flex items-center gap-1 rounded-lg border px-1.5 py-1 text-[11px] font-medium transition ${
                            dept.archivedAt
                              ? "border-emerald-500/35 bg-emerald-500/12 text-emerald-500 hover:bg-emerald-500/20"
                              : "border-slate-200 p-1 hover:bg-slate-100 dark:border-slate-700"
                          }`}
                        >
                          {dept.archivedAt ? (
                            <>
                              <RotateCcw className="h-3 w-3" />
                              Restore
                            </>
                          ) : (
                            <Archive className="h-3 w-3 text-amber-600" />
                          )}
                        </button>
                        </>
                      )}
                    </div>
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
                            <div className="flex flex-wrap items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setError(null);
                                  const totalSections = batch.years.reduce(
                                    (sum, y) => sum + y.sections.length,
                                    0
                                  );
                                  setCopiedNode({
                                    type: "BATCH",
                                    id: batch.id,
                                    label: batch.name,
                                    detail: `${batch.years.length} years, ${totalSections} sections`,
                                  });
                                }}
                                className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-medium transition ${
                                  copiedNode?.type === "BATCH" &&
                                  copiedNode.id === batch.id
                                    ? "border-accent/50 bg-accent/15 text-accent"
                                    : "border-slate-200 bg-white hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900"
                                }`}
                              >
                                <Copy className="h-3 w-3" />
                                {copiedNode?.type === "BATCH" &&
                                copiedNode.id === batch.id
                                  ? "Copied"
                                  : "Copy"}
                              </button>
                              {copiedNode?.type === "BATCH" &&
                                copiedNode.id !== batch.id && (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() =>
                                      void executePaste({
                                        sourceType: "BATCH",
                                        sourceId: copiedNode.id,
                                        targetType: "BATCH",
                                        targetId: batch.id,
                                      })
                                    }
                                    className="inline-flex items-center gap-1 rounded border border-accent/40 bg-accent/15 px-2 py-0.5 text-[11px] font-semibold text-accent transition hover:bg-accent/25 disabled:opacity-60"
                                  >
                                    <ClipboardPaste className="h-3 w-3" /> Paste Structure
                                  </button>
                                )}
                              {copiedNode?.type === "YEAR" && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    void executePaste({
                                      sourceType: "YEAR",
                                      sourceId: copiedNode.id,
                                      targetType: "BATCH",
                                      targetId: batch.id,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 rounded border border-accent/40 bg-accent/15 px-2 py-0.5 text-[11px] font-semibold text-accent transition hover:bg-accent/25 disabled:opacity-60"
                                >
                                  <ClipboardPaste className="h-3 w-3" /> Paste Year
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={async () => {
                                  const raw = await dialog.prompt({
                                    title: `Add Year(s) to ${batch.name}`,
                                    description:
                                      "Enter a range (1-4) or comma-separated year numbers (1-6). Creates 2 semesters per year automatically.",
                                    label: "Years to create",
                                    defaultValue: "1-4",
                                    placeholder: "1-4 or 1, 2, 3, 4",
                                    presets: [
                                      { label: "Years 1–4", value: "1-4" },
                                      { label: "Years 1–3", value: "1-3" },
                                      { label: "1 year", value: "1" },
                                      { label: "2 year", value: "2" },
                                      { label: "3 year", value: "3" },
                                      { label: "4 year", value: "4" },
                                    ],
                                    confirmLabel: "Add Year(s)",
                                  });
                                  if (!raw?.trim()) return;
                                  const parsed = parseMultipleYears(raw);
                                  if (parsed.length === 0) {
                                    setError("Enter valid year numbers between 1 and 6.");
                                    return;
                                  }
                                  if (parsed.length === 1) {
                                    void createNode({
                                      nodeType: "YEAR",
                                      batchId: batch.id,
                                      yearNumber: parsed[0].yearNumber,
                                      label: parsed[0].label,
                                    });
                                  } else {
                                    void createNode({
                                      nodeType: "YEARS",
                                      batchId: batch.id,
                                      years: parsed,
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
                                    !batch.archivedAt,
                                    `${dept.code} · ${batch.name}`
                                  )
                                }
                                title={
                                  batch.archivedAt
                                    ? `Restore ${batch.name}`
                                    : `Archive ${batch.name}`
                                }
                                className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium transition ${
                                  batch.archivedAt
                                    ? "bg-emerald-500/15 text-emerald-500 hover:bg-emerald-500/25"
                                    : "p-1 hover:bg-slate-200 dark:hover:bg-slate-800"
                                }`}
                              >
                                {batch.archivedAt ? (
                                  <>
                                    <RotateCcw className="h-3 w-3" />
                                    Restore
                                  </>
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
                                  <div className="flex flex-wrap items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setError(null);
                                        setCopiedNode({
                                          type: "YEAR",
                                          id: yr.id,
                                          label: `${dept.code} · ${yr.label}`,
                                          yearNumber: yr.yearNumber,
                                          detail: `${yr.sections.length} section${yr.sections.length === 1 ? "" : "s"}`,
                                        });
                                      }}
                                      className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-medium transition ${
                                        copiedNode?.type === "YEAR" &&
                                        copiedNode.id === yr.id
                                          ? "border-accent/50 bg-accent/15 text-accent"
                                          : "border-slate-200 bg-slate-50 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800"
                                      }`}
                                    >
                                      <Copy className="h-3 w-3" />
                                      {copiedNode?.type === "YEAR" &&
                                      copiedNode.id === yr.id
                                        ? "Copied"
                                        : "Copy"}
                                    </button>
                                    {copiedNode?.type === "YEAR" &&
                                      copiedNode.id !== yr.id && (
                                        <button
                                          type="button"
                                          disabled={busy}
                                          onClick={() =>
                                            void executePaste({
                                              sourceType: "YEAR",
                                              sourceId: copiedNode.id,
                                              targetType: "YEAR",
                                              targetId: yr.id,
                                            })
                                          }
                                          className="inline-flex items-center gap-1 rounded border border-accent/40 bg-accent/15 px-2 py-0.5 text-[11px] font-semibold text-accent transition hover:bg-accent/25 disabled:opacity-60"
                                        >
                                          <ClipboardPaste className="h-3 w-3" />{" "}
                                          Paste Sections
                                        </button>
                                      )}
                                    {copiedNode?.type === "SECTION" && (
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() =>
                                          void pasteSectionIntoYear(dept, yr)
                                        }
                                        className="inline-flex items-center gap-1 rounded border border-accent/40 bg-accent/15 px-2 py-0.5 text-[11px] font-semibold text-accent transition hover:bg-accent/25 disabled:opacity-60"
                                      >
                                        <ClipboardPaste className="h-3 w-3" />{" "}
                                        Paste Section
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        const raw = await dialog.prompt({
                                          title: `Add Section(s) to ${dept.code} · ${yr.label}`,
                                          description:
                                            "Enter one section or multiple sections separated by commas or new lines.",
                                          label: "Section names",
                                          multiline: true,
                                          rows: 3,
                                          defaultValue: `${dept.code}-A`,
                                          placeholder: `${dept.code}-A, ${dept.code}-B, ${dept.code}-C, ${dept.code}-D`,
                                          presets: [
                                            {
                                              label: `${dept.code}-A to D (4)`,
                                              value: `${dept.code}-A, ${dept.code}-B, ${dept.code}-C, ${dept.code}-D`,
                                            },
                                            {
                                              label: `${dept.code}-A to C (3)`,
                                              value: `${dept.code}-A, ${dept.code}-B, ${dept.code}-C`,
                                            },
                                            {
                                              label: `${dept.code}-A to B (2)`,
                                              value: `${dept.code}-A, ${dept.code}-B`,
                                            },
                                          ],
                                          confirmLabel: "Add Section(s)",
                                        });
                                        if (!raw?.trim()) return;
                                        const names = parseMultipleSections(raw);
                                        if (names.length === 0) return;
                                        if (names.length === 1) {
                                          void createNode({
                                            nodeType: "SECTION",
                                            yearId: yr.id,
                                            name: names[0],
                                          });
                                        } else {
                                          void createNode({
                                            nodeType: "SECTIONS",
                                            yearId: yr.id,
                                            names,
                                          });
                                        }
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
                                          !yr.archivedAt,
                                          `${dept.code} · ${yr.label}`
                                        )
                                      }
                                      title={
                                        yr.archivedAt
                                          ? `Restore ${yr.label}`
                                          : `Archive ${yr.label}`
                                      }
                                      className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium transition ${
                                        yr.archivedAt
                                          ? "bg-emerald-500/15 text-emerald-500 hover:bg-emerald-500/25"
                                          : "p-1 hover:bg-slate-200 dark:hover:bg-slate-800"
                                      }`}
                                    >
                                      {yr.archivedAt ? (
                                        <>
                                          <RotateCcw className="h-3 w-3" />
                                          Restore
                                        </>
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
                                      <>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setError(null);
                                            setCopiedNode({
                                              type: "SEMESTER",
                                              id: sem.id,
                                              label: `${dept.code} · ${sem.label}`,
                                              detail: `${sem._count?.subjects ?? 0} subjects`,
                                            });
                                          }}
                                          title="Copy semester subjects"
                                          className={`transition ${
                                            copiedNode?.type === "SEMESTER" &&
                                            copiedNode.id === sem.id
                                              ? "text-accent opacity-100"
                                              : "opacity-70 hover:opacity-100"
                                          }`}
                                        >
                                          <Copy className="h-2.5 w-2.5" />
                                        </button>
                                        {copiedNode?.type === "SEMESTER" &&
                                          copiedNode.id !== sem.id && (
                                            <button
                                              type="button"
                                              disabled={busy}
                                              onClick={() =>
                                                void executePaste({
                                                  sourceType: "SEMESTER",
                                                  sourceId: copiedNode.id,
                                                  targetType: "SEMESTER",
                                                  targetId: sem.id,
                                                })
                                              }
                                              title="Paste subjects from copied semester"
                                              className="inline-flex items-center gap-0.5 rounded bg-accent/20 px-1.5 py-0.5 text-[10px] font-semibold text-accent hover:bg-accent/30 disabled:opacity-60"
                                            >
                                              <ClipboardPaste className="h-2.5 w-2.5" />{" "}
                                              Paste
                                            </button>
                                          )}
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
                                        <button
                                          type="button"
                                          onClick={() =>
                                            void toggleArchive(
                                              "semester",
                                              sem.id,
                                              !sem.archivedAt,
                                              `${dept.code} · ${sem.label}`
                                            )
                                          }
                                          title={
                                            sem.archivedAt
                                              ? `Restore ${sem.label}`
                                              : `Archive ${sem.label}`
                                          }
                                          className="opacity-75 hover:opacity-100"
                                        >
                                          {sem.archivedAt ? (
                                            <RotateCcw className="h-2.5 w-2.5 text-emerald-500" />
                                          ) : (
                                            <Archive className="h-2.5 w-2.5 text-amber-500" />
                                          )}
                                        </button>
                                      </>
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
                                        onClick={() => {
                                          setError(null);
                                          setCopiedNode({
                                            type: "SECTION",
                                            id: sec.id,
                                            label: sec.name,
                                            name: sec.name,
                                            deptCode: dept.code,
                                            detail: `${sec._count.subjects} subjects`,
                                          });
                                        }}
                                        title="Copy section"
                                        className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium transition ${
                                          copiedNode?.type === "SECTION" &&
                                          copiedNode.id === sec.id
                                            ? "border-accent/50 bg-accent/15 text-accent"
                                            : "border-line bg-bg-elev text-ink-muted hover:text-ink"
                                        }`}
                                      >
                                        <Copy className="h-3 w-3" />
                                        {copiedNode?.type === "SECTION" &&
                                        copiedNode.id === sec.id
                                          ? "Copied"
                                          : "Copy"}
                                      </button>
                                    )}
                                    {canManageStructure &&
                                      copiedNode?.type === "SECTION" &&
                                      copiedNode.id !== sec.id && (
                                        <button
                                          type="button"
                                          disabled={busy}
                                          onClick={() =>
                                            void executePaste({
                                              sourceType: "SECTION",
                                              sourceId: copiedNode.id,
                                              targetType: "SECTION",
                                              targetId: sec.id,
                                            })
                                          }
                                          title="Paste subjects from copied section"
                                          className="inline-flex items-center gap-1 rounded border border-accent/40 bg-accent/15 px-1.5 py-0.5 text-[10px] font-semibold text-accent hover:bg-accent/25 disabled:opacity-60"
                                        >
                                          <ClipboardPaste className="h-3 w-3" />{" "}
                                          Paste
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
                                            !sec.archivedAt,
                                            sec.name
                                          )
                                        }
                                        title={
                                          sec.archivedAt
                                            ? `Restore ${sec.name}`
                                            : `Archive ${sec.name}`
                                        }
                                        className={
                                          sec.archivedAt
                                            ? "inline-flex items-center gap-0.5 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-500 hover:bg-emerald-500/25"
                                            : undefined
                                        }
                                      >
                                        {sec.archivedAt ? (
                                          <>
                                            <RotateCcw className="h-3 w-3" />
                                            Restore
                                          </>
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
        {managingDepartment && (
          <DepartmentFacultyModal
            organizationId={organizationId}
            departmentId={managingDepartment.id}
            departmentLabel={managingDepartment.label}
            onClose={() => setManagingDepartment(null)}
            onChanged={() => void refreshTree()}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
