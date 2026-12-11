"use client";

import { useSyncExternalStore } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { isSoundEnabled, playUiTick, setSoundEnabled } from "@/lib/ui-sound";

const SOUND_CHANGE_EVENT = "studenthub:sound-change";

function subscribeSound(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => callback();
  window.addEventListener(SOUND_CHANGE_EVENT, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(SOUND_CHANGE_EVENT, handler);
    window.removeEventListener("storage", handler);
  };
}

export function SoundToggle({ className = "" }: { className?: string }) {
  const enabled = useSyncExternalStore(
    subscribeSound,
    isSoundEnabled,
    () => false
  );

  return (
    <button
      type="button"
      onClick={() => {
        const next = !enabled;
        setSoundEnabled(next);
        window.dispatchEvent(new Event(SOUND_CHANGE_EVENT));
        if (next) {
          playUiTick("select");
        }
      }}
      aria-label={enabled ? "Mute UI sounds" : "Enable tactile UI sounds"}
      title={enabled ? "Tactile sound on" : "Tactile sound off"}
      className={`inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-full border border-line bg-bg-elev/80 text-ink-muted backdrop-blur-md transition duration-200 hover:border-accent/40 hover:text-ink active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${className}`}
    >
      {enabled ? (
        <Volume2 className="h-4 w-4 text-accent" />
      ) : (
        <VolumeX className="h-4 w-4" />
      )}
    </button>
  );
}
