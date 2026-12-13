"use client";

// Helpers for running the board on a TV: a full-screen button, and keeping
// the screen awake so the TV or laptop doesn't dim in the middle of a round.
import { useEffect, useSyncExternalStore } from "react";

const subscribeFullscreen = (onChange: () => void) => {
  document.addEventListener("fullscreenchange", onChange);
  return () => document.removeEventListener("fullscreenchange", onChange);
};

export function FullscreenButton() {
  const isFull = useSyncExternalStore(subscribeFullscreen, () => document.fullscreenElement !== null, () => false);
  // Some browsers (e.g. Safari on iPhone) can't go full screen; hide the button there.
  const supported = useSyncExternalStore(subscribeFullscreen, () => document.fullscreenEnabled, () => false);
  if (!supported || isFull) return null;
  return (
    <button className="tv-button" onClick={() => document.documentElement.requestFullscreen().catch(() => {})}>
      ⛶ Full screen
    </button>
  );
}

/** Asks the browser to keep the screen on while the board is open (where supported). */
export function useWakeLock() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    const request = async () => {
      try {
        lock = (await navigator.wakeLock?.request("screen")) ?? null;
      } catch {
        // Not allowed right now (e.g. battery saver). The game works anyway.
      }
    };
    // The browser drops the lock when the tab is hidden, so ask again when it comes back.
    const onVisible = () => {
      if (document.visibilityState === "visible") request();
    };
    request();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      lock?.release().catch(() => {});
    };
  }, []);
}
