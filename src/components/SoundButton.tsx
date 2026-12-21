"use client";

// The 🔊 button on the TV board. Browsers only allow sound after a tap, so
// the board starts muted and this button turns sound on.
import { useEffect, useSyncExternalStore } from "react";
import {
  disableSound,
  enableSound,
  isSoundBlocked,
  isSoundEnabled,
  soundWasEnabled,
  subscribeSound,
} from "@/lib/sound";

export function useSoundEnabled(): boolean {
  return useSyncExternalStore(subscribeSound, isSoundEnabled, () => false);
}

/** True when sound is on but the browser has paused it (see isSoundBlocked). */
export function useSoundBlocked(): boolean {
  return useSyncExternalStore(subscribeSound, isSoundBlocked, () => false);
}

export function SoundButton() {
  const on = useSoundEnabled();

  // If sound was on last time, turn it back on at the first tap anywhere.
  useEffect(() => {
    if (on || !soundWasEnabled()) return;
    const resume = () => enableSound();
    window.addEventListener("pointerdown", resume, { once: true });
    return () => window.removeEventListener("pointerdown", resume);
  }, [on]);

  return (
    <button
      className={`sound-button ${on ? "on" : ""}`}
      onClick={() => (on ? disableSound() : enableSound())}
      aria-pressed={on}
    >
      {on ? "🔊 Sound on" : "🔇 Tap for sound"}
    </button>
  );
}
