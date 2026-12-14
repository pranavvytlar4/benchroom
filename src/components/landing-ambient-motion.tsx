"use client";

import { useEffect, useRef } from "react";
import { motion, useReducedMotion } from "motion/react";

const FLOATING_PARTICLES = [
  { left: "14%", top: "24%", size: 4, delay: 0, duration: 7.5 },
  { left: "26%", top: "68%", size: 3, delay: 1.2, duration: 9.2 },
  { left: "38%", top: "18%", size: 5, delay: 0.6, duration: 8.4 },
  { left: "63%", top: "20%", size: 4, delay: 1.8, duration: 7.8 },
  { left: "76%", top: "66%", size: 3, delay: 0.9, duration: 9.6 },
  { left: "86%", top: "32%", size: 5, delay: 2.1, duration: 8.1 },
  { left: "20%", top: "48%", size: 3, delay: 2.6, duration: 10.4 },
  { left: "80%", top: "50%", size: 4, delay: 1.5, duration: 8.8 },
];

/**
 * Pure visual backdrop animations for the Home page (zero text or cards):
 * orbital light rings, luminous orbiting nodes, floating particles, and pointer spotlight.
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
          spotlightRef.current.style.background = `radial-gradient(460px circle at ${targetX}px ${targetY}px, color-mix(in oklab, var(--accent) 14%, transparent), transparent 72%)`;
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

      {/* Centered rotating orbital rings & traveling light nodes */}
      <div className="absolute inset-0 flex items-center justify-center">
        {/* Outer orbit */}
        <motion.div
          animate={{ rotate: 360 }}
          transition={{ duration: 48, repeat: Infinity, ease: "linear" }}
          className="relative h-[34rem] w-[34rem] rounded-full border border-accent/12 sm:h-[44rem] sm:w-[44rem]"
        >
          <span className="absolute -top-1.5 left-1/2 h-3 w-3 -translate-x-1/2 rounded-full bg-accent/80 shadow-[0_0_18px_4px_var(--glow)]" />
          <span className="absolute -bottom-1 left-1/2 h-2 w-2 -translate-x-1/2 rounded-full bg-accent-2/75 shadow-[0_0_14px_3px_color-mix(in_oklab,var(--accent-2)_45%,transparent)]" />
        </motion.div>

        {/* Middle tilted dashed orbit */}
        <motion.div
          animate={{ rotate: -360 }}
          transition={{ duration: 34, repeat: Infinity, ease: "linear" }}
          className="absolute h-[23rem] w-[23rem] rounded-full border border-dashed border-accent-2/20 sm:h-[30rem] sm:w-[30rem]"
        >
          <span className="absolute top-1/2 -right-1.5 h-2.5 w-2.5 -translate-y-1/2 rounded-full bg-accent-2 shadow-[0_0_16px_4px_color-mix(in_oklab,var(--accent-2)_50%,transparent)]" />
        </motion.div>

        {/* Inner breathing halo */}
        <motion.div
          animate={{ scale: [0.96, 1.06, 0.96], opacity: [0.35, 0.7, 0.35] }}
          transition={{ duration: 6.5, repeat: Infinity, ease: "easeInOut" }}
          className="absolute h-[14rem] w-[14rem] rounded-full border border-accent/20 sm:h-[19rem] sm:w-[19rem]"
          style={{
            background:
              "radial-gradient(circle, color-mix(in oklab, var(--accent) 14%, transparent) 0%, transparent 70%)",
          }}
        />
      </div>

      {/* Sweeping diagonal ambient light beam */}
      <motion.div
        animate={{
          x: ["-35%", "135%"],
          opacity: [0, 0.35, 0],
        }}
        transition={{
          duration: 11,
          repeat: Infinity,
          ease: "easeInOut",
          repeatDelay: 2,
        }}
        className="absolute inset-y-0 w-72 -skew-x-12"
        style={{
          background:
            "linear-gradient(90deg, transparent, color-mix(in oklab, var(--accent) 12%, transparent), transparent)",
        }}
      />

      {/* Twinkling floating dust particles */}
      {FLOATING_PARTICLES.map((p, idx) => (
        <motion.span
          key={idx}
          style={{
            left: p.left,
            top: p.top,
            width: p.size,
            height: p.size,
          }}
          animate={{
            y: [0, -26, 0],
            opacity: [0.15, 0.75, 0.15],
            scale: [0.85, 1.25, 0.85],
          }}
          transition={{
            duration: p.duration,
            delay: p.delay,
            repeat: Infinity,
            ease: "easeInOut",
          }}
          className="absolute rounded-full bg-gradient-to-br from-accent to-accent-2 shadow-[0_0_10px_2px_var(--glow)]"
        />
      ))}
    </div>
  );
}
