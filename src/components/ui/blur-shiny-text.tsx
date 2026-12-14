"use client";

import type { ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";

interface BlurTextProps {
  text: string;
  className?: string;
  delayStep?: number;
  baseDelay?: number;
  as?: "h1" | "h2" | "p" | "span";
}

/**
 * ReactBits BlurText: smooth word-by-word masked blur-to-crisp entrance.
 */
export function BlurText({
  text,
  className = "",
  delayStep = 0.035,
  baseDelay = 0.02,
  as = "h1",
}: BlurTextProps) {
  const prefersReduced = useReducedMotion();
  const words = text.split(" ");
  const Tag = motion[as];

  if (prefersReduced) {
    const PlainTag = as;
    return <PlainTag className={className}>{text}</PlainTag>;
  }

  return (
    <Tag
      className={className}
      initial="hidden"
      animate="visible"
      aria-label={text}
    >
      {words.map((word, idx) => (
        <motion.span
          key={`${word}-${idx}`}
          className="inline-block"
          variants={{
            hidden: { opacity: 0, y: 10, filter: "blur(8px)", scale: 0.97 },
            visible: {
              opacity: 1,
              y: 0,
              filter: "blur(0px)",
              scale: 1,
              transition: {
                duration: 0.46,
                delay: baseDelay + idx * delayStep,
                ease: [0.22, 1, 0.36, 1],
              },
            },
          }}
        >
          {word}
          {idx < words.length - 1 ? "\u00A0" : ""}
        </motion.span>
      ))}
    </Tag>
  );
}

/**
 * ReactBits ShinyText: subtle sweeping metallic sheen.
 */
export function ShinyText({
  children,
  className = "",
  tone = "default",
}: {
  children: ReactNode;
  className?: string;
  tone?: "default" | "muted";
}) {
  const baseColor = tone === "muted" ? "var(--ink-muted)" : "var(--ink)";
  const highlightColor =
    tone === "muted"
      ? "var(--ink)"
      : "color-mix(in oklab, var(--accent) 55%, #ffffff)";

  return (
    <span
      className={`animate-shiny-text inline-block bg-clip-text text-transparent ${className}`}
      style={{
        backgroundImage: `linear-gradient(110deg, ${baseColor} 0%, ${baseColor} 38%, ${highlightColor} 50%, ${baseColor} 62%, ${baseColor} 100%)`,
      }}
    >
      {children}
    </span>
  );
}
