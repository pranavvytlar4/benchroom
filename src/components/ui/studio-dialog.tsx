"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { AlertTriangle, Info, Pencil, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";

export interface DialogPresetOption {
  label: string;
  value: string;
}

export interface PromptFieldConfig {
  name: string;
  label: string;
  defaultValue?: string;
  placeholder?: string;
  type?: "text" | "number";
  min?: number;
  max?: number;
  required?: boolean;
  uppercase?: boolean;
  multiline?: boolean;
  rows?: number;
}

export interface PromptOptions {
  title: string;
  description?: string;
  label?: string;
  defaultValue?: string;
  placeholder?: string;
  inputType?: "text" | "number";
  min?: number;
  max?: number;
  required?: boolean;
  confirmLabel?: string;
  multiline?: boolean;
  rows?: number;
  presets?: DialogPresetOption[];
}

export interface MultiPromptOptions {
  title: string;
  description?: string;
  confirmLabel?: string;
  fields: PromptFieldConfig[];
}

export interface ConfirmOptions {
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

export interface AlertOptions {
  title: string;
  description?: string;
  confirmLabel?: string;
}

type ActiveDialogState =
  | {
      kind: "confirm";
      options: ConfirmOptions;
      resolve: (val: boolean) => void;
    }
  | {
      kind: "prompt";
      options: PromptOptions;
      values: { value: string };
      resolve: (val: string | null) => void;
    }
  | {
      kind: "formPrompt";
      options: MultiPromptOptions;
      values: Record<string, string>;
      resolve: (val: Record<string, string> | null) => void;
    }
  | {
      kind: "alert";
      options: AlertOptions;
      resolve: () => void;
    };

interface StudioDialogApi {
  confirm: (opts: string | ConfirmOptions) => Promise<boolean>;
  prompt: (opts: PromptOptions) => Promise<string | null>;
  formPrompt: (opts: MultiPromptOptions) => Promise<Record<string, string> | null>;
  alert: (opts: string | AlertOptions) => Promise<void>;
}

const StudioDialogContext = createContext<StudioDialogApi | null>(null);

export function useStudioDialog(): StudioDialogApi {
  const ctx = useContext(StudioDialogContext);
  if (!ctx) {
    throw new Error("useStudioDialog must be used within StudioDialogProvider");
  }
  return ctx;
}

export function StudioDialogProvider({ children }: { children: ReactNode }) {
  const [active, setActive] = useState<ActiveDialogState | null>(null);

  const confirm = useCallback((opts: string | ConfirmOptions) => {
    const normalized: ConfirmOptions =
      typeof opts === "string" ? { title: opts } : opts;
    return new Promise<boolean>((resolve) => {
      setActive({ kind: "confirm", options: normalized, resolve });
    });
  }, []);

  const prompt = useCallback((opts: PromptOptions) => {
    return new Promise<string | null>((resolve) => {
      setActive({
        kind: "prompt",
        options: opts,
        values: { value: opts.defaultValue ?? "" },
        resolve,
      });
    });
  }, []);

  const formPrompt = useCallback((opts: MultiPromptOptions) => {
    const initial: Record<string, string> = {};
    for (const f of opts.fields) {
      initial[f.name] = f.defaultValue ?? "";
    }
    return new Promise<Record<string, string> | null>((resolve) => {
      setActive({
        kind: "formPrompt",
        options: opts,
        values: initial,
        resolve,
      });
    });
  }, []);

  const alert = useCallback((opts: string | AlertOptions) => {
    const normalized: AlertOptions =
      typeof opts === "string" ? { title: opts } : opts;
    return new Promise<void>((resolve) => {
      setActive({ kind: "alert", options: normalized, resolve });
    });
  }, []);

  const closeCancel = useCallback(() => {
    setActive((curr) => {
      if (!curr) return null;
      if (curr.kind === "confirm") curr.resolve(false);
      else if (curr.kind === "prompt") curr.resolve(null);
      else if (curr.kind === "formPrompt") curr.resolve(null);
      else curr.resolve();
      return null;
    });
  }, []);

  useEffect(() => {
    if (!active) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        closeCancel();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [active, closeCancel]);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!active) return;

    if (active.kind === "confirm") {
      active.resolve(true);
    } else if (active.kind === "prompt") {
      active.resolve(active.values.value);
    } else if (active.kind === "formPrompt") {
      active.resolve(active.values);
    } else {
      active.resolve();
    }
    setActive(null);
  }

