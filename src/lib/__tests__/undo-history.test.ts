import { describe, expect, it } from "vitest";
import {
  collectArchivedStructureNodes,
  isEditableShortcutTarget,
  popUndoEntry,
  pushUndoEntry,
  removeUndoEntry,
  type StructureTreeRegulationInput,
  type UndoEntry,
} from "@/lib/undo-history";

function makeEntry(id: string, label = id): UndoEntry {
  return {
    id,
    label,
    createdAt: 1000,
    undo: async () => undefined,
  };
}

describe("undo-history helpers", () => {
  it("pushes, pops, deduplicates, removes, and caps undo entries in LIFO order", () => {
    let stack: UndoEntry[] = [];
    stack = pushUndoEntry(stack, makeEntry("a"), 3);
    stack = pushUndoEntry(stack, makeEntry("b"), 3);
    stack = pushUndoEntry(stack, makeEntry("c"), 3);
    stack = pushUndoEntry(stack, makeEntry("d"), 3);

    expect(stack.map((e) => e.id)).toEqual(["d", "c", "b"]);

    // Pushing an existing ID moves it to the top instead of duplicating
    stack = pushUndoEntry(stack, makeEntry("b", "b-updated"), 3);
    expect(stack.map((e) => e.id)).toEqual(["b", "d", "c"]);
    expect(stack[0].label).toBe("b-updated");

    const popped = popUndoEntry(stack);
    expect(popped.entry?.id).toBe("b");
    expect(popped.rest.map((e) => e.id)).toEqual(["d", "c"]);

    const removed = removeUndoEntry(popped.rest, "d");
    expect(removed.map((e) => e.id)).toEqual(["c"]);

    const empty = popUndoEntry([]);
    expect(empty.entry).toBeNull();
    expect(empty.rest).toEqual([]);
  });

  it("ignores Ctrl+Z shortcut when focus is inside editable form elements", () => {
    expect(isEditableShortcutTarget({ tagName: "INPUT" } as unknown as EventTarget)).toBe(true);
    expect(isEditableShortcutTarget({ tagName: "textarea" } as unknown as EventTarget)).toBe(true);
    expect(isEditableShortcutTarget({ tagName: "SELECT" } as unknown as EventTarget)).toBe(true);
    expect(
      isEditableShortcutTarget({
        tagName: "DIV",
        isContentEditable: true,
      } as unknown as EventTarget)
    ).toBe(true);

    expect(isEditableShortcutTarget({ tagName: "BUTTON" } as unknown as EventTarget)).toBe(false);
    expect(isEditableShortcutTarget({ tagName: "BODY" } as unknown as EventTarget)).toBe(false);
    expect(isEditableShortcutTarget(null)).toBe(false);
  });

  it("collects archived structure nodes across all 6 hierarchy levels sorted newest first", () => {
    const tree: StructureTreeRegulationInput[] = [
      {
        id: "reg-25",
        name: "R25",
        archivedAt: "2026-12-14T20:07:13.000Z",
        departments: [
          {
            id: "dept-csm",
            code: "CSM",
            name: "CSE (AI & ML)",
            archivedAt: null,
            batches: [
              {
                id: "batch-25",
                name: "2025 to 2029 batch",
                archivedAt: "2026-12-14T19:00:00.000Z",
                years: [
                  {
                    id: "yr-1",
                    yearNumber: 1,
                    label: "1 year",
                    archivedAt: null,
                    semesters: [
                      {
                        id: "sem-2",
                        semesterNumber: 2,
                        label: "Semester 2",
                        archivedAt: "2026-12-14T21:10:00.000Z",
                      },
                    ],
                    sections: [
                      {
                        id: "sec-d",
                        name: "CSM-D",
                        archivedAt: "2026-12-14T20:30:00.000Z",
                      },
                      {
                        id: "sec-a",
                        name: "CSM-A",
                        archivedAt: null,
                      },
                    ],
                  },
                ],
              },
            ],
          },
          {
            id: "dept-ece",
            code: "ECE",
            name: "Electronics",
            archivedAt: "2026-12-13T10:00:00.000Z",
            batches: [],
          },
        ],
      },
    ];

    const archived = collectArchivedStructureNodes(tree);
    expect(archived).toHaveLength(5);
    expect(archived.map((a) => `${a.nodeType}:${a.nodeId}`)).toEqual([
      "semester:sem-2",
      "section:sec-d",
      "regulation:reg-25",
      "batch:batch-25",
      "department:dept-ece",
    ]);
    expect(archived[0]).toMatchObject({
      nodeTypeLabel: "Semester",
      label: "Semester 2",
      parentPath: "R25 → CSM → 2025 to 2029 batch → 1 year",
    });
    expect(archived[2]).toMatchObject({
      nodeTypeLabel: "Regulation",
      label: "R25",
      parentPath: "Organization Root",
    });
  });
});
