// The automatic host: when nobody is hosting, this decides what happens next
// and when. It only makes the host's moves (strike when time runs out, show
// the leftover answers, next round...); the rules stay in game.ts.
//
// Like game.ts, these are plain functions with no screens or networking. The
// server asks a few times a second whether the next step is due.
import { FAST_QUESTIONS } from "./fastRound";
import { otherTeam, STEAL_SECONDS, type GameAction, type GameState } from "./game";
import type { PublicAuto, PublicGameState, PublicPlayer, TeamId } from "./protocol";
import { awardsLeft } from "./awards";

type Player = Pick<PublicPlayer, "id" | "name" | "team" | "connected">;

/** Time for "Survey says…" and the announcer before the next player's clock starts. */
const LEAD_MS = 3500;
/** To start answering while your team is playing. */
export const PLAY_SECONDS = 15;
/** The face-off uses the host's setting. If that's off, someone still has to move things along. */
const FACEOFF_FALLBACK_SECONDS = 30;
/** After the huddle, the captain has this long to start answering. */
const AFTER_HUDDLE_SECONDS = 8;
/** Once someone starts talking, they get this long to finish, even past the clock. */
export const TALKING_MS = 17_000;
/** Talking to a phone is slower than talking to a host, so the Fast Round clock is longer. */
export const FAST_EXTRA_SECONDS = 15;

const PLAY_OR_PASS_MS = 15_000;
const FIRST_LEFTOVER_MS = 5000;
const NEXT_LEFTOVER_MS = 1800;
const NEXT_ROUND_MS = 5000;
const FINAL_SCORES_MS = 12_000;
const AWARD_MS = 9000;
const BEFORE_FAST_ROUND_MS = 10_000;
const FAST_PLAYER_MS = 20_000;
const FAST_READY_MS = 30_000;
const FAST_REVEAL_MS = 3000;
const FAST_COVER_MS = 5000;

const roster = (players: Player[], team: TeamId) => players.filter((p) => p.team === team);

/** The player with this name, or their connected teammates if their phone dropped out. */
function phonesFor(players: Player[], team: TeamId, name: string | null): string[] {
  const player = roster(players, team).find((p) => p.name === name);
  if (player?.connected) return [player.id];
  return roster(players, team).filter((p) => p.connected).map((p) => p.id);
}

/** Whose phones may give the answer right now. */
export function speakers(pub: PublicGameState, players: Player[]): string[] {
  switch (pub.phase) {
    case "faceoff":
      return pub.faceoff.turn ? phonesFor(players, pub.faceoff.turn, pub.faceoffPlayers[pub.faceoff.turn]) : [];
    case "play":
      return phonesFor(players, pub.controllingTeam!, pub.upNext);
    case "steal": {
      // Like on the show, one captain speaks for the family: this round's face-off player.
      const thieves = otherTeam(pub.controllingTeam!);
      return phonesFor(players, thieves, pub.faceoffPlayers[thieves]);
    }
    case "fastRound": {
      const f = pub.fast!;
      return f.stage === "answering" ? phonesFor(players, f.team, f.players[f.turn]) : [];
    }
    default:
      return [];
  }
}

/** What players decide on their phones now, if anything. */
export function deciding(pub: PublicGameState, players: Player[]): PublicAuto["deciding"] {
  if (pub.phase === "faceoff" && pub.faceoff.winner && !pub.suddenDeath) {
    const team = pub.faceoff.winner;
    return { kind: "playOrPass", playerIds: phonesFor(players, team, pub.faceoffPlayers[team]) };
  }
  if (pub.phase === "fastRound") {
    const f = pub.fast!;
    if (f.stage === "pickPlayer") {
      const ready = roster(players, f.team).filter((p) => p.connected && !(f.turn === 1 && p.name === f.players[0]));
      return { kind: "fastPlayer", playerIds: ready.map((p) => p.id) };
    }
    if (f.stage === "ready") return { kind: "fastStart", playerIds: phonesFor(players, f.team, f.players[f.turn]) };
  }
  return null;
}

