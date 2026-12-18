"use client";

import { useEffect, useRef } from "react";
import { useReducedMotion } from "motion/react";
import { BenchroomLogo } from "@/components/ui/benchroom-logo";

interface DotParticle {
  homeX: number;
  homeY: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  baseRadius: number;
  shade: number;
  glyphSeed: number;
  energy: number;
}

const ASCII_GLYPHS = [":", "-", "=", "+", "*", "×", "#", "%"] as const;

const UPPER_BOWL_PATH =
  "M4 4.5A2.5 2.5 0 0 1 6.5 2H17.5A6.5 6.5 0 0 1 17.5 15H6.5A2.5 2.5 0 0 1 4 12.5V4.5ZM11 6.5A1.5 1.5 0 0 0 9.5 8V9A1.5 1.5 0 0 0 11 10.5H16.5A2 2 0 0 0 16.5 6.5H11Z";
const LOWER_BOWL_PATH =
  "M4 20A2.5 2.5 0 0 1 6.5 17.5H19A7.5 7.5 0 0 1 19 32.5H6.5A2.5 2.5 0 0 1 4 30V20ZM11.5 22A2 2 0 0 0 9.5 24V26A2 2 0 0 0 11.5 28H18.5A3 3 0 0 0 18.5 22H11.5Z";

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
}

/**
 * Interactive halftone & ASCII particle matrix rendering of the Benchroom logo.
 * Resting state forms the crisp shaded halftone B-bench emblem; hovering or sweeping
 * the cursor scatters and morphs local particles into scrambling ASCII characters
 * before springing cleanly back into formation.
 */
