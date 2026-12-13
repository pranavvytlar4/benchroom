"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Bell,
  BookMarked,
  CalendarDays,
  CalendarRange,
  CheckCircle2,
  CornerDownLeft,
  FolderGit2,
  FolderOpen,
  Layers,
  LayoutDashboard,
  Presentation,
  Search,
  Settings,
  Shield,
  SlidersHorizontal,
  Users,
  X,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { playUiTick } from "@/lib/ui-sound";

export interface CommandEntry {
  href: string;
  label: string;
  group: "Workspace" | "Management";
  keywords: string;
  iconName:
    | "dashboard"
    | "structure"
    | "subjects"
    | "content"
    | "ppt"
    | "schedules"
    | "calendar"
    | "projects"
    | "notifications"
    | "members"
    | "roles"
    | "setup"
    | "audit"
    | "profile";
}

function renderEntryIcon(name: CommandEntry["iconName"]) {
  const cls = "h-4 w-4 shrink-0";
  switch (name) {
    case "dashboard":
      return <LayoutDashboard className={cls} />;
    case "structure":
      return <Layers className={cls} />;
    case "subjects":
      return <BookMarked className={cls} />;
    case "content":
      return <FolderOpen className={cls} />;
    case "ppt":
      return <Presentation className={cls} />;
    case "schedules":
      return <CalendarRange className={cls} />;
    case "calendar":
      return <CalendarDays className={cls} />;
    case "projects":
      return <FolderGit2 className={cls} />;
    case "notifications":
      return <Bell className={cls} />;
    case "members":
      return <Users className={cls} />;
    case "roles":
      return <Shield className={cls} />;
    case "setup":
      return <SlidersHorizontal className={cls} />;
    case "audit":
      return <CheckCircle2 className={cls} />;
    case "profile":
      return <Settings className={cls} />;
  }
}

export function CommandPalette({ entries }: { entries: CommandEntry[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.keywords.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q)
    );
  }, [entries, query]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((prev) => {
          const next = !prev;
          if (next) {
            setQuery("");
            setActiveIdx(0);
            playUiTick("select");
          }
          return next;
        });
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  function navigateTo(href: string) {
    playUiTick("tap");
    setOpen(false);
    setQuery("");
    router.push(href);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          playUiTick("select");
          setQuery("");
          setActiveIdx(0);
          setOpen(true);
        }}
        className="group flex min-h-[38px] w-full items-center justify-between gap-3 rounded-xl border border-line bg-bg-subtle/75 px-3 py-1.5 text-left text-xs text-ink-muted transition hover:border-line-strong hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <span className="flex items-center gap-2 truncate">
          <Search className="h-3.5 w-3.5 shrink-0 text-ink-muted transition group-hover:text-accent" />
          <span className="truncate">Quick jump...</span>
        </span>
        <kbd className="hidden rounded-md border border-line bg-bg-elev px-1.5 py-0.5 font-mono text-[10px] text-ink-muted sm:inline-block">
          Ctrl K
        </kbd>
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 z-50 flex items-start justify-center bg-black/65 px-4 pt-[14vh] backdrop-blur-sm"
            onClick={() => setOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: -8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: -6 }}
              transition={{ type: "spring", stiffness: 380, damping: 28 }}
              role="dialog"
              aria-modal="true"
              aria-label="Workspace Command Palette"
              className="w-full max-w-lg overflow-hidden rounded-2xl border border-line-strong bg-bg-elev shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center gap-2.5 border-b border-line px-4 py-3">
                <Search className="h-4 w-4 shrink-0 text-accent" />
                <input
                  ref={inputRef}
                  autoFocus
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setActiveIdx(0);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      e.preventDefault();
                      setOpen(false);
                    } else if (e.key === "ArrowDown") {
                      e.preventDefault();
                      setActiveIdx((i) =>
                        filtered.length ? (i + 1) % filtered.length : 0
                      );
                    } else if (e.key === "ArrowUp") {
                      e.preventDefault();
                      setActiveIdx((i) =>
                        filtered.length
                          ? (i - 1 + filtered.length) % filtered.length
                          : 0
                      );
                    } else if (e.key === "Enter" && filtered[activeIdx]) {
                      e.preventDefault();
                      navigateTo(filtered[activeIdx].href);
                    }
                  }}
                  placeholder="Jump to notes, subjects, calendar, members..."
                  className="w-full bg-transparent text-sm text-ink placeholder:text-ink-muted focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close command palette"
                  className="rounded-lg p-1 text-ink-muted hover:bg-bg-subtle hover:text-ink"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="max-h-72 overflow-y-auto p-2">
                {filtered.length === 0 ? (
                  <p className="px-4 py-8 text-center text-xs text-ink-muted">
                    No matching workspace routes.
                  </p>
                ) : (
                  <div className="space-y-1">
                    {filtered.map((item, idx) => {
                      const active = idx === activeIdx;
                      return (
                        <button
                          key={item.href}
                          type="button"
                          onMouseEnter={() => setActiveIdx(idx)}
                          onClick={() => navigateTo(item.href)}
                          className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-sm transition ${
                            active
                              ? "bg-accent/15 text-ink"
                              : "text-ink-muted hover:bg-bg-subtle hover:text-ink"
                          }`}
                        >
                          <span className="flex items-center gap-2.5">
                            <span className={active ? "text-accent" : ""}>
                              {renderEntryIcon(item.iconName)}
                            </span>
                            <span className="font-medium">{item.label}</span>
                          </span>
                          <span className="flex items-center gap-2 text-[11px] text-ink-muted">
                            <span>{item.group}</span>
                            {active && <CornerDownLeft className="h-3.5 w-3.5 text-accent" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between border-t border-line bg-bg-subtle/50 px-4 py-2 font-mono text-[10px] text-ink-muted">
                <span>Arrows to navigate · Enter to open</span>
                <span>ESC to close</span>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