/** When the speaker has to start answering by, or null if nobody is up. `turnAt` is when the last thing happened. */
export function answerBy(game: GameState, turnAt: number): number | null {
  if (game.phase === "faceoff" && game.faceoff.turn) {
    const seconds = game.faceoffSeconds || FACEOFF_FALLBACK_SECONDS;
    // Whoever buzzed is ready to go. The other player has to hear the first answer.
    return turnAt + (game.lastEvent.type === "buzz" ? 0 : LEAD_MS) + seconds * 1000;
  }
  if (game.phase === "play") return turnAt + LEAD_MS + PLAY_SECONDS * 1000;
  if (game.phase === "steal") return turnAt + LEAD_MS + (STEAL_SECONDS + AFTER_HUDDLE_SECONDS) * 1000;
  return null;
}

export interface AutoStep {
  /** When to do it (server time, ms). */
  at: number;
  action: GameAction;
}

/** The host's next move, or null when it's up to the players (or the game is over). */
export function nextStep(
  game: GameState,
  pub: PublicGameState,
  players: Player[],
  turnAt: number,
  /** When the speaker last started talking this turn, or null. */
  talkingSince: number | null,
): AutoStep | null {
  // Everyone has gone home: don't play on without them.
  if (!players.some((p) => p.connected)) return null;
  const step = (wait: number, action: GameAction): AutoStep => ({ at: turnAt + wait, action });

  switch (game.phase) {
    case "faceoff":
      if (game.faceoff.winner) return step(PLAY_OR_PASS_MS, { type: "playOrPass", choice: "play" });
      if (!game.faceoff.turn) return null; // waiting for a buzz
      break;

    case "roundOver": {
      const hidden = game.revealed.lastIndexOf(false);
      const justEnded = game.lastEvent.type !== "reveal";
      if (hidden >= 0) return step(justEnded ? FIRST_LEFTOVER_MS : NEXT_LEFTOVER_MS, { type: "reveal", index: hidden });
      return step(NEXT_ROUND_MS, { type: "nextRound" });
    }

    case "gameOver": {
      const [award] = awardsLeft(game);
      if (award) return step(game.award ? AWARD_MS : FINAL_SCORES_MS, { type: "giveAward", award });
      if (game.award) return step(AWARD_MS, { type: "closeAwards" });
      // The Fast Round needs a winner, two of their players and enough questions.
      const canPlay = pub.winner !== null && roster(players, pub.winner).filter((p) => p.connected).length >= 2;
      if (!canPlay || game.upcoming.length < FAST_QUESTIONS) return null;
      return step(game.awardsGiven.length ? BEFORE_FAST_ROUND_MS : FINAL_SCORES_MS, { type: "startFastRound" });
    }

    case "fastRound": {
      const f = game.fast!;
      if (f.stage === "pickPlayer") {
        const id = deciding(pub, players)?.playerIds[0];
        const name = players.find((p) => p.id === id)?.name;
        return name ? step(FAST_PLAYER_MS, { type: "fastPickPlayer", name }) : null;
      }
      if (f.stage === "ready") {
        return step(FAST_READY_MS, { type: "fastStartClock", now: turnAt + FAST_READY_MS, extraSeconds: FAST_EXTRA_SECONDS });
      }
      // A second's grace, for an answer that's still on its way.
      if (f.stage === "answering") return { at: f.clockEndsAt! + 1000, action: { type: "fastTimeUp" } };
      if (f.stage === "reveal") {
        return step(f.turn === 0 && f.shown === FAST_QUESTIONS ? FAST_COVER_MS : FAST_REVEAL_MS, { type: "fastRevealNext" });
      }
      return null;
    }
  }

  // Someone is up: a strike if they don't answer in time.
  const by = answerBy(game, turnAt);
  if (by === null) return null;
  const at = talkingSince === null ? by : Math.max(by, talkingSince + TALKING_MS);
  return { at, action: { type: "strike", at } };
}
