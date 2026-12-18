"use client";

import type { ReactNode } from "react";

interface AuroraBackgroundProps {
  children?: ReactNode;
  className?: string;
  subtle?: boolean;
  hideGrid?: boolean;
}

/**
 * ReactBits + Godly inspired atmospheric aurora gradient backdrop with a soft dot-grid overlay.
 */
export function AuroraBackground({
  children,
  className = "",
  subtle = false,
  hideGrid = false,
}: AuroraBackgroundProps) {
  return (
    <div className={`relative isolate min-h-full w-full overflow-x-clip bg-bg ${className}`}>
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
      >
        {!hideGrid && (
          <div
            className={`studio-grid-bg absolute inset-0 [mask-image:radial-gradient(ellipse_75%_65%_at_50%_20%,#000_45%,transparent_100%)] ${
              subtle ? "opacity-40" : "opacity-65"
            }`}
          />
        )}

        <div
          className={`${subtle ? "" : "animate-aurora-a will-change-transform"} absolute -top-44 left-[4%] h-[46rem] w-[52rem] rounded-full ${
            subtle ? "opacity-25 dark:opacity-30" : "opacity-40 dark:opacity-50"
          }`}
          style={{
            background:
              "radial-gradient(circle at 45% 45%, color-mix(in oklab, var(--accent) 52%, transparent), color-mix(in oklab, var(--accent) 18%, transparent) 38%, transparent 72%)",
          }}
        />

        <div
          className={`${subtle ? "" : "animate-aurora-b will-change-transform"} absolute top-[12%] right-[2%] h-[42rem] w-[46rem] rounded-full ${
            subtle ? "opacity-20 dark:opacity-25" : "opacity-32 dark:opacity-42"
          }`}
          style={{
            background:
              "radial-gradient(circle at 55% 50%, color-mix(in oklab, var(--accent-2) 45%, transparent), color-mix(in oklab, var(--accent-2) 14%, transparent) 40%, transparent 72%)",
          }}
        />

        <div
          className="absolute inset-x-0 top-0 h-px opacity-50"
          style={{
            background:
              "linear-gradient(90deg, transparent, color-mix(in oklab, var(--accent) 55%, transparent), transparent)",
          }}
        />
      </div>

      {children}
    </div>
  );
}
