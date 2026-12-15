"use client";

import { useEffect, useRef } from "react";
import { useReducedMotion } from "motion/react";

interface RibbonSpec {
  baseYRatio: number;
  amplitude: number;
  thickness: number;
  freq1: number;
  freq2: number;
  speed: number;
  phase: number;
  colors: [string, string, string];
  spineColor: string;
}

const DARK_RIBBONS: RibbonSpec[] = [
  {
    baseYRatio: 0.42,
    amplitude: 56,
    thickness: 150,
    freq1: 0.0022,
    freq2: 0.0046,
    speed: 0.55,
    phase: 0.4,
    colors: [
      "rgba(99, 102, 241, 0.34)",
      "rgba(139, 92, 246, 0.28)",
      "rgba(34, 211, 238, 0.26)",
    ],
    spineColor: "rgba(165, 180, 252, 0.45)",
  },
  {
    baseYRatio: 0.54,
    amplitude: 68,
    thickness: 170,
    freq1: 0.0018,
    freq2: 0.0038,
    speed: -0.44,
    phase: 2.1,
    colors: [
      "rgba(6, 182, 212, 0.28)",
      "rgba(99, 102, 241, 0.30)",
      "rgba(236, 72, 153, 0.22)",
    ],
    spineColor: "rgba(103, 232, 249, 0.42)",
  },
  {
    baseYRatio: 0.64,
    amplitude: 48,
    thickness: 135,
    freq1: 0.0027,
    freq2: 0.0052,
    speed: 0.38,
    phase: 4.0,
    colors: [
      "rgba(168, 85, 247, 0.26)",
      "rgba(56, 189, 248, 0.24)",
      "rgba(129, 140, 248, 0.28)",
    ],
    spineColor: "rgba(216, 180, 254, 0.38)",
  },
  {
    baseYRatio: 0.34,
    amplitude: 42,
    thickness: 115,
    freq1: 0.002,
    freq2: 0.0041,
    speed: -0.32,
    phase: 5.2,
    colors: [
      "rgba(34, 211, 238, 0.20)",
      "rgba(129, 140, 248, 0.24)",
      "rgba(192, 132, 252, 0.20)",
    ],
    spineColor: "rgba(125, 211, 252, 0.34)",
  },
];

const LIGHT_RIBBONS: RibbonSpec[] = [
  {
    baseYRatio: 0.42,
    amplitude: 56,
    thickness: 150,
    freq1: 0.0022,
    freq2: 0.0046,
    speed: 0.55,
    phase: 0.4,
    colors: [
      "rgba(99, 102, 241, 0.22)",
      "rgba(139, 92, 246, 0.18)",
      "rgba(14, 165, 233, 0.18)",
    ],
    spineColor: "rgba(79, 70, 229, 0.32)",
  },
  {
    baseYRatio: 0.56,
    amplitude: 68,
    thickness: 165,
    freq1: 0.0018,
    freq2: 0.0038,
    speed: -0.44,
    phase: 2.1,
    colors: [
      "rgba(6, 182, 212, 0.18)",
      "rgba(79, 70, 229, 0.20)",
      "rgba(217, 70, 239, 0.14)",
    ],
    spineColor: "rgba(2, 132, 199, 0.28)",
  },
  {
    baseYRatio: 0.66,
    amplitude: 46,
    thickness: 130,
    freq1: 0.0027,
    freq2: 0.0052,
    speed: 0.38,
    phase: 4.0,
    colors: [
      "rgba(147, 51, 234, 0.16)",
      "rgba(14, 165, 233, 0.16)",
      "rgba(99, 102, 241, 0.18)",
    ],
    spineColor: "rgba(126, 34, 206, 0.24)",
  },
];

function computeWaveY(
  ribbon: RibbonSpec,
  x: number,
  width: number,
  height: number,
  t: number,
  pointer: { x: number; y: number; strength: number }
): number {
  const baseY = height * ribbon.baseYRatio;
  const primary =
    Math.sin(x * ribbon.freq1 + t * ribbon.speed + ribbon.phase) *
    ribbon.amplitude;
  const secondary =
    Math.cos(x * ribbon.freq2 - t * ribbon.speed * 0.72 + ribbon.phase * 1.3) *
    (ribbon.amplitude * 0.45);
  const tilt = (x / Math.max(1, width) - 0.5) * -55;

  let pointerLift = 0;
  if (pointer.strength > 0.01) {
    const dx = x - pointer.x;
    const gaussian = Math.exp(-(dx * dx) / (2 * 180 * 180));
    const dir = baseY < pointer.y ? -1 : 1;
    pointerLift = gaussian * dir * 34 * pointer.strength;
  }

  return baseY + primary + secondary + tilt + pointerLift;
}

/**
 * Flowing 3D Liquid Aurora Ribbons canvas animation for the Home page:
 * soft volumetric multi-color silk waves + crisp iridescent liquid crests
 * that morph continuously and bend smoothly with cursor proximity.
 */
