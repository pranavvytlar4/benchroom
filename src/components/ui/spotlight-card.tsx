"use client";

import { useEffect, useRef, type ReactNode } from "react";

interface SpotlightCardProps {
  children: ReactNode;
  className?: string;
  contentClassName?: string;
  beam?: boolean;
  spotlightColor?: string;
}

/**
 * ReactBits SpotlightCard + Aura 1px Perimeter Beam hybrid glass card.
 * Uses CSS custom properties updated via rAF so hover movement triggers zero React re-renders.
 */
export function SpotlightCard({
  children,
  className = "",
  contentClassName = "",
  beam = false,
  spotlightColor = "rgba(124, 108, 255, 0.14)",
}: SpotlightCardProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const spotlightRef = useRef<HTMLDivElement>(null);
  const rectRef = useRef<DOMRect | null>(null);
  const rafRef = useRef<number | null>(null);
  const pendingCoordsRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  function refreshRect() {
    rectRef.current = cardRef.current?.getBoundingClientRect() ?? null;
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const rect = rectRef.current ?? cardRef.current?.getBoundingClientRect();
    if (!rect) return;
    rectRef.current = rect;
    pendingCoordsRef.current = {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };

    if (rafRef.current === null) {
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        const coords = pendingCoordsRef.current;
        const overlay = spotlightRef.current;
        if (!coords || !overlay) return;
        overlay.style.setProperty("--mx", `${coords.x}px`);
        overlay.style.setProperty("--my", `${coords.y}px`);
      });
    }
  }

  function handlePointerLeave() {
    rectRef.current = null;
  }

  return (
    <div
      ref={cardRef}
      onPointerEnter={refreshRect}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={`group relative overflow-hidden rounded-2xl border border-line bg-bg-elev/92 transition-colors duration-300 hover:border-line-strong ${className}`}
      style={{
        boxShadow:
          "inset 0 1px 0 0 rgba(255,255,255,0.06), 0 12px 32px -18px rgba(0,0,0,0.45)",
      }}
    >
      {beam && (
        <>
          <div
            aria-hidden="true"
            className="animate-beam-spin pointer-events-none absolute left-1/2 top-1/2 z-0 h-[185%] w-[185%] opacity-55 transition-opacity duration-300 will-change-transform group-hover:opacity-90"
            style={{
              background:
                "conic-gradient(from 0deg, transparent 0deg, transparent 295deg, var(--accent) 330deg, var(--accent-2) 355deg, transparent 360deg)",
            }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-[1px] z-[1] rounded-[calc(1rem-1px)] bg-bg-elev"
          />
        </>
      )}

      <div
        ref={spotlightRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[2] opacity-0 transition-opacity duration-300 group-hover:opacity-100"
        style={{
          background: `radial-gradient(360px circle at var(--mx, -200px) var(--my, -200px), ${spotlightColor}, transparent 65%)`,
        }}
      />

      <div className={`relative z-10 h-full ${contentClassName}`}>
        {children}
      </div>
    </div>
  );
}
