"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { BlurText } from "@/components/ui/blur-shiny-text";

const HERO_LEAD = "ONE UNIFIED WORKSPACE FOR";

const HERO_PHRASES = [
  "YOUR WHOLE CAMPUS.",
  "SEAMLESS COLLABORATION.",
  "SHARED KNOWLEDGE.",
  "FOCUSED WORKFLOWS.",
] as const;

const HERO_SUBTITLE =
  "BRING PEOPLE, RESOURCES, SCHEDULES, AND SHARED WORKSPACES TOGETHER WITH CLARITY AND SPEED.";

const PHRASE_INTERVAL_MS = 3400;

interface LandingHeroTextProps {
  align?: "center" | "left" | "responsive";
}

/**
 * Hero copy with AI-inspired kinetic typography:
 * blur-to-crisp token reveal, morphing aurora gradient phrases with traveling sweep light,
 * a glowing AI pulse cursor, and a word-by-word streamed subtitle.
 */
export function LandingHeroText({ align = "center" }: LandingHeroTextProps) {
  const isResponsiveLeft = align === "responsive";
  const isLeft = align === "left";
  const phraseAlignClass = isLeft
    ? "justify-start"
    : isResponsiveLeft
      ? "justify-center md:justify-start"
      : "justify-center";
  const subtitleMarginClass = isLeft
    ? ""
    : isResponsiveLeft
      ? "mx-auto md:mx-0"
      : "mx-auto";
  const prefersReduced = useReducedMotion();
  const [phraseIndex, setPhraseIndex] = useState(0);

  useEffect(() => {
    if (prefersReduced) return;
    const timer = window.setInterval(() => {
      setPhraseIndex((prev) => (prev + 1) % HERO_PHRASES.length);
    }, PHRASE_INTERVAL_MS);

    return () => window.clearInterval(timer);
  }, [prefersReduced]);

  const activePhrase = HERO_PHRASES[phraseIndex];
  const subtitleWords = HERO_SUBTITLE.split(" ");

  if (prefersReduced) {
    return (
      <div className="space-y-5">
        <h1 className="text-balance text-2xl font-semibold tracking-[-0.02em] text-ink uppercase sm:text-4xl lg:text-5xl lg:leading-[1.08]">
          {HERO_LEAD} SEAMLESS COLLABORATION.
        </h1>
        <p className={`${subtitleMarginClass} max-w-xl text-pretty text-sm leading-relaxed tracking-wide text-ink-muted uppercase sm:text-base`}>
          {HERO_SUBTITLE}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <h1
        aria-label={`${HERO_LEAD} YOUR WHOLE CAMPUS AND SEAMLESS COLLABORATION.`}
        className="text-balance text-2xl font-semibold tracking-[-0.02em] text-ink uppercase sm:text-4xl lg:text-5xl lg:leading-[1.12]"
      >
        {/* Top line: crisp masked blur reveal with subtle metallic sheen */}
        <span className="block">
          <BlurText
            as="span"
            text={HERO_LEAD}
            delayStep={0.055}
            baseDelay={0.04}
            className="inline-block text-ink"
          />
        </span>

        {/* Bottom line: rotating AI gradient phrase + token light sweep + glowing cursor */}
        <span className="relative mt-1.5 block min-h-[1.28em] sm:mt-2">
          <AnimatePresence mode="wait">
            <motion.span
              key={activePhrase}
              initial={{
                opacity: 0,
                y: 16,
                filter: "blur(10px)",
                clipPath: "inset(-14% 100% -22% 0%)",
              }}
              animate={{
                opacity: 1,
                y: 0,
                filter: "blur(0px)",
                clipPath: "inset(-14% -4% -22% -2%)",
              }}
              exit={{
                opacity: 0,
                y: -14,
                filter: "blur(10px)",
                clipPath: "inset(-14% 0% -22% 100%)",
              }}
              transition={{
                duration: 0.62,
                ease: [0.22, 1, 0.36, 1],
              }}
              className={`relative inline-flex max-w-full items-baseline ${phraseAlignClass}`}
            >
              {/* Soft optical neon radiance behind active AI text */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 pb-1 text-accent/30 blur-lg select-none dark:text-accent/40"
              >
                {activePhrase}
              </span>

              {/* Main flowing multi-stop AI gradient typography */}
              <span
                className="animate-ai-gradient relative inline-block bg-clip-text pb-1 text-transparent"
                style={{
                  backgroundImage:
                    "linear-gradient(108deg, var(--accent) 0%, var(--accent-2) 28%, color-mix(in oklab, var(--ink) 86%, var(--accent-2)) 50%, var(--accent-2) 72%, var(--accent) 100%)",
                }}
              >
                {activePhrase}
              </span>

              {/* Synchronous compositor-only traveling AI light sweep */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 overflow-hidden"
              >
                <motion.span
                  initial={{ x: "-100%", opacity: 0 }}
                  animate={{ x: "100%", opacity: [0, 0.85, 0] }}
                  transition={{ duration: 0.78, ease: [0.22, 1, 0.36, 1] }}
                  className="block h-full w-full blur-sm"
                  style={{
                    background:
                      "linear-gradient(90deg, transparent 32%, color-mix(in oklab, var(--accent-2) 52%, transparent) 50%, transparent 68%)",
                  }}
                />
              </span>

              {/* Glowing AI generation pulse cursor */}
              <span
                aria-hidden="true"
                className="animate-ai-cursor ml-1.5 inline-block h-[0.78em] w-[3px] shrink-0 translate-y-[0.06em] rounded-full bg-gradient-to-b from-accent-2 via-accent to-transparent shadow-[0_0_14px_2px_color-mix(in_oklab,var(--accent-2)_65%,transparent)]"
              />
            </motion.span>
          </AnimatePresence>
        </span>
      </h1>

      {/* AI token-stream subtitle reveal */}
      <motion.p
        aria-label={HERO_SUBTITLE}
        initial="hidden"
        animate="visible"
        className={`${subtitleMarginClass} max-w-xl text-pretty text-sm leading-relaxed tracking-wide text-ink-muted uppercase sm:text-base`}
      >
        {subtitleWords.map((word, idx) => (
          <motion.span
            key={`${word}-${idx}`}
            className={
              idx >= subtitleWords.length - 4
                ? "inline-block font-medium text-ink/90"
                : "inline-block"
            }
            variants={{
              hidden: {
                opacity: 0,
                y: 6,
                filter: "blur(5px)",
              },
              visible: {
                opacity: 1,
                y: 0,
                filter: "blur(0px)",
                transition: {
                  duration: 0.34,
                  delay: 0.28 + idx * 0.024,
                  ease: [0.22, 1, 0.36, 1],
                },
              },
            }}
          >
            {word}
            {idx < subtitleWords.length - 1 ? "\u00A0" : ""}
          </motion.span>
        ))}
      </motion.p>
    </div>
  );
}
