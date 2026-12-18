"use client";

import { useEffect, useRef } from "react";
import { useReducedMotion } from "motion/react";

interface RippleRing {
  x: number;
  y: number;
  birthTime: number;
}

/**
 * Interactive 3D Dot-Matrix Ripple backdrop animation for the Home page:
 * a precision halftone matrix across the viewport that undulates with gentle
 * 3D swells, illuminates in indigo-to-cyan beneath your cursor, and propagates
 * concentric shockwave ripples when clicked.
 */
export function LandingAmbientMotion() {
  const prefersReduced = useReducedMotion();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (prefersReduced) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let rafId = 0;

    const pointerTarget = { x: width * 0.5, y: height * 0.42, active: false };
    const pointerSmooth = { x: width * 0.5, y: height * 0.42, strength: 0 };
    const ripples: RippleRing[] = [];

    let isDark = document.documentElement.classList.contains("dark");
    const themeObserver = new MutationObserver(() => {
      isDark = document.documentElement.classList.contains("dark");
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });

    function resizeCanvas() {
      if (!canvas || !ctx) return;
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    resizeCanvas();

    function handlePointerMove(e: PointerEvent) {
      pointerTarget.x = e.clientX;
      pointerTarget.y = e.clientY;
      pointerTarget.active = true;
    }

    function handlePointerLeave() {
      pointerTarget.active = false;
    }

    let time = 0;

    function handlePointerDown(e: PointerEvent) {
      pointerTarget.x = e.clientX;
      pointerTarget.y = e.clientY;
      pointerTarget.active = true;
      ripples.push({ x: e.clientX, y: e.clientY, birthTime: time });
      if (ripples.length > 5) {
        ripples.shift();
      }
    }

    window.addEventListener("resize", resizeCanvas);
    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    window.addEventListener("pointerdown", handlePointerDown, { passive: true });
    document.addEventListener("pointerleave", handlePointerLeave);

    function renderFrame() {
      if (!ctx) return;

      if (!document.hidden) {
        time += 0.024;
        pointerSmooth.x += (pointerTarget.x - pointerSmooth.x) * 0.14;
        pointerSmooth.y += (pointerTarget.y - pointerSmooth.y) * 0.14;
        pointerSmooth.strength +=
          ((pointerTarget.active ? 1 : 0) - pointerSmooth.strength) * 0.08;

        ctx.clearRect(0, 0, width, height);

        // Expire completed click shockwaves
        for (let r = ripples.length - 1; r >= 0; r -= 1) {
          if (time - ripples[r].birthTime > 4.2) {
            ripples.splice(r, 1);
          }
        }

        const spacing = width < 640 ? 28 : 26;
        const cols = Math.ceil(width / spacing) + 2;
        const rows = Math.ceil(height / spacing) + 2;
        const offsetX = (width - (cols - 1) * spacing) * 0.5;
        const offsetY = (height - (rows - 1) * spacing) * 0.5;

        const cursorRadius = width < 640 ? 150 : 215;
        const halfW = width * 0.5;
        const halfH = height * 0.45;
        const maxRadialDist = Math.hypot(halfW, height * 0.65);

        for (let row = 0; row < rows; row += 1) {
          const baseY = offsetY + row * spacing;
          for (let col = 0; col < cols; col += 1) {
            const baseX = offsetX + col * spacing;

            // Gentle ambient 3D ocean-like diagonal swell across the dot matrix
            const swellA = Math.sin(col * 0.24 - row * 0.14 + time);
            const swellB = Math.cos(col * 0.13 + row * 0.22 - time * 0.72);
            const ambientWave = (swellA + swellB) * 0.5; // [-1, 1]

            let drawX = baseX;
            let drawY = baseY + ambientWave * 3.2;
            let energy = Math.max(0, (ambientWave + 0.35) * 0.32);

            // Interactive cursor proximity 3D ripple dome
            if (pointerSmooth.strength > 0.01) {
              const dx = baseX - pointerSmooth.x;
              const dy = baseY - pointerSmooth.y;
              const dist = Math.hypot(dx, dy);
              if (dist < cursorRadius) {
                const t = 1 - dist / cursorRadius;
                const dome = t * t * pointerSmooth.strength;
                const ripple =
                  Math.sin(dist * 0.065 - time * 4.2) * dome * 0.65;
                const push = dome * 8 + ripple * 4;
                if (dist > 0.5) {
                  drawX += (dx / dist) * push * 0.45;
                  drawY += (dy / dist) * push * 0.45 - dome * 6;
                }
                energy = Math.min(1, energy + dome * 0.95);
              }
            }

            // Concentric shockwave rings triggered on click
            for (const ring of ripples) {
              const age = time - ring.birthTime;
              const ringRadius = age * 210;
              const rx = baseX - ring.x;
              const ry = baseY - ring.y;
              const rDist = Math.hypot(rx, ry);
              const bandDelta = Math.abs(rDist - ringRadius);
              const bandWidth = 72;
              if (bandDelta < bandWidth) {
                const fade = Math.max(0, 1 - age / 4.2);
                const crest = Math.cos((bandDelta / bandWidth) * (Math.PI * 0.5));
                const waveAmp = crest * crest * fade;
                if (rDist > 0.5) {
                  drawX += (rx / rDist) * waveAmp * 7;
                  drawY += (ry / rDist) * waveAmp * 7 - waveAmp * 5;
                }
                energy = Math.min(1, energy + waveAmp * 0.9);
              }
            }

            // Soft vignette near top hero & outer screen corners
            const edgeRatio = Math.min(
              1,
              Math.hypot(baseX - halfW, baseY - halfH) / Math.max(1, maxRadialDist)
            );
            const vignette = 1 - edgeRatio * 0.42;

            const radius = (0.95 + energy * 1.95) * (0.88 + vignette * 0.12);
            const blend = Math.max(0, Math.min(1, energy));

            // Smooth color interpolation: subtle slate-muted base -> indigo -> bright cyan crest
            let r: number;
            let g: number;
            let b: number;
            let alpha: number;

            if (isDark) {
              r = Math.round(115 + (blend < 0.55 ? 25 * blend : -80 * (blend - 0.55)));
              g = Math.round(125 + blend * 88);
              b = Math.round(158 + blend * 92);
              alpha = (0.14 + blend * 0.68) * vignette;
            } else {
              r = Math.round(120 - blend * 75);
              g = Math.round(128 - blend * 22);
              b = Math.round(155 + blend * 82);
              alpha = (0.12 + blend * 0.54) * vignette;
            }

            ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(drawX, drawY, radius, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      rafId = window.requestAnimationFrame(renderFrame);
    }

    rafId = window.requestAnimationFrame(renderFrame);

    return () => {
      window.cancelAnimationFrame(rafId);
      themeObserver.disconnect();
      window.removeEventListener("resize", resizeCanvas);
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("pointerleave", handlePointerLeave);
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
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
    </div>
  );
}
