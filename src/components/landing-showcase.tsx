"use client";

import type { ReactNode } from "react";
import { ArrowUp } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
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
        <header className="sticky top-0 z-30 w-full px-5 pt-5 sm:px-10">
          <div className="flex items-center justify-between">
            <a
              href="#top"
              className="flex items-center gap-3 text-ink transition-opacity hover:opacity-85"
            >
              <BenchroomLogo className="h-8 w-8 shrink-0 sm:h-9 sm:w-9" />
              <span className="text-lg font-semibold tracking-tight sm:text-xl">
                Benchroom
              </span>
            </a>

            <div className="flex items-center gap-2">
              <ThemeToggle />
            </div>
          </div>
        </header>

        {/* Simple Centered Minimalist Stage */}
        <main
          id="main-content"
          className="mx-auto flex w-full max-w-4xl flex-1 flex-col items-center justify-center px-4 py-16 text-center sm:px-6 sm:py-24"
        >
          <div className="mx-auto max-w-2xl space-y-6">
            <BlurText
              as="h1"
              text="Every class, note, and project — in one space."
              className="text-balance text-4xl font-semibold tracking-[-0.035em] text-ink sm:text-5xl lg:text-6xl lg:leading-[1.06]"
            />

            <motion.p
              initial={prefersReduced ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, delay: 0.35, ease: [0.22, 1, 0.36, 1] }}
              className="mx-auto max-w-lg text-pretty text-base text-ink-muted sm:text-lg"
            >
              <ShinyText tone="muted" className="font-normal">
                A calm academic home for sections, lecture decks, schedules, and student teams.
              </ShinyText>
            </motion.p>

            <motion.div
              initial={prefersReduced ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.48, ease: [0.22, 1, 0.36, 1] }}
              className="pt-2"
            >
              {authSlot}
            </motion.div>
          </div>
        </main>

        {/* Studio Footer */}
        <footer className="w-full border-t border-line/80 bg-bg-elev/45 backdrop-blur-md">
          <div className="flex w-full flex-col items-center justify-between gap-4 px-5 py-6 text-xs text-ink-muted sm:flex-row sm:px-10">
            <div className="flex items-center gap-2.5">
              <BenchroomLogo className="h-4 w-4 shrink-0 text-ink" />
              <span className="font-semibold text-ink">Benchroom</span>
              <span className="hidden sm:inline">
                · Calm workspace for classes, notes &amp; teams
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
              <span>
                Developed by{" "}
                <span className="font-medium text-ink">Pranav Vytla</span>
              </span>
              <span>© 2026 Benchroom</span>
              <a
                href="#top"
                className="inline-flex items-center gap-1 font-medium text-ink-muted transition hover:text-ink"
              >
                Top
                <ArrowUp className="h-3 w-3" />
              </a>
            </div>
          </div>
        </footer>
      </AuroraBackground>
    </div>
  );
}
