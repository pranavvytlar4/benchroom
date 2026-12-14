"use client";

import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { BRAND_NAME, BenchroomLogo } from "@/components/ui/benchroom-logo";

type BrandSize = "sm" | "md" | "lg";
type BrandAlign = "left" | "centered";

interface BenchroomBrandProps {
  size?: BrandSize;
  align?: BrandAlign;
  replayOnClick?: boolean;
  /** Play intro animation once per browser tab lifecycle for this key (useful in persistent nav sidebars). */
  onceKey?: string;
  className?: string;
}

const SIZE_CONFIG: Record<
  BrandSize,
  {
    markClass: string;
    textClass: string;
    gapClass: string;
    slideOffset: number;
  }
> = {
  sm: {
    markClass: "h-7 w-7 shrink-0",
    textClass: "text-base font-semibold tracking-tight text-ink",
    gapClass: "pl-2.5",
    slideOffset: 20,
  },
  md: {
    markClass: "h-7 w-7 shrink-0 sm:h-8 sm:w-8",
    textClass: "text-base font-semibold tracking-tight sm:text-lg",
    gapClass: "pl-3",
    slideOffset: 24,
  },
  lg: {
    markClass: "h-8 w-8 shrink-0 sm:h-9 sm:w-9",
    textClass: "text-lg font-semibold tracking-tight sm:text-xl",
    gapClass: "pl-3",
    slideOffset: 28,
  },
};

const BRAND_LETTERS = Array.from(BRAND_NAME);
const BRAND_EASE = [0.22, 1, 0.36, 1] as const;
const PLAYED_ONCE_KEYS = new Set<string>();

/**
 * Animated Benchroom brand lockup: the mark enters first, then glides into its
 * resting slot as the Benchroom wordmark slides smoothly into frame alongside it.
 */
export function BenchroomBrand({
  size = "md",
  align = "left",
  replayOnClick = false,
  onceKey,
  className = "",
}: BenchroomBrandProps) {
  const prefersReduced = useReducedMotion();
  const [playCount, setPlayCount] = useState(0);
  const [skipAnimation] = useState(() =>
    Boolean(onceKey && PLAYED_ONCE_KEYS.has(onceKey))
  );

  useEffect(() => {
    if (onceKey) {
      PLAYED_ONCE_KEYS.add(onceKey);
    }
  }, [onceKey]);

  const cfg = SIZE_CONFIG[size];

  if (prefersReduced || (skipAnimation && playCount === 0)) {
    return (
      <span
        onClick={
          replayOnClick
            ? () => setPlayCount((prev) => prev + 1)
            : undefined
        }
        className={`group inline-flex items-center ${className}`}
      >
        <BenchroomLogo
          className={`${cfg.markClass} transition-transform duration-300 group-hover:scale-105 group-hover:-rotate-3`}
        />
        <span className={`${cfg.gapClass} ${cfg.textClass}`}>{BRAND_NAME}</span>
      </span>
    );
  }

  const startOffset = align === "centered" ? 0 : cfg.slideOffset;

  return (
    <span
      key={playCount}
      onClick={
        replayOnClick
          ? () => setPlayCount((prev) => prev + 1)
          : undefined
      }
      className={`group inline-flex items-center ${className}`}
    >
      <motion.span
        initial={{ opacity: 0, scale: 0.74, x: startOffset }}
        animate={{
          opacity: [0, 1, 1],
          scale: [0.74, 1, 1],
          x: [startOffset, startOffset, 0],
        }}
        transition={{
          duration: 0.94,
          times: [0, 0.34, 1],
          ease: BRAND_EASE,
        }}
        className="inline-flex shrink-0 transition-transform duration-300 group-hover:scale-105 group-hover:-rotate-3"
      >
        <BenchroomLogo className={cfg.markClass} />
      </motion.span>

      <motion.span
        initial={{ width: 0, opacity: 0 }}
        animate={{ width: "auto", opacity: 1 }}
        transition={{
          width: { duration: 0.58, delay: 0.32, ease: BRAND_EASE },
          opacity: { duration: 0.2, delay: 0.32 },
        }}
        className="inline-flex items-center overflow-hidden whitespace-nowrap"
      >
        <span className="sr-only">{BRAND_NAME}</span>
        <motion.span
          aria-hidden="true"
          initial={{ x: -16 }}
          animate={{ x: 0 }}
          transition={{ duration: 0.56, delay: 0.32, ease: BRAND_EASE }}
          className={`inline-flex items-baseline ${cfg.gapClass} ${cfg.textClass}`}
        >
          {BRAND_LETTERS.map((letter, idx) => (
            <motion.span
              key={`${letter}-${idx}`}
              initial={{ opacity: 0, x: -8, filter: "blur(3px)" }}
              animate={{ opacity: 1, x: 0, filter: "blur(0px)" }}
              transition={{
                duration: 0.34,
                delay: 0.35 + idx * 0.042,
                ease: BRAND_EASE,
              }}
              className="inline-block"
            >
              {letter}
            </motion.span>
          ))}
        </motion.span>
      </motion.span>
    </span>
  );
}