export function BenchroomParticleLogo({
  className = "",
}: {
  className?: string;
}) {
  const prefersReduced = useReducedMotion();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (prefersReduced) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const cssWidth = 176;
    const cssHeight = 160;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.floor(cssWidth * dpr);
    canvas.height = Math.floor(cssHeight * dpr);
    canvas.style.width = `${cssWidth}px`;
    canvas.style.height = `${cssHeight}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Rasterize exact SVG Benchroom mark into offscreen canvas to extract halftone grid
    const sampler = document.createElement("canvas");
    sampler.width = cssWidth;
    sampler.height = cssHeight;
    const sCtx = sampler.getContext("2d");
    if (!sCtx) return;

    const logoScale = 3.1;
    const offsetX = (cssWidth - 32 * logoScale) * 0.5 + 4;
    const offsetY = (cssHeight - 40 * logoScale) * 0.5;

    sCtx.save();
    sCtx.translate(offsetX, offsetY);
    sCtx.scale(logoScale, logoScale);
    sCtx.fillStyle = "#ffffff";

    const upper = new Path2D(UPPER_BOWL_PATH);
    const lower = new Path2D(LOWER_BOWL_PATH);
    sCtx.fill(upper, "evenodd");
    sCtx.fill(lower, "evenodd");
    drawRoundedRect(sCtx, 7.5, 31, 3.8, 7.5, 1.9);
    drawRoundedRect(sCtx, 14.5, 31, 3.8, 7.5, 1.9);
    sCtx.restore();

    const imageData = sCtx.getImageData(0, 0, cssWidth, cssHeight).data;
    const step = 4.5;
    const particles: DotParticle[] = [];

    for (let gy = 4; gy < cssHeight - 4; gy += step) {
      const rowOffset = Math.round(gy / step) % 2 === 0 ? 0 : step * 0.48;
      for (let gx = 4 + rowOffset; gx < cssWidth - 4; gx += step) {
        const px = Math.min(cssWidth - 1, Math.round(gx));
        const py = Math.min(cssHeight - 1, Math.round(gy));
        const alpha = imageData[(py * cssWidth + px) * 4 + 3] ?? 0;
        if (alpha > 110) {
          // 3D directional halftone shading across silhouette (top-left bright, bottom-right sculpted)
          const nx = (gx - cssWidth * 0.35) / cssWidth;
          const ny = (gy - cssHeight * 0.3) / cssHeight;
          const light = Math.max(0.38, Math.min(1, 0.92 - nx * 0.45 - ny * 0.32));
          const seed = Math.abs(Math.sin(gx * 12.9898 + gy * 78.233));

          // Gentle initial scatter so visitors see crisp particles lock in on arrival
          const startSpread = 16;
          particles.push({
            homeX: gx,
            homeY: gy,
            x: gx + (seed - 0.5) * startSpread,
            y: gy + (Math.cos(gx + gy) * startSpread) * 0.6,
            vx: 0,
            vy: 0,
            baseRadius: 1.05 + light * 0.95,
            shade: light,
            glyphSeed: Math.floor(seed * 100),
            energy: 0.45,
          });
        }
      }
    }

    let isDark = document.documentElement.classList.contains("dark");
    const themeObserver = new MutationObserver(() => {
      isDark = document.documentElement.classList.contains("dark");
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });

    const pointer = {
      x: -999,
      y: -999,
      prevX: -999,
      prevY: -999,
      inside: false,
      speed: 0,
    };

    function updateLocalCoords(clientX: number, clientY: number) {
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const lx = clientX - rect.left;
      const ly = clientY - rect.top;
      if (pointer.inside) {
        pointer.speed = Math.min(
          18,
          Math.hypot(lx - pointer.prevX, ly - pointer.prevY)
        );
      }
      pointer.prevX = lx;
      pointer.prevY = ly;
      pointer.x = lx;
      pointer.y = ly;
      pointer.inside = true;
    }

    function handlePointerMove(e: PointerEvent) {
      updateLocalCoords(e.clientX, e.clientY);
    }

    function handlePointerLeave() {
      pointer.inside = false;
      pointer.speed = 0;
    }

    function handlePointerDown(e: PointerEvent) {
      updateLocalCoords(e.clientX, e.clientY);
      for (const p of particles) {
        const dx = p.x - pointer.x;
        const dy = p.y - pointer.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 78) {
          const force = (1 - dist / 78) * 7.5;
          const angle = Math.atan2(dy, dx);
          p.vx += Math.cos(angle) * force;
          p.vy += Math.sin(angle) * force;
          p.energy = Math.min(1, p.energy + (1 - dist / 78));
        }
      }
    }

    canvas.addEventListener("pointermove", handlePointerMove);
    canvas.addEventListener("pointerleave", handlePointerLeave);
    canvas.addEventListener("pointerdown", handlePointerDown);

    let rafId = 0;
    let frame = 0;

    function render() {
      if (!ctx) return;

      if (!document.hidden) {
        frame += 1;
        pointer.speed *= 0.88;
        ctx.clearRect(0, 0, cssWidth, cssHeight);

        const springK = 0.14;
        const damping = 0.78;
        const interactRadius = 46;

        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font =
          "700 8px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";

        for (let i = 0; i < particles.length; i += 1) {
          const p = particles[i];

          // Spring pull back toward home dot position
          p.vx += (p.homeX - p.x) * springK;
          p.vy += (p.homeY - p.y) * springK;

          // Repulsion & ASCII excitation around active cursor
          if (pointer.inside) {
            const dx = p.x - pointer.x;
            const dy = p.y - pointer.y;
            const dist = Math.hypot(dx, dy);
            if (dist < interactRadius) {
              const t = 1 - dist / interactRadius;
              const push = t * (2.6 + pointer.speed * 0.22);
              const angle =
                dist > 0.01 ? Math.atan2(dy, dx) : (p.glyphSeed % 6) * 1.04;
              p.vx += Math.cos(angle) * push;
              p.vy += Math.sin(angle) * push * 0.85;
              p.energy = Math.min(1, p.energy + t * 0.42);
            }
          }

          p.vx *= damping;
          p.vy *= damping;
          p.x += p.vx;
          p.y += p.vy;
          p.energy *= 0.91;

          const speed = Math.hypot(p.vx, p.vy);
          const displacement = Math.hypot(p.x - p.homeX, p.y - p.homeY);
          const activity = Math.min(1, p.energy + displacement / 14 + speed / 6);

          if (activity > 0.2) {
            // Excited particle renders scrambling ASCII glyph like the showcase
            const glyphIndex =
              (p.glyphSeed + Math.floor(frame * 0.25)) % ASCII_GLYPHS.length;
            const glyph = ASCII_GLYPHS[glyphIndex];
            if (isDark) {
              ctx.fillStyle =
                activity > 0.6
                  ? `rgba(165, 243, 252, ${Math.min(1, 0.7 + activity * 0.3).toFixed(2)})`
                  : `rgba(255, 255, 255, ${(0.55 + p.shade * 0.45).toFixed(2)})`;
            } else {
              ctx.fillStyle =
                activity > 0.6
                  ? `rgba(79, 70, 229, ${Math.min(1, 0.75 + activity * 0.25).toFixed(2)})`
                  : `rgba(15, 23, 42, ${(0.65 + p.shade * 0.35).toFixed(2)})`;
            }
            ctx.fillText(glyph, p.x, p.y);
          } else {
            // Crisp halftone dot in resting state
            const alpha = (0.55 + p.shade * 0.45).toFixed(2);
            ctx.fillStyle = isDark
              ? `rgba(255, 255, 255, ${alpha})`
              : `rgba(15, 23, 42, ${alpha})`;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.baseRadius, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      rafId = window.requestAnimationFrame(render);
    }

    rafId = window.requestAnimationFrame(render);

    return () => {
      window.cancelAnimationFrame(rafId);
      themeObserver.disconnect();
      canvas.removeEventListener("pointermove", handlePointerMove);
      canvas.removeEventListener("pointerleave", handlePointerLeave);
      canvas.removeEventListener("pointerdown", handlePointerDown);
    };
  }, [prefersReduced]);

  if (prefersReduced) {
    return (
      <div className={`flex items-center justify-center ${className}`}>
        <BenchroomLogo className="h-28 w-24 text-ink" />
      </div>
    );
  }

  return (
    <div
      className={`group relative mx-auto flex items-center justify-center ${className}`}
    >
      <canvas
        ref={canvasRef}
        aria-label="Interactive Benchroom emblem"
        className="h-[160px] w-[176px] cursor-pointer drop-shadow-[0_0_24px_rgba(255,255,255,0.16)] dark:drop-shadow-[0_0_26px_rgba(255,255,255,0.22)]"
      />
    </div>
  );
}
