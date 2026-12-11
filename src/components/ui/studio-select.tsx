"use client";

import {
  Children,
  Fragment,
  isValidElement,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactElement,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";

export interface StudioSelectOption {
  value: string;
  label: string;
  disabled?: boolean;
  group?: string;
}

interface StudioSelectProps {
  id?: string;
  name?: string;
  value?: string;
  defaultValue?: string;
  required?: boolean;
  disabled?: boolean;
  className?: string;
  "aria-label"?: string;
  children?: ReactNode;
  onChange?: (e: { target: { value: string } }) => void;
}

interface MenuPosition {
  top: number;
  left: number;
  width: number;
  openUpward: boolean;
}

function flattenText(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === "boolean") {
    return "";
  }
  if (typeof node === "string" || typeof node === "number") {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map(flattenText).join("");
  }
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return flattenText(node.props.children);
  }
  return "";
}

function extractOptions(
  children: ReactNode,
  groupLabel?: string
): StudioSelectOption[] {
  const result: StudioSelectOption[] = [];

  Children.forEach(children, (child) => {
    if (!isValidElement(child)) return;

    if (child.type === Fragment) {
      const frag = child as ReactElement<{ children?: ReactNode }>;
      result.push(...extractOptions(frag.props.children, groupLabel));
      return;
    }

    if (child.type === "optgroup") {
      const grp = child as ReactElement<{
        label?: string;
        children?: ReactNode;
      }>;
      result.push(...extractOptions(grp.props.children, grp.props.label));
      return;
    }

    if (child.type === "option") {
      const opt = child as ReactElement<{
        value?: string | number;
        disabled?: boolean;
        children?: ReactNode;
      }>;
      const label = flattenText(opt.props.children).trim();
      const rawValue =
        opt.props.value !== undefined ? String(opt.props.value) : label;
      result.push({
        value: rawValue,
        label: label || rawValue,
        disabled: Boolean(opt.props.disabled),
        group: groupLabel,
      });
    }
  });

  return result;
}

function subscribeEmpty() {
  return () => {};
}

