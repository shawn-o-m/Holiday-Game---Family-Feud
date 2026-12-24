// Decides when a player's selfie should pop up big on the TV: at the moment
// it becomes their turn.
import type { PublicPlayer, RoomState } from "./protocol";
import { BEAT_MS } from "./revealBeat";

/** After an answer or a strike, let everyone see it before the next face pops up. */
const AFTER_RESULT_MS = BEAT_MS + 1500;
const RIGHT_AWAY_MS = 200;

/** Whose turn the latest event started, and how long to wait before showing them. */
export function turnPhoto(state: RoomState): { player: PublicPlayer; delayMs: number } | null {
  const { game } = state;
  const event = game.lastEvent.type;
  const answered = event === "reveal" || event === "strike";
  let name: string | null = null;

  if (game.phase === "faceoff" && game.faceoff.turn && (answered || event === "buzz")) {
    name = game.faceoffPlayers[game.faceoff.turn];
  } else if (game.phase === "play" && (answered || event === "control")) {
    name = game.upNext;
  } else if (game.phase === "fastRound" && game.fast?.stage === "ready" && event === "fastPlayer") {
    name = game.fast.players[game.fast.turn];
  }

  const player = state.players.find((p) => p.name === name);
  return player ? { player, delayMs: answered ? AFTER_RESULT_MS : RIGHT_AWAY_MS } : null;
}