  return (
    <StudioDialogContext.Provider value={{ confirm, prompt, formPrompt, alert }}>
      {children}

      <AnimatePresence>
        {active && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={closeCancel}
            className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/70 px-4 backdrop-blur-sm"
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label={active.options.title}
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 6 }}
              transition={{ type: "spring", stiffness: 380, damping: 28 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-2xl border border-line-strong bg-bg-elev p-6 text-ink shadow-[0_24px_70px_-14px_rgba(0,0,0,0.8)]"
            >
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${
                        active.kind === "confirm" && active.options.danger
                          ? "border-rose-500/30 bg-rose-500/15 text-rose-400"
                          : active.kind === "alert"
                            ? "border-cyan-500/30 bg-cyan-500/15 text-cyan-400"
                            : "border-accent/30 bg-accent/15 text-accent"
                      }`}
                    >
                      {active.kind === "confirm" && active.options.danger ? (
                        <AlertTriangle className="h-4 w-4" />
                      ) : active.kind === "alert" ? (
                        <Info className="h-4 w-4" />
                      ) : (
                        <Pencil className="h-4 w-4" />
                      )}
                    </span>
                    <div>
                      <h2 className="text-base font-semibold tracking-tight text-ink">
                        {active.options.title}
                      </h2>
                      {active.options.description && (
                        <p className="mt-0.5 text-xs text-ink-muted">
                          {active.options.description}
                        </p>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={closeCancel}
                    aria-label="Close dialog"
                    className="rounded-lg p-1.5 text-ink-muted transition hover:bg-bg-subtle hover:text-ink"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {active.kind === "prompt" && (
                  <div className="space-y-2.5">
                    {active.options.label && (
                      <label className="block text-xs font-medium text-ink-muted">
                        {active.options.label}
                      </label>
                    )}
                    {active.options.presets &&
                      active.options.presets.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {active.options.presets.map((preset) => (
                            <button
                              key={preset.label}
                              type="button"
                              onClick={() =>
                                setActive({
                                  ...active,
                                  values: { value: preset.value },
                                })
                              }
                              className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                                active.values.value === preset.value
                                  ? "border-accent/50 bg-accent/15 text-accent"
                                  : "border-line bg-bg-subtle text-ink-muted hover:border-line-strong hover:text-ink"
                              }`}
                            >
                              {preset.label}
                            </button>
                          ))}
                        </div>
                      )}
                    {active.options.multiline ? (
                      <textarea
                        autoFocus
                        rows={active.options.rows ?? 4}
                        required={active.options.required !== false}
                        value={active.values.value}
                        placeholder={active.options.placeholder}
                        onChange={(e) =>
                          setActive({
                            ...active,
                            values: { value: e.target.value },
                          })
                        }
                        className="w-full rounded-xl border border-line bg-bg-subtle px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
                      />
                    ) : (
                      <input
                        autoFocus
                        type={active.options.inputType ?? "text"}
                        min={active.options.min}
                        max={active.options.max}
                        required={active.options.required !== false}
                        value={active.values.value}
                        placeholder={active.options.placeholder}
                        onChange={(e) =>
                          setActive({
                            ...active,
                            values: { value: e.target.value },
                          })
                        }
                        className="w-full rounded-xl border border-line bg-bg-subtle px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
                      />
                    )}
                  </div>
                )}

                {active.kind === "formPrompt" && (
                  <div className="space-y-3">
                    {active.options.fields.map((field, idx) => (
                      <div key={field.name}>
                        <label className="mb-1 block text-xs font-medium text-ink-muted">
                          {field.label}
                        </label>
                        {field.multiline ? (
                          <textarea
                            autoFocus={idx === 0}
                            rows={field.rows ?? 3}
                            required={field.required !== false}
                            value={active.values[field.name] ?? ""}
                            placeholder={field.placeholder}
                            onChange={(e) => {
                              const nextVal = field.uppercase
                                ? e.target.value.toUpperCase()
                                : e.target.value;
                              setActive({
                                ...active,
                                values: {
                                  ...active.values,
                                  [field.name]: nextVal,
                                },
                              });
                            }}
                            className={`w-full rounded-xl border border-line bg-bg-subtle px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none ${
                              field.uppercase ? "uppercase" : ""
                            }`}
                          />
                        ) : (
                          <input
                            autoFocus={idx === 0}
                            type={field.type ?? "text"}
                            min={field.min}
                            max={field.max}
                            required={field.required !== false}
                            value={active.values[field.name] ?? ""}
                            placeholder={field.placeholder}
                            onChange={(e) => {
                              const nextVal = field.uppercase
                                ? e.target.value.toUpperCase()
                                : e.target.value;
                              setActive({
                                ...active,
                                values: {
                                  ...active.values,
                                  [field.name]: nextVal,
                                },
                              });
                            }}
                            className={`w-full rounded-xl border border-line bg-bg-subtle px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none ${
                              field.uppercase ? "uppercase" : ""
                            }`}
                          />
                        )}
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-2">
                  {active.kind !== "alert" && (
                    <button
                      type="button"
                      onClick={closeCancel}
                      className="min-h-[38px] rounded-xl border border-line bg-bg-subtle/70 px-4 py-2 text-xs font-semibold text-ink-muted transition hover:border-line-strong hover:text-ink"
                    >
                      {active.kind === "confirm" && active.options.cancelLabel
                        ? active.options.cancelLabel
                        : "Cancel"}
                    </button>
                  )}
                  <button
                    autoFocus={active.kind === "confirm" || active.kind === "alert"}
                    type="submit"
                    className={`min-h-[38px] rounded-xl px-5 py-2 text-xs font-semibold transition hover:brightness-110 ${
                      active.kind === "confirm" && active.options.danger
                        ? "bg-rose-600 text-white shadow-[0_8px_20px_-6px_rgba(225,29,72,0.5)]"
                        : "bg-accent text-accent-ink shadow-[0_8px_20px_-6px_var(--glow)]"
                    }`}
                  >
                    {active.options.confirmLabel ||
                      (active.kind === "confirm"
                        ? "Confirm"
                        : active.kind === "alert"
                          ? "OK"
                          : "Save")}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </StudioDialogContext.Provider>
  );
}
