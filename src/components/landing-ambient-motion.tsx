"use client";

import { useEffect, useRef } from "react";
import { motion, useReducedMotion } from "motion/react";

const HORIZONTAL_BEAMS = [
  { top: "22%", delay: 0, duration: 7.5, color: "var(--accent)" },
  { top: "48%", delay: 2.8, duration: 9.2, color: "var(--accent-2)" },
  { top: "74%", delay: 1.4, duration: 8.4, color: "var(--accent)" },
] as const;

const VERTICAL_BEAMS = [
  { left: "18%", delay: 0.6, duration: 8.2, color: "var(--accent-2)" },
  { left: "52%", delay: 3.1, duration: 9.8, color: "var(--accent)" },
  { left: "82%", delay: 1.9, duration: 7.6, color: "var(--accent-2)" },
] as const;

const SPARK_DIAMONDS = [
  { left: "12%", top: "28%", size: 5, delay: 0.2, duration: 6.4 },
  { left: "24%", top: "72%", size: 4, delay: 1.4, duration: 7.8 },
  { left: "41%", top: "16%", size: 5, delay: 0.8, duration: 7.2 },
  { left: "66%", top: "19%", size: 4, delay: 2.1, duration: 6.9 },
  { left: "78%", top: "68%", size: 5, delay: 1.1, duration: 8.3 },
  { left: "89%", top: "36%", size: 4, delay: 2.6, duration: 7.4 },
] as const;

/**
 * Ambient studio animation for the Home page (zero circular orbits):
 * flowing dual aurora ribbons, orthogonal grid light beams, diamond sparks,
 * and an interactive pointer glow.
 */
export function LandingAmbientMotion() {
  const prefersReduced = useReducedMotion();
  const spotlightRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (prefersReduced) return;
    let rafId: number | null = null;
    let targetX = window.innerWidth * 0.5;
    let targetY = window.innerHeight * 0.45;

    function handleMove(e: PointerEvent) {
      targetX = e.clientX;
      targetY = e.clientY;
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        if (spotlightRef.current) {
          spotlightRef.current.style.background = `radial-gradient(480px circle at ${targetX}px ${targetY}px, color-mix(in oklab, var(--accent) 13%, transparent), transparent 72%)`;
        }
      });
    }

    window.addEventListener("pointermove", handleMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", handleMove);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [prefersReduced]);

  if (prefersReduced) {
    return null;
  }

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden select-none"
    >
      {/* Interactive pointer-following ambient glow */}
      <div
        ref={spotlightRef}
        className="absolute inset-0 transition-opacity duration-500"
      />

      {/* Undulating Dual Silk Aurora Waveforms */}
      <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 opacity-65">
        <motion.svg
          viewBox="0 0 1440 360"
          preserveAspectRatio="none"
          className="h-56 w-[130%] -ml-[15%] sm:h-72"
          animate={{ x: ["-3%", "3%", "-3%"], y: [-8, 10, -8] }}
          transition={{ duration: 16, repeat: Infinity, ease: "easeInOut" }}
        >
          <defs>
            <linearGradient id="silk-wave-a" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="var(--accent)" stopOpacity="0" />
              <stop offset="30%" stopColor="var(--accent)" stopOpacity="0.34" />
              <stop offset="65%" stopColor="var(--accent-2)" stopOpacity="0.3" />
              <stop offset="100%" stopColor="var(--accent-2)" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="silk-wave-b" x1="100%" y1="0%" x2="0%" y2="0%">
              <stop offset="0%" stopColor="var(--accent-2)" stopOpacity="0" />
              <stop offset="35%" stopColor="var(--accent-2)" stopOpacity="0.24" />
              <stop offset="70%" stopColor="var(--accent)" stopOpacity="0.26" />
              <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
            </linearGradient>
          </defs>

          <path
            d="M0,200 C240,110 480,275 740,180 C1000,85 1220,250 1440,165"
            fill="none"
            stroke="url(#silk-wave-a)"
            strokeWidth="2"
          />
          <path
            d="M0,225 C280,145 520,295 790,195 C1060,95 1250,260 1440,190"
            fill="none"
            stroke="url(#silk-wave-b)"
            strokeWidth="1.5"
          />
        </motion.svg>
      </div>

      {/* Horizontal Grid Light Streaks */}
      {HORIZONTAL_BEAMS.map((beam, idx) => (
        <motion.div
          key={`h-${idx}`}
          style={{
            top: beam.top,
            background: `linear-gradient(90deg, transparent, ${beam.color}, transparent)`,
          }}
          animate={{
            x: ["-25vw", "115vw"],
            opacity: [0, 0.55, 0],
          }}
          transition={{
            duration: beam.duration,
            delay: beam.delay,
            repeat: Infinity,
            repeatDelay: 2.5,
            ease: "easeInOut",
          }}
          className="absolute left-0 h-[1.5px] w-48 sm:w-72"
        />
      ))}

      {/* Vertical Grid Light Streaks */}
      {VERTICAL_BEAMS.map((beam, idx) => (
        <motion.div
          key={`v-${idx}`}
          style={{
            left: beam.left,
            background: `linear-gradient(180deg, transparent, ${beam.color}, transparent)`,
          }}
          animate={{
            y: ["-25vh", "115vh"],
            opacity: [0, 0.45, 0],
          }}
          transition={{
            duration: beam.duration,
            delay: beam.delay,
            repeat: Infinity,
            repeatDelay: 3,
            ease: "easeInOut",
          }}
          className="absolute top-0 h-40 w-[1.5px] sm:h-60"
        />
      ))}

      {/* Geometric Diamond Sparks */}
      {SPARK_DIAMONDS.map((spark, idx) => (
        <motion.span
          key={`d-${idx}`}
          style={{
            left: spark.left,
            top: spark.top,
            width: spark.size,
            height: spark.size,
          }}
          animate={{
            y: [0, -24, 0],
            opacity: [0.1, 0.75, 0.1],
            rotate: [45, 135, 45],
            scale: [0.8, 1.25, 0.8],
          }}
          transition={{
            duration: spark.duration,
            delay: spark.delay,
            repeat: Infinity,
            ease: "easeInOut",
          }}
          className="absolute rotate-45 bg-gradient-to-br from-accent to-accent-2 shadow-[0_0_10px_1px_var(--glow)]"
        />
      ))}
    </div>
  );
}
