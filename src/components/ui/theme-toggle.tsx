"use client";

import { useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";
import { playUiTick } from "@/lib/ui-sound";
import { subscribeTheme, toggleTheme } from "@/lib/ui-theme";

function getServerSnapshot() {
  return "dark" as const;
}

function getClientSnapshot() {
  if (typeof document === "undefined") return "dark" as const;
  return document.documentElement.classList.contains("dark") ? "dark" : "light";
}

export function ThemeToggle({ className = "" }: { className?: string }) {
  const theme = useSyncExternalStore(
    subscribeTheme,
    getClientSnapshot,
    getServerSnapshot
  );

  return (
    <button
      type="button"
      onClick={() => {
        toggleTheme();
        playUiTick("tap");
      }}
      aria-label={
        theme === "dark" ? "Switch to light mode" : "Switch to dark mode"
      }
      title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
      className={`group inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-full border border-line bg-bg-elev/80 text-ink-muted backdrop-blur-md transition duration-200 hover:border-accent/40 hover:text-ink active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${className}`}
    >
      {theme === "dark" ? (
        <Sun className="h-4 w-4 transition-transform duration-300 group-hover:rotate-45" />
      ) : (
        <Moon className="h-4 w-4 transition-transform duration-300 group-hover:-rotate-12" />
      )}
    </button>
  );
}
