"use client";

import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "motion/react";

export type RobotMascotMood =
  | "idle"
  | "typing-text"
  | "typing-password"
  | "peeking"
  | "hover-submit"
  | "loading"
  | "error"
  | "success";

interface AuthRobotMascotProps {
  /** Tracks cursor/pointer across the surrounding split auth card. */
  containerRef: React.RefObject<HTMLElement | null>;
  mood: RobotMascotMood;
}

/**
 * Interactive dark showcase panel featuring a glowing white robot mascot
 * whose head and expressive visor eyes smoothly track the pointer and react
 * to password privacy, peeks, hover, loading, and validation errors.
 */
export function AuthRobotMascot({
  containerRef,
  mood,
}: AuthRobotMascotProps) {
  const prefersReduced = useReducedMotion();
  const stageRef = useRef<HTMLDivElement>(null);

  const targetRef = useRef({ x: 0.18, y: -0.05 });
  const currentRef = useRef({ x: 0.18, y: -0.05 });
  const [look, setLook] = useState({ x: 0.18, y: -0.05 });
  const [winkLeft, setWinkLeft] = useState(false);
  const [blinking, setBlinking] = useState(false);

  // Smooth spring/lerp pointer tracking across the entire auth card
  useEffect(() => {
    if (prefersReduced) return;

    let rafId = 0;
    const onPointerMove = (e: PointerEvent) => {
      const box =
        containerRef.current?.getBoundingClientRect() ??
        stageRef.current?.getBoundingClientRect();
      if (!box || box.width === 0 || box.height === 0) return;

      // Center relative to the robot chest/head inside the left panel
      const stageBox = stageRef.current?.getBoundingClientRect() ?? box;
      const originX = stageBox.left + stageBox.width * 0.5;
      const originY = stageBox.top + stageBox.height * 0.48;

      const normX = Math.max(
        -1,
        Math.min(1, (e.clientX - originX) / (box.width * 0.55))
      );
      const normY = Math.max(
        -1,
        Math.min(1, (e.clientY - originY) / (box.height * 0.52))
      );

      targetRef.current = { x: normX, y: normY };
    };

    const onPointerLeave = () => {
      targetRef.current = { x: 0.12, y: 0 };
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("pointerleave", onPointerLeave);

    const tick = () => {
      const ease = 0.12;
      const nextX =
        currentRef.current.x + (targetRef.current.x - currentRef.current.x) * ease;
      const nextY =
        currentRef.current.y + (targetRef.current.y - currentRef.current.y) * ease;

      if (
        Math.abs(nextX - currentRef.current.x) > 0.0015 ||
        Math.abs(nextY - currentRef.current.y) > 0.0015
      ) {
        currentRef.current = { x: nextX, y: nextY };
        setLook({ x: nextX, y: nextY });
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerleave", onPointerLeave);
      window.cancelAnimationFrame(rafId);
    };
  }, [containerRef, prefersReduced]);

  // Override gaze target cleanly based on form state
  useEffect(() => {
    if (prefersReduced) return;
    if (mood === "hover-submit") {
      targetRef.current = { x: 0.68, y: 0.52 };
    } else if (mood === "typing-password") {
      targetRef.current = { x: -0.45, y: -0.35 };
    } else if (mood === "peeking") {
      targetRef.current = { x: 0.62, y: 0.08 };
    } else if (mood === "typing-text") {
      targetRef.current = { x: 0.55, y: -0.08 };
    }
  }, [mood, prefersReduced]);

  // Natural idle blinks & playful left-eye ring/X wink like the showcase
  useEffect(() => {
    if (prefersReduced) return;
    const blinkInterval = window.setInterval(() => {
      setBlinking(true);
      window.setTimeout(() => setBlinking(false), 150);
    }, 4200);

    const winkInterval = window.setInterval(() => {
      setWinkLeft((prev) => {
        if (!prev) {
          window.setTimeout(() => setWinkLeft(false), 1400);
          return true;
        }
        return false;
      });
    }, 6400);

    return () => {
      window.clearInterval(blinkInterval);
      window.clearInterval(winkInterval);
    };
  }, [prefersReduced]);

  const effectiveLook = prefersReduced ? { x: 0, y: 0 } : look;
  const isPrivacy = mood === "typing-password";
  const isPeeking = mood === "peeking";
  const isError = mood === "error";
  const isSuccess = mood === "success";
  const isLoading = mood === "loading";

  const headShiftX = effectiveLook.x * 13;
  const headShiftY = effectiveLook.y * 9;
  const rotateY = effectiveLook.x * 16;
  const rotateX = -effectiveLook.y * 12;

  const faceShiftX = effectiveLook.x * 11;
  const faceShiftY = effectiveLook.y * 7;

  return (
    <div
      ref={stageRef}
      aria-hidden="true"
      onClick={() => setWinkLeft((prev) => !prev)}
      onMouseEnter={() => setWinkLeft(true)}
      onMouseLeave={() => setWinkLeft(false)}
      className="relative flex min-h-[250px] w-full cursor-pointer items-center justify-center overflow-hidden bg-[#000000] px-6 py-10 md:min-h-[540px]"
    >
      {/* Subtle monochrome halo behind the glowing bot */}
      <div
        className="pointer-events-none absolute inset-0 transition-transform duration-300 ease-out"
        style={{
          background:
            "radial-gradient(circle at 50% 48%, rgba(255,255,255,0.14) 0%, rgba(255,255,255,0.04) 28%, rgba(0,0,0,0) 64%)",
          transform: `translate3d(${headShiftX * 0.5}px, ${headShiftY * 0.5}px, 0)`,
        }}
      />

      {/* Interactive 3D-tilting Robot Container */}
      <div
        className={`relative select-none transition-transform duration-150 ease-out ${
          isError ? "animate-[pulse_0.35s_ease-in-out_2]" : ""
        }`}
        style={{
          perspective: "720px",
          transform: `translate3d(${headShiftX}px, ${headShiftY}px, 0) rotateX(${rotateX}deg) rotateY(${rotateY}deg)`,
          transformStyle: "preserve-3d",
        }}
      >
        <svg
          viewBox="-115 -115 230 215"
          className="h-40 w-44 overflow-visible sm:h-48 sm:w-52 md:h-56 md:w-60"
          style={{
            filter:
              "drop-shadow(0 0 18px rgba(255,255,255,0.52)) drop-shadow(0 0 42px rgba(255,255,255,0.18))",
          }}
        >
          {/* Top-left zigzag antenna with glowing tip */}
          <g
            transform={`translate(${effectiveLook.x * 4}, ${effectiveLook.y * 2})`}
          >
            <path
              d="M -28 -52 L -36 -66 L -22 -74 L -31 -88"
              fill="none"
              stroke="#ffffff"
              strokeWidth="6.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle
              cx="-31"
              cy="-91"
              r={isLoading ? 7.5 : 5.5}
              fill="#ffffff"
              className={isLoading ? "animate-pulse" : ""}
            />
          </g>

          {/* Left & Right Ear Capsules */}
          <rect
            x="-86"
            y="-20"
            width="14"
            height="42"
            rx="7"
            fill="#ffffff"
          />
          <rect
            x="72"
            y="-20"
            width="14"
            height="42"
            rx="7"
            fill="#ffffff"
          />

          {/* Main Outer Glowing White Head Shell */}
          <rect
            x="-74"
            y="-52"
            width="148"
            height="104"
            rx="34"
            fill="#ffffff"
          />

          {/* Inner Pure-Black Visor Screen */}
          <rect
            x="-58"
            y="-36"
            width="116"
            height="72"
            rx="22"
            fill="#020202"
            transform={`translate(${faceShiftX * 0.35}, ${faceShiftY * 0.35})`}
          />

          {/* Expressive Eyes Layer (follows pointer smoothly inside visor) */}
          <g transform={`translate(${faceShiftX}, ${faceShiftY})`}>
            {/* LEFT EYE */}
            {isError ? (
              <g
                stroke="#ffffff"
                strokeWidth="6.5"
                strokeLinecap="round"
                transform="translate(-22, 0)"
              >
                <line x1="-10" y1="-10" x2="10" y2="10" />
                <line x1="10" y1="-10" x2="-10" y2="10" />
              </g>
            ) : isPrivacy || blinking ? (
              <rect
                x="-34"
                y="-3.5"
                width="24"
                height="7"
                rx="3.5"
                fill="#ffffff"
              />
            ) : isPeeking ? (
              <circle cx="-22" cy="0" r="11" fill="#ffffff" />
            ) : winkLeft ? (
              /* Iconic video X-wink/ring eye */
              <g transform="translate(-22, 0)">
                <rect
                  x="-13"
                  y="-13"
                  width="26"
                  height="26"
                  rx="9"
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth="5"
                />
                <path
                  d="M -5 -5 L 5 5 M 5 -5 L -5 5"
                  stroke="#ffffff"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                />
              </g>
            ) : isSuccess ? (
              <path
                d="M -33 3 Q -22 -12 -11 3"
                fill="none"
                stroke="#ffffff"
                strokeWidth="6.5"
                strokeLinecap="round"
              />
            ) : (
              <rect
                x="-33"
                y="-11"
                width="22"
                height="22"
                rx="8"
                fill="#ffffff"
              />
            )}

            {/* RIGHT EYE */}
            {isError ? (
              <g
                stroke="#ffffff"
                strokeWidth="6.5"
                strokeLinecap="round"
                transform="translate(22, 0)"
              >
                <line x1="-10" y1="-10" x2="10" y2="10" />
                <line x1="10" y1="-10" x2="-10" y2="10" />
              </g>
            ) : isPrivacy || isPeeking || blinking ? (
              <rect
                x="10"
                y="-3.5"
                width="24"
                height="7"
                rx="3.5"
                fill="#ffffff"
              />
            ) : isSuccess ? (
              <path
                d="M 11 3 Q 22 -12 33 3"
                fill="none"
                stroke="#ffffff"
                strokeWidth="6.5"
                strokeLinecap="round"
              />
            ) : winkLeft ? (
              <rect
                x="11"
                y="-4.5"
                width="23"
                height="9"
                rx="4.5"
                fill="#ffffff"
              />
            ) : (
              <rect
                x="11"
                y="-11"
                width="22"
                height="22"
                rx="8"
                fill="#ffffff"
              />
            )}
          </g>
        </svg>
      </div>
    </div>
  );
}
