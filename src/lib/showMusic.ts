// Which music the TV should be playing right now. A plain function so it's
// easy to test; useBoardSounds turns the answer into sound.
//
// The intro music isn't here: it's a one-off that starts with round 1.
import type { PublicGameState } from "./protocol";

export type MusicChoice = { kind: "hostIntro" } | { kind: "walkOn" } | { kind: "theme" } | { kind: "winner" } | { kind: "clock"; endsAt: number } | null;

/** Before round 1, `opening` says whether the host's recorded welcome or a player's walk-on is happening. */
export function musicFor(game: PublicGameState, opening: "welcome" | "walkOn" | null = null): MusicChoice {
  if (game.phase === "lobby" && opening === "walkOn") return { kind: "walkOn" };
  if (game.phase === "lobby" && opening === "welcome") return { kind: "hostIntro" };
  if (game.phase === "lobby") return { kind: "theme" };
  if (game.phase === "gameOver") return { kind: "winner" };
  // The steal huddle gets the ticking clock too.
  if (game.phase === "steal" && game.stealEndsAt) return { kind: "clock", endsAt: game.stealEndsAt };
  if (game.phase === "fastRound" && game.fast?.stage === "answering" && game.fast.clockEndsAt) {
    return { kind: "clock", endsAt: game.fast.clockEndsAt };
  }
  return null;
}
