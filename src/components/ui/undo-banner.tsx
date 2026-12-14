"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Undo2, X } from "lucide-react";
import {
  isEditableShortcutTarget,
  pushUndoEntry,
  removeUndoEntry,
  type UndoEntry,
} from "@/lib/undo-history";

export function useUndoStack(options?: {
  enableShortcut?: boolean;
  onError?: (message: string) => void;
}) {
  const enableShortcut = options?.enableShortcut ?? true;
  const onError = options?.onError;

  const [stack, setStack] = useState<UndoEntry[]>([]);
  const [undoing, setUndoing] = useState(false);
  const [dismissedId, setDismissedId] = useState<string | null>(null);

  const pushUndo = useCallback(
    (input: Omit<UndoEntry, "id" | "createdAt"> & { id?: string }) => {
      const entry: UndoEntry = {
        id:
          input.id ??
          `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        createdAt: Date.now(),
        label: input.label,
        undoLabel: input.undoLabel,
        meta: input.meta,
        undo: input.undo,
      };
      setDismissedId(null);
      setStack((prev) => pushUndoEntry(prev, entry));
      return entry.id;
    },
    []
  );

  const triggerUndo = useCallback(
    async (entryId?: string) => {
      if (undoing) return;
      const target = entryId
        ? stack.find((item) => item.id === entryId)
        : stack[0];
      if (!target) return;

      setUndoing(true);
      try {
        await target.undo();
        setStack((prev) => removeUndoEntry(prev, target.id));
        setDismissedId(null);
      } catch (err) {
        onError?.(
          err instanceof Error ? err.message : "Unable to undo this action."
        );
      } finally {
        setUndoing(false);
      }
    },
    [stack, undoing, onError]
  );

  const dismissBanner = useCallback(() => {
    if (stack[0]) {
      setDismissedId(stack[0].id);
    }
  }, [stack]);

  const clearUndo = useCallback(() => {
    setStack([]);
    setDismissedId(null);
  }, []);

  const latestEntry = stack[0] ?? null;
  const bannerEntry =
    latestEntry && latestEntry.id !== dismissedId ? latestEntry : null;

  useEffect(() => {
    if (!enableShortcut || !latestEntry) return;
    function onKeyDown(e: KeyboardEvent) {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return;
      if (e.key.toLowerCase() !== "z") return;
      if (isEditableShortcutTarget(e.target)) return;
      e.preventDefault();
      void triggerUndo(latestEntry.id);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enableShortcut, latestEntry, triggerUndo]);

  return {
    stack,
    latestEntry,
    bannerEntry,
    undoCount: stack.length,
    undoing,
    pushUndo,
    triggerUndo,
    dismissBanner,
    clearUndo,
  };
}

interface UndoBannerProps {
  label: string;
  undoLabel?: string;
  remainingCount?: number;
  busy?: boolean;
  onUndo: () => void;
  onDismiss?: () => void;
  shortcutHint?: string;
}

export function UndoBanner({
  label,
  undoLabel = "Undo",
  remainingCount = 0,
  busy = false,
  onUndo,
  onDismiss,
  shortcutHint = "Ctrl+Z",
}: UndoBannerProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-2.5 text-xs text-ink shadow-sm"
    >
      <div className="flex flex-wrap items-center gap-2">
        <Undo2 className="h-3.5 w-3.5 shrink-0 text-amber-400" />
        <span className="font-medium text-ink">{label}</span>
        {shortcutHint && (
          <span className="hidden rounded border border-line bg-bg-subtle px-1.5 py-0.5 font-mono text-[10px] text-ink-muted sm:inline">
            {shortcutHint}
          </span>
        )}
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={onUndo}
          className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1 text-xs font-semibold text-slate-950 transition hover:bg-amber-400 disabled:opacity-60"
        >
          {busy ? (
            <Loader2 className="h-3 w-3 animate-spin" />
          ) : (
            <Undo2 className="h-3 w-3" />
          )}
          {undoLabel}
          {remainingCount > 1 ? ` (${remainingCount})` : ""}
        </button>
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss undo bar"
            className="rounded p-1 text-ink-muted transition hover:bg-bg-subtle hover:text-ink"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}