export function StudioSelect({
  id,
  name,
  value,
  defaultValue,
  required,
  disabled = false,
  className = "",
  "aria-label": ariaLabel,
  children,
  onChange,
}: StudioSelectProps) {
  const isClient = useSyncExternalStore(
    subscribeEmpty,
    () => true,
    () => false
  );
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const [open, setOpen] = useState(false);
  const [internalValue, setInternalValue] = useState(defaultValue ?? "");
  const [highlightedIdx, setHighlightedIdx] = useState(0);
  const [pos, setPos] = useState<MenuPosition>({
    top: 0,
    left: 0,
    width: 220,
    openUpward: false,
  });

  const options = useMemo(() => extractOptions(children), [children]);
  const isControlled = value !== undefined;
  const activeValue = isControlled ? value : internalValue;

  const selectedOption = useMemo(
    () =>
      options.find((opt) => opt.value === activeValue) ??
      (activeValue === ""
        ? options.find((opt) => opt.value === "")
        : undefined) ??
      options[0],
    [options, activeValue]
  );

  const computePosition = useCallback((): MenuPosition | null => {
    const el = triggerRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    const estimatedHeight = Math.min(options.length * 38 + 16, 260);
    const openUpward = spaceBelow < estimatedHeight && spaceAbove > spaceBelow;
    const width = Math.max(rect.width, 190);
    const left = Math.min(
      Math.max(8, rect.left),
      Math.max(8, window.innerWidth - width - 8)
    );
    return {
      top: openUpward ? rect.top - 6 : rect.bottom + 6,
      left,
      width,
      openUpward,
    };
  }, [options.length]);

  const openMenu = useCallback(() => {
    if (disabled || options.length === 0) return;
    const nextPos = computePosition();
    if (nextPos) setPos(nextPos);
    const selectedIdx = options.findIndex((o) => o.value === activeValue);
    setHighlightedIdx(selectedIdx >= 0 ? selectedIdx : 0);
    setOpen(true);
  }, [disabled, options, computePosition, activeValue]);

  const selectOption = useCallback(
    (opt: StudioSelectOption) => {
      if (opt.disabled) return;
      if (!isControlled) {
        setInternalValue(opt.value);
      }
      onChange?.({ target: { value: opt.value } });
      setOpen(false);
      triggerRef.current?.focus();
    },
    [isControlled, onChange]
  );

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(e: PointerEvent) {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setHighlightedIdx((idx) => (idx + 1) % Math.max(options.length, 1));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setHighlightedIdx(
          (idx) =>
            (idx - 1 + Math.max(options.length, 1)) %
            Math.max(options.length, 1)
        );
      } else if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        const opt = options[highlightedIdx];
        if (opt) selectOption(opt);
      }
    }

    function handleReposition(e: Event) {
      if (e.type === "scroll" && menuRef.current?.contains(e.target as Node)) {
        return;
      }
      const nextPos = computePosition();
      if (nextPos) setPos(nextPos);
    }

    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", handleReposition);
    window.addEventListener("scroll", handleReposition, true);
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", handleReposition);
      window.removeEventListener("scroll", handleReposition, true);
    };
  }, [open, highlightedIdx, options, computePosition, selectOption]);

  const tokens = className.split(/\s+/).filter(Boolean);
  const isSmall = tokens.includes("text-xs");
  const isFullWidth = tokens.includes("w-full");
  const wrapperSpacing = tokens
    .filter((t) =>
      /^(mt-|mb-|ml-|mr-|my-|mx-|w-full|flex-1|min-w-|max-w-|sm:col-span-|col-span-)/.test(
        t
      )
    )
    .join(" ");
  const extraTriggerClasses = tokens
    .filter((t) => /^(font-mono|font-semibold|uppercase)/.test(t))
    .join(" ");

  return (
    <div
      className={`relative ${isFullWidth ? "w-full" : "inline-block"} ${wrapperSpacing}`}
    >
      {required && (
        <select
          tabIndex={-1}
          aria-hidden="true"
          required
          value={activeValue}
          onChange={() => {}}
          className="pointer-events-none absolute bottom-0 left-3 h-px w-px opacity-0"
        >
          <option value="" />
          {options.map((opt) => (
            <option key={`native-${opt.value}`} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      )}
      {name && <input type="hidden" name={name} value={activeValue} />}

      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => (open ? setOpen(false) : openMenu())}
        onKeyDown={(e) => {
          if (
            !open &&
            (e.key === "ArrowDown" ||
              e.key === "ArrowUp" ||
              e.key === "Enter" ||
              e.key === " ")
          ) {
            e.preventDefault();
            openMenu();
          }
        }}
        className={`flex items-center justify-between gap-2 rounded-xl border bg-bg-subtle/90 text-left text-ink transition hover:border-line-strong focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/25 disabled:cursor-not-allowed disabled:opacity-55 ${
          isSmall
            ? "min-h-[34px] px-2.5 py-1.5 text-xs"
            : "min-h-[40px] px-3 py-2 text-sm"
        } ${
          open ? "border-accent ring-2 ring-accent/20" : "border-line"
        } ${isFullWidth ? "w-full" : "w-auto min-w-[140px]"} ${extraTriggerClasses}`}
      >
        <span className="truncate font-medium">
          {selectedOption?.label || "Select..."}
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-ink-muted transition-transform duration-200 ${
            open ? "rotate-180 text-accent" : ""
          }`}
        />
      </button>

      {isClient &&
        createPortal(
          <AnimatePresence>
            {open && (
              <motion.div
                ref={menuRef}
                role="listbox"
                aria-label={ariaLabel || "Options"}
                initial={{
                  opacity: 0,
                  scale: 0.97,
                  y: pos.openUpward ? 6 : -6,
                }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{
                  opacity: 0,
                  scale: 0.97,
                  y: pos.openUpward ? 4 : -4,
                }}
                transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
                style={{
                  position: "fixed",
                  top: pos.top,
                  left: pos.left,
                  width: pos.width,
                  transform: pos.openUpward ? "translateY(-100%)" : undefined,
                  zIndex: 9999,
                }}
                className="max-h-64 overflow-y-auto rounded-2xl border border-line-strong bg-bg-elev p-1.5 text-ink shadow-[0_22px_50px_-12px_rgba(0,0,0,0.72)]"
              >
                {options.map((opt, idx) => {
                  const selected = opt.value === activeValue;
                  const active = idx === highlightedIdx;
                  const prevGroup = idx > 0 ? options[idx - 1].group : undefined;
                  const showGroup = opt.group && opt.group !== prevGroup;

                  return (
                    <Fragment key={`${opt.value}-${idx}`}>
                      {showGroup && (
                        <div className="px-2.5 pb-1 pt-2 font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                          {opt.group}
                        </div>
                      )}
                      <button
                        type="button"
                        role="option"
                        aria-selected={selected}
                        disabled={opt.disabled}
                        onMouseEnter={() => setHighlightedIdx(idx)}
                        onClick={() => selectOption(opt)}
                        className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left transition ${
                          isSmall ? "text-xs" : "text-sm"
                        } ${
                          selected
                            ? "bg-accent/18 font-semibold text-ink"
                            : active
                              ? "bg-bg-subtle text-ink"
                              : "text-ink-muted hover:bg-bg-subtle/80 hover:text-ink"
                        } disabled:cursor-not-allowed disabled:opacity-40`}
                      >
                        <span className="truncate">{opt.label}</span>
                        {selected && (
                          <Check className="h-3.5 w-3.5 shrink-0 text-accent" />
                        )}
                      </button>
                    </Fragment>
                  );
                })}
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </div>
  );
}
