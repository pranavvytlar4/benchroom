export interface UndoEntry<TMeta = unknown> {
  id: string;
  label: string;
  undoLabel?: string;
  createdAt: number;
  meta?: TMeta;
  undo: () => Promise<void>;
}

export type StructureNodeTypeSlug =
  | "regulation"
  | "department"
  | "batch"
  | "year"
  | "semester"
  | "section";

export interface ArchivedStructureNodeItem {
  nodeType: StructureNodeTypeSlug;
  nodeTypeLabel: string;
  nodeId: string;
  label: string;
  parentPath: string;
  archivedAt: string;
}

export interface StructureTreeRegulationInput {
  id: string;
  name: string;
  archivedAt: string | null;
  departments: Array<{
    id: string;
    name: string;
    code: string;
    archivedAt: string | null;
    batches: Array<{
      id: string;
      name: string;
      archivedAt: string | null;
      years: Array<{
        id: string;
        yearNumber: number;
        label: string;
        archivedAt: string | null;
        semesters: Array<{
          id: string;
          semesterNumber: number;
          label: string;
          archivedAt: string | null;
        }>;
        sections: Array<{
          id: string;
          name: string;
          archivedAt: string | null;
        }>;
      }>;
    }>;
  }>;
}

export const DEFAULT_MAX_UNDO_HISTORY = 25;

export function pushUndoEntry<T>(
  stack: ReadonlyArray<UndoEntry<T>>,
  entry: UndoEntry<T>,
  maxSize = DEFAULT_MAX_UNDO_HISTORY
): UndoEntry<T>[] {
  const withoutSameId = stack.filter((item) => item.id !== entry.id);
  return [entry, ...withoutSameId].slice(0, Math.max(1, maxSize));
}

export function popUndoEntry<T>(stack: ReadonlyArray<UndoEntry<T>>): {
  entry: UndoEntry<T> | null;
  rest: UndoEntry<T>[];
} {
  if (stack.length === 0) {
    return { entry: null, rest: [] };
  }
  return {
    entry: stack[0],
    rest: stack.slice(1),
  };
}

export function removeUndoEntry<T>(
  stack: ReadonlyArray<UndoEntry<T>>,
  entryId: string
): UndoEntry<T>[] {
  return stack.filter((item) => item.id !== entryId);
}

export function isEditableShortcutTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== "object") return false;
  const el = target as {
    tagName?: unknown;
    isContentEditable?: unknown;
  };
  if (el.isContentEditable === true) return true;
  if (typeof el.tagName === "string") {
    const tag = el.tagName.toUpperCase();
    return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
  }
  return false;
}

export function collectArchivedStructureNodes(
  regulations: ReadonlyArray<StructureTreeRegulationInput>
): ArchivedStructureNodeItem[] {
  const archived: ArchivedStructureNodeItem[] = [];

  for (const reg of regulations) {
    if (reg.archivedAt) {
      archived.push({
        nodeType: "regulation",
        nodeTypeLabel: "Regulation",
        nodeId: reg.id,
        label: reg.name,
        parentPath: "Organization Root",
        archivedAt: reg.archivedAt,
      });
    }

    for (const dept of reg.departments) {
      if (dept.archivedAt) {
        archived.push({
          nodeType: "department",
          nodeTypeLabel: "Department",
          nodeId: dept.id,
          label: `${dept.code} — ${dept.name}`,
          parentPath: reg.name,
          archivedAt: dept.archivedAt,
        });
      }

      for (const batch of dept.batches) {
        if (batch.archivedAt) {
          archived.push({
            nodeType: "batch",
            nodeTypeLabel: "Batch",
            nodeId: batch.id,
            label: batch.name,
            parentPath: `${reg.name} → ${dept.code}`,
            archivedAt: batch.archivedAt,
          });
        }

        for (const yr of batch.years) {
          if (yr.archivedAt) {
            archived.push({
              nodeType: "year",
              nodeTypeLabel: "Year",
              nodeId: yr.id,
              label: yr.label,
              parentPath: `${reg.name} → ${dept.code} → ${batch.name}`,
              archivedAt: yr.archivedAt,
            });
          }

          for (const sem of yr.semesters ?? []) {
            if (sem.archivedAt) {
              archived.push({
                nodeType: "semester",
                nodeTypeLabel: "Semester",
                nodeId: sem.id,
                label: sem.label,
                parentPath: `${reg.name} → ${dept.code} → ${batch.name} → ${yr.label}`,
                archivedAt: sem.archivedAt,
              });
            }
          }

          for (const sec of yr.sections) {
            if (sec.archivedAt) {
              archived.push({
                nodeType: "section",
                nodeTypeLabel: "Section",
                nodeId: sec.id,
                label: sec.name,
                parentPath: `${reg.name} → ${dept.code} → ${batch.name} → ${yr.label}`,
                archivedAt: sec.archivedAt,
              });
            }
          }
        }
      }
    }
  }

  return archived.sort(
    (a, b) => Date.parse(b.archivedAt) - Date.parse(a.archivedAt)
  );
}
