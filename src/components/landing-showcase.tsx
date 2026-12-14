"use client";

import type { ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Sparkles } from "lucide-react";
import { LandingAnimatedStage } from "@/components/landing-animated-stage";
import { AuroraBackground } from "@/components/ui/aurora-background";
import { BenchroomLogo } from "@/components/ui/benchroom-logo";
import { BlurText, ShinyText } from "@/components/ui/blur-shiny-text";
import { ThemeToggle } from "@/components/ui/theme-toggle";

interface LandingShowcaseProps {
  authSlot: ReactNode;
}

export function LandingShowcase({ authSlot }: LandingShowcaseProps) {
  const prefersReduced = useReducedMotion();

  return (
    <div
      id="top"
      onCopy={(e) => e.preventDefault()}
      onCut={(e) => e.preventDefault()}
      onContextMenu={(e) => e.preventDefault()}
      onDragStart={(e) => e.preventDefault()}
      className="no-copy-page select-none"
    >
      <AuroraBackground className="flex min-h-screen flex-col justify-between">
        {/* Outer Edge Header Navigation */}
        <motion.header
          initial={prefersReduced ? false : { opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          className="sticky top-0 z-30 w-full px-5 pt-5 sm:px-10"
        >
          <div className="flex items-center justify-between">
            <a
              href="#top"
              className="group flex items-center gap-3 text-ink transition-opacity hover:opacity-90"
            >
              <span className="transition-transform duration-300 group-hover:scale-105 group-hover:-rotate-3">
                <BenchroomLogo className="h-8 w-8 shrink-0 sm:h-9 sm:w-9" />
              </span>
              <span className="text-lg font-semibold tracking-tight sm:text-xl">
                Benchroom
              </span>
            </a>

            <div className="flex items-center gap-2">
              <ThemeToggle />
            </div>
          </div>
        </motion.header>

        {/* Simple Centered Studio Stage with Live Animated Preview */}
        <main
          id="main-content"
          className="mx-auto flex w-full max-w-5xl flex-1 flex-col items-center justify-center px-4 py-12 text-center sm:px-6 sm:py-16"
        >
          <div className="mx-auto max-w-2xl space-y-5">
            <motion.div
              initial={prefersReduced ? false : { opacity: 0, y: 8, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
              className="inline-flex items-center gap-2 rounded-full border border-line bg-bg-elev/80 px-3.5 py-1.5 text-xs shadow-sm backdrop-blur-sm"
            >
              <Sparkles className="h-3.5 w-3.5 text-accent" />
              <ShinyText className="font-medium">
                Academic Workspace · Notes, PPTs, Schedules &amp; Projects
              </ShinyText>
            </motion.div>

            <BlurText
              as="h1"
              text="Class notes, schedules, and team projects."
              className="text-balance text-4xl font-semibold tracking-[-0.035em] text-ink sm:text-5xl lg:text-6xl lg:leading-[1.06]"
            />

            <motion.p
              initial={prefersReduced ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, delay: 0.35, ease: [0.22, 1, 0.36, 1] }}
              className="mx-auto max-w-lg text-pretty text-base text-ink-muted sm:text-lg"
            >
              Organize semester materials, timetables, and student work by department and section.
            </motion.p>

            <motion.div
              initial={prefersReduced ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.45, ease: [0.22, 1, 0.36, 1] }}
              className="pt-1"
            >
              {authSlot}
            </motion.div>
          </div>

          <LandingAnimatedStage />
        </main>

        {/* Studio Footer */}
        <footer className="w-full border-t border-line/60 bg-bg-elev/30 backdrop-blur-sm">
          <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-center gap-x-3 gap-y-2 px-5 py-5 text-xs text-ink-muted">
            <span className="inline-flex items-center gap-2 font-semibold text-ink">
              <BenchroomLogo className="h-4 w-4 shrink-0" />
              Benchroom
            </span>
            <span aria-hidden="true" className="text-line-strong">
              ·
            </span>
            <span>© 2026</span>
            <span aria-hidden="true" className="text-line-strong">
              ·
            </span>
            <span>
              Developed by{" "}
              <span className="font-medium text-ink">Pranav Vytla</span>
            </span>
          </div>
        </footer>
      </AuroraBackground>
    </div>
  );
}
