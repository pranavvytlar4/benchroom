"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  BookMarked,
  CalendarDays,
  CheckCircle2,
  FileText,
  FolderGit2,
  GraduationCap,
  Layers,
  Presentation,
  Sparkles,
} from "lucide-react";
import { SpotlightCard } from "@/components/ui/spotlight-card";

type SceneKey = "subjects" | "ppt" | "schedules" | "projects";

interface PreviewScene {
  key: SceneKey;
  label: string;
  badge: string;
  title: string;
  subtitle: string;
  metricLabel: string;
  metricValue: string;
  progressPercent: number;
  icon: typeof BookMarked;
  accentTone: string;
  rows: Array<{
    title: string;
    meta: string;
    tag: string;
  }>;
}

const PREVIEW_SCENES: PreviewScene[] = [
  {
    key: "subjects",
    label: "Subjects",
    badge: "R25 → CSD → 2nd Year",
    title: "Structured Courses & Faculty",
    subtitle: "Organize regulations, departments, batches, and section faculty in one view.",
    metricLabel: "Assigned Faculty",
    metricValue: "100%",
    progressPercent: 92,
    icon: BookMarked,
    accentTone: "text-indigo-400 bg-indigo-500/15 border-indigo-500/30",
    rows: [
      {
        title: "CS301 · Data Structures & Algorithms",
        meta: "Sem 3 · Section CSD-A · Dr. Ananya",
        tag: "14 Notes",
      },
      {
        title: "CS302 · Database Management Systems",
        meta: "Sem 3 · Section CSD-B · Prof. Kiran",
        tag: "9 PPTs",
      },
      {
        title: "CS303 · Operating Systems",
        meta: "Sem 3 · Section CSE-A · HOD Verified",
        tag: "Syllabus",
      },
    ],
  },
  {
    key: "ppt",
    label: "PPT",
    badge: "Section CSD-A · Live Roster",
    title: "Slide Submissions & Review",
    subtitle: "Track every student submission by roll number, preview slides, and report issues.",
    metricLabel: "Submitted",
    metricValue: "56 / 60",
    progressPercent: 93,
    icon: Presentation,
    accentTone: "text-emerald-400 bg-emerald-500/15 border-emerald-500/30",
    rows: [
      {
        title: "257R1A6701 · Neural Graph Retrieval.pptx",
        meta: "Submitted Dec 14 · 3.8 MB · Approved",
        tag: "Reviewed",
      },
      {
        title: "257R1A6712 · Distributed Cache Architecture.pdf",
        meta: "Submitted Dec 14 · 2.4 MB · Version 2",
        tag: "Ready",
      },
      {
        title: "Submission Checklist Export (.CSV)",
        meta: "Roll-wise submitted vs pending roster",
        tag: "Download",
      },
    ],
  },
  {
    key: "schedules",
    label: "Schedule",
    badge: "Department & Section Timetables",
    title: "Class & Exam Schedule Docs",
    subtitle: "Publish class timetables, mid-sem dates, and downloadable PDF calendars.",
    metricLabel: "Calendar Sync",
    metricValue: "Active",
    progressPercent: 86,
    icon: CalendarDays,
    accentTone: "text-cyan-400 bg-cyan-500/15 border-cyan-500/30",
    rows: [
      {
        title: "Mid-Sem Examination Timetable (R25)",
        meta: "PDF Attached · Updated Dec 14",
        tag: "Exam",
      },
      {
        title: "Monday 09:30 AM · DBMS Lab (Room B-204)",
        meta: "CSD-A · ICS Calendar Export Enabled",
        tag: "Class",
      },
      {
        title: "Project Review Panel Schedule",
        meta: "Department Coordinators · Batch 2025–2029",
        tag: "Review",
      },
    ],
  },
  {
    key: "projects",
    label: "Projects",
    badge: "Department Capstone Showcase",
    title: "Team Repos, Reports & Mentors",
    subtitle: "Link GitHub repositories, slide decks, and final reports with scoped mentor feedback.",
    metricLabel: "Verified Teams",
    metricValue: "18 Teams",
    progressPercent: 88,
    icon: FolderGit2,
    accentTone: "text-amber-400 bg-amber-500/15 border-amber-500/30",
    rows: [
      {
        title: "Campus Energy Telemetry Platform",
        meta: "Lead: Priya R · Next.js + PostgreSQL",
        tag: "Submitted",
      },
      {
        title: "AI Lab Assistant & Attendance Sync",
        meta: "Mentor: Prof. Rahul · GitHub Linked",
        tag: "Completed",
      },
      {
        title: "Deliverables Bundle (ZIP · PPT · Report)",
        meta: "Faculty moderation & instant download",
        tag: "Verified",
      },
    ],
  },
];

const FLOATING_CHIPS = [
  {
    label: "R25 → CSD → Sem 3",
    icon: Layers,
    positionClass: "hidden lg:flex -left-6 -top-5",
    floatDelay: 0,
    floatDelta: -7,
  },
  {
    label: "HOD & Faculty Scope",
    icon: GraduationCap,
    positionClass: "hidden lg:flex -right-6 -bottom-4",
    floatDelay: 0.6,
    floatDelta: 7,
  },
];

/**
 * Interactive animated studio preview for the Home page showcasing core academic workflows.
 */
