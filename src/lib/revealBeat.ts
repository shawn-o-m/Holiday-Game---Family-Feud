// The "survey says…" pause on the TV. When the host taps an answer (or a
// strike), the TV waits a moment before flipping the answer or showing the X,
// like a game show building suspense. The host's screen doesn't wait.
import type { PublicGameState } from "./protocol";

/** How long the TV holds before the reveal, in milliseconds. */
export const BEAT_MS = 1200;

export type Beat = { seq: number; kind: "reveal"; index: number } | { seq: number; kind: "strike" };

/** Decide whether the change from `prev` to `next` deserves a suspense beat. */
export function revealBeat(prev: PublicGameState | null, next: PublicGameState): Beat | null {
  if (!prev || next.lastEvent.seq === prev.lastEvent.seq) return null;
  const seq = next.lastEvent.seq;
  // Only build suspense while a round is being played, not when the host
  // shows the leftover answers after the round, and not on a new question.
  const playing = prev.phase === "faceoff" || prev.phase === "play" || prev.phase === "steal";
  if (!playing || prev.round !== next.round || prev.prompt !== next.prompt) return null;

  if (next.lastEvent.type === "strike") return { seq, kind: "strike" };
  if (next.lastEvent.type === "reveal" || next.lastEvent.type === "award") {
    const flipped = next.slots.flatMap((slot, i) => (slot && !prev.slots[i] ? [i] : []));
    if (flipped.length === 1) return { seq, kind: "reveal", index: flipped[0] };
  }
  return null;
}