export function LandingAmbientMotion() {
  const prefersReduced = useReducedMotion();
  const glowCanvasRef = useRef<HTMLCanvasElement>(null);
  const silkCanvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (prefersReduced) return;
    const glowCanvas = glowCanvasRef.current;
    const silkCanvas = silkCanvasRef.current;
    if (!glowCanvas || !silkCanvas) return;

    const glowCtx = glowCanvas.getContext("2d");
    const silkCtx = silkCanvas.getContext("2d");
    if (!glowCtx || !silkCtx) return;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    let rafId = 0;
    let time = 0;

    const pointerTarget = { x: width * 0.5, y: height * 0.5, strength: 0 };
    const pointerSmooth = { x: width * 0.5, y: height * 0.5, strength: 0 };

    let isDark = document.documentElement.classList.contains("dark");
    const themeObserver = new MutationObserver(() => {
      isDark = document.documentElement.classList.contains("dark");
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });

    function resize() {
      if (!glowCanvas || !silkCanvas || !glowCtx || !silkCtx) return;
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);

      for (const [canvas, ctx] of [
        [glowCanvas, glowCtx],
        [silkCanvas, silkCtx],
      ] as const) {
        canvas.width = Math.floor(width * dpr);
        canvas.height = Math.floor(height * dpr);
        canvas.style.width = `${width}px`;
        canvas.style.height = `${height}px`;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    }

    resize();

    function handlePointerMove(e: PointerEvent) {
      pointerTarget.x = e.clientX;
      pointerTarget.y = e.clientY;
      pointerTarget.strength = 1;
    }

    function handlePointerLeave() {
      pointerTarget.strength = 0;
    }

    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    document.addEventListener("pointerleave", handlePointerLeave);

    function drawFrame() {
      if (!glowCtx || !silkCtx) return;

      if (!document.hidden) {
        time += 0.014;
        pointerSmooth.x += (pointerTarget.x - pointerSmooth.x) * 0.08;
        pointerSmooth.y += (pointerTarget.y - pointerSmooth.y) * 0.08;
        pointerSmooth.strength +=
          (pointerTarget.strength - pointerSmooth.strength) * 0.06;

        glowCtx.clearRect(0, 0, width, height);
        silkCtx.clearRect(0, 0, width, height);

        const ribbons = isDark ? DARK_RIBBONS : LIGHT_RIBBONS;
        const step = width < 640 ? 28 : 22;

        glowCtx.globalCompositeOperation = isDark ? "lighter" : "source-over";
        silkCtx.globalCompositeOperation = isDark ? "screen" : "source-over";

        for (const ribbon of ribbons) {
          const topPts: Array<{ x: number; y: number }> = [];
          const bottomPts: Array<{ x: number; y: number }> = [];

          for (let x = -step; x <= width + step * 2; x += step) {
            const centerY = computeWaveY(
              ribbon,
              x,
              width,
              height,
              time,
              pointerSmooth
            );
            const waveWidth =
              ribbon.thickness *
              (0.78 +
                0.28 *
                  Math.sin(x * 0.0024 + time * ribbon.speed * 1.15 + ribbon.phase));
            topPts.push({ x, y: centerY - waveWidth * 0.5 });
            bottomPts.push({ x, y: centerY + waveWidth * 0.5 });
          }

          // 1. Volumetric glowing liquid ribbon body (on blurred glow canvas)
          const grad = glowCtx.createLinearGradient(0, 0, width, 0);
          grad.addColorStop(0, "transparent");
          grad.addColorStop(0.15, ribbon.colors[0]);
          grad.addColorStop(0.5, ribbon.colors[1]);
          grad.addColorStop(0.85, ribbon.colors[2]);
          grad.addColorStop(1, "transparent");

          glowCtx.fillStyle = grad;
          glowCtx.beginPath();
          glowCtx.moveTo(topPts[0].x, topPts[0].y);
          for (let i = 1; i < topPts.length - 1; i += 1) {
            const mx = (topPts[i].x + topPts[i + 1].x) * 0.5;
            const my = (topPts[i].y + topPts[i + 1].y) * 0.5;
            glowCtx.quadraticCurveTo(topPts[i].x, topPts[i].y, mx, my);
          }
          const lastTop = topPts[topPts.length - 1];
          glowCtx.lineTo(lastTop.x, lastTop.y);

          const lastBot = bottomPts[bottomPts.length - 1];
          glowCtx.lineTo(lastBot.x, lastBot.y);
          for (let i = bottomPts.length - 2; i >= 1; i -= 1) {
            const mx = (bottomPts[i].x + bottomPts[i - 1].x) * 0.5;
            const my = (bottomPts[i].y + bottomPts[i - 1].y) * 0.5;
            glowCtx.quadraticCurveTo(bottomPts[i].x, bottomPts[i].y, mx, my);
          }
          glowCtx.closePath();
          glowCtx.fill();

          // 2. Crisp iridescent silk crest line (on foreground canvas)
          const spineGrad = silkCtx.createLinearGradient(0, 0, width, 0);
          spineGrad.addColorStop(0, "transparent");
          spineGrad.addColorStop(0.2, ribbon.spineColor);
          spineGrad.addColorStop(0.55, ribbon.colors[2]);
          spineGrad.addColorStop(0.82, ribbon.spineColor);
          spineGrad.addColorStop(1, "transparent");

          silkCtx.strokeStyle = spineGrad;
          silkCtx.lineWidth = 1.6;
          silkCtx.beginPath();
          silkCtx.moveTo(topPts[0].x, topPts[0].y);
          for (let i = 1; i < topPts.length - 1; i += 1) {
            const mx = (topPts[i].x + topPts[i + 1].x) * 0.5;
            const my = (topPts[i].y + topPts[i + 1].y) * 0.5;
            silkCtx.quadraticCurveTo(topPts[i].x, topPts[i].y, mx, my);
          }
          silkCtx.stroke();
        }
      }

      rafId = window.requestAnimationFrame(drawFrame);
    }

    rafId = window.requestAnimationFrame(drawFrame);

    return () => {
      window.cancelAnimationFrame(rafId);
      themeObserver.disconnect();
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", handlePointerMove);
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
      {/* Volumetric GPU-softened liquid aurora layer */}
      <canvas
        ref={glowCanvasRef}
        className="absolute inset-0 h-full w-full blur-[26px] saturate-150"
      />
      {/* Crisp specular silk ribbon crests */}
      <canvas
        ref={silkCanvasRef}
        className="absolute inset-0 h-full w-full opacity-75"
      />
    </div>
  );
}
