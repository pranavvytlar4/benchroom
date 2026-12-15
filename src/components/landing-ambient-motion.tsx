"use client";

import { useEffect, useRef } from "react";
import { motion, useReducedMotion } from "motion/react";

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  phase: number;
  hueIndex: 0 | 1;
}

/**
 * Interactive Home page backdrop animation:
 * 1. Real-time 60fps HTML5 Canvas Neural Constellation mesh whose nodes drift,
 *    connect dynamically, and respond to cursor proximity & clicks.
 * 2. Scrolling 3D perspective studio floor grid fading into the horizon.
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

    const pointer = { x: width * 0.5, y: height * 0.42, active: false };
    let pulseWave = 0;

    let isDark = document.documentElement.classList.contains("dark");
    const themeObserver = new MutationObserver(() => {
      isDark = document.documentElement.classList.contains("dark");
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });

    function createParticles(w: number, h: number): Particle[] {
      const count = w < 640 ? 26 : 52;
      const list: Particle[] = [];
      for (let i = 0; i < count; i += 1) {
        list.push({
          x: Math.random() * w,
          y: Math.random() * h,
          vx: (Math.random() - 0.5) * 0.55,
          vy: (Math.random() - 0.5) * 0.55,
          size: 1.6 + Math.random() * 1.8,
          phase: Math.random() * Math.PI * 2,
          hueIndex: i % 2 === 0 ? 0 : 1,
        });
      }
      return list;
    }

    let particles = createParticles(width, height);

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
      particles = createParticles(width, height);
    }

    resizeCanvas();

    function handlePointerMove(e: PointerEvent) {
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.active = true;
    }

    function handlePointerLeave() {
      pointer.active = false;
    }

    function handlePointerDown(e: PointerEvent) {
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.active = true;
      pulseWave = 1;
    }

    window.addEventListener("resize", resizeCanvas);
    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    window.addEventListener("pointerdown", handlePointerDown, { passive: true });
    document.addEventListener("pointerleave", handlePointerLeave);

    let tickCount = 0;

    function renderFrame() {
      if (!ctx) return;
      if (!document.hidden) {
        tickCount += 0.025;
        pulseWave *= 0.94;
        ctx.clearRect(0, 0, width, height);

        const primaryRgb = isDark ? "129, 140, 248" : "79, 70, 229";
        const secondaryRgb = isDark ? "34, 211, 238" : "2, 132, 199";
        const linkDist = width < 640 ? 125 : 165;
        const pointerDist = 210;

        for (const p of particles) {
          p.x += p.vx;
          p.y += p.vy;

          if (p.x < -20) p.x = width + 20;
          if (p.x > width + 20) p.x = -20;
          if (p.y < -20) p.y = height + 20;
          if (p.y > height + 20) p.y = -20;

          if (pointer.active) {
            const dx = pointer.x - p.x;
            const dy = pointer.y - p.y;
            const dist = Math.hypot(dx, dy);
            if (dist > 8 && dist < pointerDist) {
              const force = (1 - dist / pointerDist) * (0.018 + pulseWave * 0.09);
              p.x += dx * force * (pulseWave > 0.2 ? -1 : 0.45);
              p.y += dy * force * (pulseWave > 0.2 ? -1 : 0.45);
            }
          }
        }

        // Draw dynamic geometric constellation edges
        ctx.lineWidth = 1;
        for (let i = 0; i < particles.length; i += 1) {
          const a = particles[i];
          for (let j = i + 1; j < particles.length; j += 1) {
            const b = particles[j];
            const dist = Math.hypot(a.x - b.x, a.y - b.y);
            if (dist < linkDist) {
              const alpha = (1 - dist / linkDist) * (isDark ? 0.28 : 0.2);
              const edgeColor = a.hueIndex === 0 ? primaryRgb : secondaryRgb;
              ctx.strokeStyle = `rgba(${edgeColor}, ${alpha.toFixed(3)})`;
              ctx.beginPath();
              ctx.moveTo(a.x, a.y);
              ctx.lineTo(b.x, b.y);
              ctx.stroke();
            }
          }

          if (pointer.active) {
            const pDist = Math.hypot(a.x - pointer.x, a.y - pointer.y);
            if (pDist < pointerDist) {
              const alpha = (1 - pDist / pointerDist) * (isDark ? 0.5 : 0.35);
              ctx.strokeStyle = `rgba(${secondaryRgb}, ${alpha.toFixed(3)})`;
              ctx.beginPath();
              ctx.moveTo(a.x, a.y);
              ctx.lineTo(pointer.x, pointer.y);
              ctx.stroke();
            }
          }
        }

        // Draw glowing nodes
        for (const p of particles) {
          const twinkle = 0.55 + 0.45 * Math.sin(tickCount * 1.4 + p.phase);
          const rgb = p.hueIndex === 0 ? primaryRgb : secondaryRgb;
          const alpha = (isDark ? 0.8 : 0.65) * twinkle;

          ctx.fillStyle = `rgba(${rgb}, ${alpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();

          if (p.size > 2.6) {
            ctx.fillStyle = `rgba(${rgb}, ${(alpha * 0.16).toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size * 3.1, 0, Math.PI * 2);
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
      {/* Interactive Neural Constellation Mesh */}
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />

      {/* Scrolling 3D Perspective Horizon Grid along the lower edge */}
      <div
        className="absolute inset-x-0 bottom-0 h-[44vh] overflow-hidden"
        style={{
          maskImage:
            "linear-gradient(to top, rgba(0,0,0,0.8) 0%, rgba(0,0,0,0.3) 45%, transparent 100%)",
          WebkitMaskImage:
            "linear-gradient(to top, rgba(0,0,0,0.8) 0%, rgba(0,0,0,0.3) 45%, transparent 100%)",
          perspective: "520px",
        }}
      >
        <motion.div
          animate={{ backgroundPositionY: ["0px", "52px"] }}
          transition={{ duration: 2.6, repeat: Infinity, ease: "linear" }}
          className="h-[160%] w-full origin-bottom"
          style={{
            transform: "rotateX(64deg) scale(1.25)",
            backgroundImage:
              "linear-gradient(to right, color-mix(in oklab, var(--accent) 22%, transparent) 1px, transparent 1px), linear-gradient(to bottom, color-mix(in oklab, var(--accent-2) 18%, transparent) 1px, transparent 1px)",
            backgroundSize: "52px 52px",
          }}
        />
      </div>
    </div>
  );
}