export function LandingAnimatedStage() {
  const prefersReduced = useReducedMotion();
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (prefersReduced || paused) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % PREVIEW_SCENES.length);
    }, 3600);
    return () => window.clearInterval(timer);
  }, [prefersReduced, paused]);

  const activeScene = PREVIEW_SCENES[activeIndex];
  const ActiveIcon = activeScene.icon;

  return (
    <motion.div
      initial={prefersReduced ? false : { opacity: 0, y: 24, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.65, delay: 0.56, ease: [0.22, 1, 0.36, 1] }}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className="relative mx-auto mt-10 w-full max-w-3xl text-left"
    >
      {FLOATING_CHIPS.map((chip) => {
        const ChipIcon = chip.icon;
        return (
          <motion.div
            key={chip.label}
            aria-hidden="true"
            animate={
              prefersReduced
                ? undefined
                : { y: [0, chip.floatDelta, 0] }
            }
            transition={
              prefersReduced
                ? undefined
                : {
                    duration: 4.6,
                    delay: chip.floatDelay,
                    repeat: Infinity,
                    ease: "easeInOut",
                  }
            }
            className={`pointer-events-none absolute z-20 items-center gap-2 rounded-full border border-line bg-bg-elev/90 px-3.5 py-1.5 text-[11px] font-medium text-ink shadow-lg backdrop-blur-md ${chip.positionClass}`}
          >
            <ChipIcon className="h-3.5 w-3.5 text-accent" />
            <span>{chip.label}</span>
          </motion.div>
        );
      })}

      <SpotlightCard beam className="p-4 sm:p-5">
        {/* Interactive scene tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3.5">
          <div className="flex items-center gap-2">
            <span className="relative flex h-2.5 w-2.5">
              {!prefersReduced && (
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
              )}
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
            </span>
            <span className="font-mono text-[11px] uppercase tracking-wider text-ink-muted">
              Live Studio Preview
            </span>
          </div>

          <div
            role="tablist"
            aria-label="Benchroom workspace features"
            className="flex flex-wrap items-center gap-1 rounded-full border border-line bg-bg-subtle/80 p-1"
          >
            {PREVIEW_SCENES.map((scene, idx) => {
              const Icon = scene.icon;
              const isSelected = idx === activeIndex;
              return (
                <button
                  key={scene.key}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setActiveIndex(idx)}
                  className={`relative inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition ${
                    isSelected
                      ? "text-accent-ink"
                      : "text-ink-muted hover:text-ink"
                  }`}
                >
                  {isSelected && (
                    <motion.span
                      layoutId="landing-preview-tab-pill"
                      transition={{
                        type: "spring",
                        stiffness: 420,
                        damping: 32,
                      }}
                      className="absolute inset-0 rounded-full bg-accent shadow-sm"
                    />
                  )}
                  <Icon className="relative z-10 h-3.5 w-3.5" />
                  <span className="relative z-10">{scene.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Animated active preview scene */}
        <div className="mt-4 min-h-[248px]">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeScene.key}
              initial={prefersReduced ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReduced ? undefined : { opacity: 0, y: -8 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              className="space-y-4"
            >
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div className="flex items-start gap-3">
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${activeScene.accentTone}`}
                  >
                    <ActiveIcon className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="inline-flex items-center gap-1.5 rounded-full border border-line bg-bg-subtle px-2.5 py-0.5 font-mono text-[10px] text-ink-muted">
                      <Sparkles className="h-2.5 w-2.5 text-accent" />
                      {activeScene.badge}
                    </div>
                    <h2 className="mt-1 text-base font-semibold text-ink">
                      {activeScene.title}
                    </h2>
                    <p className="text-xs text-ink-muted">
                      {activeScene.subtitle}
                    </p>
                  </div>
                </div>

                <div className="min-w-[132px] rounded-xl border border-line bg-bg-subtle/70 px-3.5 py-2">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-ink-muted">
                    <span>{activeScene.metricLabel}</span>
                    <span className="font-mono font-semibold text-ink">
                      {activeScene.metricValue}
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-bg-elev">
                    <motion.div
                      initial={
                        prefersReduced
                          ? { width: `${activeScene.progressPercent}%` }
                          : { width: "12%" }
                      }
                      animate={{ width: `${activeScene.progressPercent}%` }}
                      transition={{
                        duration: 0.7,
                        ease: [0.22, 1, 0.36, 1],
                      }}
                      className="h-full rounded-full bg-gradient-to-r from-accent to-accent-2"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                {activeScene.rows.map((row, rowIdx) => (
                  <motion.div
                    key={row.title}
                    initial={prefersReduced ? false : { opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{
                      duration: 0.3,
                      delay: prefersReduced ? 0 : 0.06 * rowIdx,
                      ease: [0.22, 1, 0.36, 1],
                    }}
                    className="flex items-center justify-between gap-3 rounded-xl border border-line/80 bg-bg-subtle/60 px-3.5 py-2.5"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <FileText className="h-4 w-4 shrink-0 text-accent" />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-ink">
                          {row.title}
                        </p>
                        <p className="truncate text-[11px] text-ink-muted">
                          {row.meta}
                        </p>
                      </div>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-line bg-bg-elev px-2.5 py-0.5 text-[10px] font-medium text-ink">
                      <CheckCircle2 className="h-3 w-3 text-emerald-500" />
                      {row.tag}
                    </span>
                  </motion.div>
                ))}
              </div>
            </motion.div>
          </AnimatePresence>
        </div>
      </SpotlightCard>
    </motion.div>
  );
}
