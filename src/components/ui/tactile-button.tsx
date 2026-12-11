"use client";

import { useRef, type ReactNode } from "react";
import { motion, useMotionValue, useReducedMotion, useSpring } from "motion/react";
import { playUiTick } from "@/lib/ui-sound";

interface MagneticHoverProps {
  children: ReactNode;
  className?: string;
  strength?: number;
  sound?: "tap" | "select" | "success" | false;
}

/**
 * Bencho + ReactBits tactile spring wrapper with pointer-tracking micro-pull and optional Web Audio feedback.
 */
export function MagneticHover({
  children,
  className = "",
  strength = 0.16,
  sound = "tap",
}: MagneticHoverProps) {
  const prefersReduced = useReducedMotion();
  const rectRef = useRef<DOMRect | null>(null);
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const springX = useSpring(x, { stiffness: 320, damping: 24, mass: 0.4 });
  const springY = useSpring(y, { stiffness: 320, damping: 24, mass: 0.4 });

  if (prefersReduced) {
    return (
      <div
        className={className}
        onClick={() => {
          if (sound) playUiTick(sound);
        }}
      >
        {children}
      </div>
    );
  }

  return (
    <motion.div
      className={`inline-block ${className}`}
      style={{ x: springX, y: springY }}
      whileTap={{ scale: 0.975 }}
      onPointerEnter={(e) => {
        rectRef.current = e.currentTarget.getBoundingClientRect();
      }}
      onPointerMove={(e) => {
        const rect = rectRef.current ?? e.currentTarget.getBoundingClientRect();
        rectRef.current = rect;
        const dx = e.clientX - (rect.left + rect.width / 2);
        const dy = e.clientY - (rect.top + rect.height / 2);
        x.set(dx * strength);
        y.set(dy * strength);
      }}
      onPointerLeave={() => {
        rectRef.current = null;
        x.set(0);
        y.set(0);
      }}
      onClick={() => {
        if (sound) playUiTick(sound);
      }}
    >
      {children}
    </motion.div>
  );
}
