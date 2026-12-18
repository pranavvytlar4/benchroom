"use client";

import type { ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";
import { LandingAmbientMotion } from "@/components/landing-ambient-motion";
import { LandingHeroText } from "@/components/landing-hero-text";
import { AuroraBackground } from "@/components/ui/aurora-background";
import { BenchroomBrand } from "@/components/ui/benchroom-brand";
import { BenchroomLogo } from "@/components/ui/benchroom-logo";
import { BenchroomParticleLogo } from "@/components/ui/benchroom-particle-logo";
import { ThemeToggle } from "@/components/ui/theme-toggle";

interface LandingShowcaseProps {
  authSlot: ReactNode;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

export function LandingShowcase({ authSlot }: LandingShowcaseProps) {
  const prefersReduced = useReducedMotion();

  return (
    <div
      id="top"
      onCopy={(e) => {
        if (!isEditableTarget(e.target)) e.preventDefault();
      }}
      onCut={(e) => {
        if (!isEditableTarget(e.target)) e.preventDefault();
      }}
      onContextMenu={(e) => {
        if (!isEditableTarget(e.target)) e.preventDefault();
      }}
      onDragStart={(e) => {
        if (!isEditableTarget(e.target)) e.preventDefault();
      }}
      className="no-copy-page select-none"
    >
      <AuroraBackground
        hideGrid={!prefersReduced}
        className="flex min-h-screen flex-col justify-between"
      >
        <LandingAmbientMotion />

        {/* Outer Edge Header Navigation */}
        <motion.header
          initial={prefersReduced ? false : { opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          className="sticky top-0 z-30 w-full px-5 pt-5 sm:px-10"
        >
          <div className="flex items-center justify-between">
            <a
              href="#top"
              aria-label="Benchroom"
              className="inline-flex items-center text-ink transition-opacity hover:opacity-90"
            >
              <BenchroomBrand size="lg" replayOnClick />
            </a>

            <div className="flex items-center gap-2">
              <ThemeToggle />
            </div>
          </div>
        </motion.header>

        {/* Split Showcase Stage: Hero & Actions Left, Big Interactive Logo Right Middle */}
        <main
          id="main-content"
          className="mx-auto flex w-full max-w-6xl flex-1 items-center px-4 py-10 sm:px-8 sm:py-14"
        >
          <div className="grid w-full grid-cols-1 items-center gap-8 md:grid-cols-12 md:gap-10">
            <div className="order-2 space-y-7 text-center md:order-1 md:col-span-7 md:text-left">
              <LandingHeroText align="responsive" />

              <motion.div
                initial={prefersReduced ? false : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, delay: 0.65, ease: [0.22, 1, 0.36, 1] }}
                className="flex justify-center pt-1 md:justify-start"
              >
                {authSlot}
              </motion.div>
            </div>

            <motion.div
              initial={prefersReduced ? false : { opacity: 0, scale: 0.92 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
              className="order-1 flex items-center justify-center md:order-2 md:col-span-5"
            >
              <BenchroomParticleLogo />
            </motion.div>
          </div>
        </main>

        {/* Studio Footer */}
        <motion.footer
          initial={prefersReduced ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.6, delay: 0.5 }}
          className="w-full border-t border-line/60 bg-bg-elev/30 backdrop-blur-sm"
        >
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
        </motion.footer>
      </AuroraBackground>
    </div>
  );
}
