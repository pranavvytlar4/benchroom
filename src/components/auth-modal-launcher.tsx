"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { LogIn, UserPlus } from "lucide-react";
import { AuthLoginPanel } from "@/components/auth-login-panel";
import { MagneticHover } from "@/components/ui/tactile-button";

interface AuthModalLauncherProps {
  googleReady: boolean;
  passwordReady: boolean;
  googleRedirectTo?: string;
  passwordRedirectTo?: string;
  defaultOpenMode?: "signin" | "register" | null;
}

const emptySubscribe = () => () => {};

function useIsHydrated(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
}

/**
 * Renders the home page Sign In and Sign Up CTA buttons and opens the
 * interactive split-screen robot auth modal on click.
 */
export function AuthModalLauncher({
  googleReady,
  passwordReady,
  googleRedirectTo = "/",
  passwordRedirectTo = "/dashboard",
  defaultOpenMode = null,
}: AuthModalLauncherProps) {
  const prefersReduced = useReducedMotion();
  const hydrated = useIsHydrated();
  const [openMode, setOpenMode] = useState<"signin" | "register" | null>(
    defaultOpenMode
  );

  useEffect(() => {
    if (!openMode) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpenMode(null);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [openMode]);

  const modalNode = (
    <AnimatePresence>
      {openMode && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label={openMode === "signin" ? "Sign In" : "Sign Up"}
          initial={prefersReduced ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={prefersReduced ? { opacity: 0 } : { opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={() => setOpenMode(null)}
          className="fixed inset-0 z-[120] flex items-center justify-center overflow-y-auto bg-black/75 p-4 backdrop-blur-md"
        >
          <motion.div
            initial={
              prefersReduced ? false : { opacity: 0, scale: 0.96, y: 12 }
            }
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 8 }}
            transition={{
              type: "spring",
              stiffness: 360,
              damping: 30,
            }}
            onClick={(e) => e.stopPropagation()}
            className="my-auto w-full max-w-[900px]"
          >
            <AuthLoginPanel
              key={openMode}
              googleReady={googleReady}
              passwordReady={passwordReady}
              googleRedirectTo={googleRedirectTo}
              passwordRedirectTo={passwordRedirectTo}
              initialMode={openMode}
              onClose={() => setOpenMode(null)}
            />
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  return (
    <>
      <div className="flex flex-wrap items-center justify-center gap-3.5 md:justify-start">
        <MagneticHover sound="tap" strength={0.14}>
          <button
            type="button"
            onClick={() => setOpenMode("signin")}
            className="group relative inline-flex min-h-[50px] items-center justify-center gap-2.5 overflow-hidden rounded-full bg-accent px-8 py-3 text-sm font-semibold text-accent-ink shadow-[0_14px_34px_-10px_var(--glow)] transition duration-200 hover:-translate-y-0.5 hover:brightness-110 active:translate-y-0 active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/25 to-transparent transition-transform duration-700 group-hover:translate-x-full"
            />
            <LogIn className="relative h-4 w-4 shrink-0" />
            <span className="relative">Sign In</span>
          </button>
        </MagneticHover>

        <MagneticHover sound="tap" strength={0.14}>
          <button
            type="button"
            onClick={() => setOpenMode("register")}
            className="group relative inline-flex min-h-[50px] items-center justify-center gap-2.5 overflow-hidden rounded-full border border-line bg-bg-elev/90 px-8 py-3 text-sm font-semibold text-ink shadow-sm transition duration-200 hover:-translate-y-0.5 hover:border-line-strong hover:bg-bg-subtle active:translate-y-0 active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <UserPlus className="relative h-4 w-4 shrink-0" />
            <span className="relative">Sign Up</span>
          </button>
        </MagneticHover>
      </div>

      {hydrated ? createPortal(modalNode, document.body) : null}
    </>
  );
}
