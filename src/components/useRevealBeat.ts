"use client";

// Holds the TV's reveal for a moment ("survey says…"). See src/lib/revealBeat.ts.
import { useEffect, useState } from "react";
import type { PublicGameState } from "@/lib/protocol";
import { BEAT_MS, type Beat, revealBeat } from "@/lib/revealBeat";

export function useRevealBeat(game: PublicGameState | null): Beat | null {
  const [prev, setPrev] = useState(game);
  const [beat, setBeat] = useState<Beat | null>(null);

  // Comparing with the previous state during render is React's recommended
  // way to react to a prop change (no extra render with stale data).
  if (game !== prev) {
    setPrev(game);
    if (game) {
      const next = revealBeat(prev, game);
      // A newer event (e.g. Undo) cancels a beat that is still running.
      if (next || (beat && game.lastEvent.seq !== beat.seq)) setBeat(next);
    }
  }

  useEffect(() => {
    if (!beat) return;
    const timer = setTimeout(() => setBeat(null), BEAT_MS);
    return () => clearTimeout(timer);
  }, [beat]);

  return beat;
}
