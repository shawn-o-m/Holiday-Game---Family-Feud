// Which music the TV should be playing right now. A plain function so it's
// easy to test; useBoardSounds turns the answer into sound.
//
// The intro music isn't here: it's a one-off that starts with round 1.
import type { PublicGameState } from "./protocol";

export type MusicChoice = { kind: "hostIntro" } | { kind: "theme" } | { kind: "winner" } | { kind: "clock"; endsAt: number } | null;

/** `welcoming`: the host's recorded welcome is playing before round 1. */
export function musicFor(game: PublicGameState, welcoming = false): MusicChoice {
  if (game.phase === "lobby" && welcoming) return { kind: "hostIntro" };
  if (game.phase === "lobby") return { kind: "theme" };
  if (game.phase === "gameOver") return { kind: "winner" };
  // The steal huddle gets the ticking clock too.
  if (game.phase === "steal" && game.stealEndsAt) return { kind: "clock", endsAt: game.stealEndsAt };
  if (game.phase === "fastRound" && game.fast?.stage === "answering" && game.fast.clockEndsAt) {
    return { kind: "clock", endsAt: game.fast.clockEndsAt };
  }
  return null;
}
