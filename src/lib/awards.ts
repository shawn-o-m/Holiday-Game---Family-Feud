// The awards ceremony after the final scores: best answer, biggest steal and
// funniest miss, with the winners' selfies big on the TV.
//
// While the game runs, we note who gave each answer and each miss. Answers are
// spoken out loud, so the game can't tell what a wrong one was. Instead, the
// family decides which miss was funniest by tapping "Ha ha!" on their phones.
//
// Like game.ts, these are plain functions with no screens or networking.
import { otherTeam, type GameState } from "./game";
import type { TeamId } from "./protocol";

export const AWARD_KINDS = ["bestAnswer", "biggestSteal", "funniestMiss"] as const;
export type AwardKind = (typeof AWARD_KINDS)[number];

export const AWARD_TITLES: Record<AwardKind, string> = {
  bestAnswer: "Best answer",
  biggestSteal: "Biggest steal",
  funniestMiss: "Funniest miss",
};

/** The TV shows the award's name first, and the winner this much later. */
export const AWARD_REVEAL_MS = 2200;
/** Only the latest misses are kept, so a game can't fill up the server's memory. */
export const MAX_MISSES = 40;

/** Something worth an award. `playerId` is null when the whole team answered together (a steal). */
export type Moment = { team: TeamId; playerId: string | null; prompt: string } & (
  | { kind: "answer"; text: string; points: number }
  | { kind: "steal"; points: number }
  | { kind: "miss"; /** Ids of the players who laughed at it. */ laughs: string[] }
);

/** The award on the TV right now. */
export interface ShownAward {
  kind: AwardKind;
  moment: Moment;
}

/** An award as every screen sees it. */
export interface PublicAward {
  kind: AwardKind;
  /** Whose selfies to show: one player, or the whole team for a steal. */
  playerIds: string[];
  winner: string;
  team: TeamId;
  prompt: string;
  /** The best answer itself, or null for the other awards. */
  answer: string | null;
  /** Best answer: its points. Biggest steal: the points it won. */
  points: number | null;
  /** Funniest miss: how many players laughed. */
  laughs: number;
}

/** The ceremony as every screen sees it. */
export interface PublicAwards {
  /** On the TV now, or null for the final scores. */
  current: PublicAward | null;
  /** Awards that haven't been given yet, in order. */
  left: AwardKind[];
}

/**
 * What the latest action adds to the game's moments. `answering` is the player
 * whose turn it was, or null if nobody in particular was up.
 */
export function addMoment(
  before: GameState,
  after: GameState,
  answering: { id: string; team: TeamId } | null,
): Moment[] {
  const { moments } = after;
  const event = after.lastEvent.type;
  if (event === "skip") {
    // The skipped question didn't count, so its answers can't win. Its misses are still funny.
    return moments.filter((m) => m.kind === "miss" || m.prompt !== before.question?.prompt);
  }
  if (!before.question) return moments;
  const prompt = before.question.prompt;

  if (before.phase === "steal") {
    const team = otherTeam(before.controllingTeam!);
    if (after.phase !== "roundOver" || !after.roundResult) return moments;
    return after.roundResult.stolen
      ? [...moments, { kind: "steal", team, playerId: null, prompt, points: after.roundResult.points }]
      : addMiss(moments, { kind: "miss", team, playerId: null, prompt, laughs: [] });
  }
  if ((before.phase !== "faceoff" && before.phase !== "play") || !answering) return moments;
  const base = { team: answering.team, playerId: answering.id, prompt };
  const revealed = after.revealed.findIndex((shown, i) => shown && !before.revealed[i]);
  if (revealed >= 0) {
    const { text, points } = before.question.answers[revealed];
    return [...moments, { ...base, kind: "answer", text, points }];
  }
  return event === "strike" ? addMiss(moments, { ...base, kind: "miss", laughs: [] }) : moments;
}

function addMiss(moments: Moment[], miss: Moment): Moment[] {
  const misses = moments.filter((m) => m.kind === "miss");
  const oldest = misses.length >= MAX_MISSES ? misses[0] : null;
  return [...moments.filter((m) => m !== oldest), miss];
}

/**
 * A player laughed. It counts for the latest miss, until the next answer or
 * the next question. Each player counts once per miss.
 */
export function addLaugh(state: GameState, playerId: string): void {
  const latest = state.moments.at(-1);
  if (latest?.kind !== "miss" || latest.prompt !== state.question?.prompt) return;
  if (!latest.laughs.includes(playerId)) latest.laughs.push(playerId);
}

/** The biggest item by `size`. On a tie, whoever did it first wins. */
function biggest<T>(items: T[], size: (item: T) => number): T | null {
  return items.reduce<T | null>((best, item) => (best === null || size(item) > size(best) ? item : best), null);
}

/** The winning moment for an award, or null if nobody earned it. */
export function winningMoment(moments: Moment[], kind: AwardKind): Moment | null {
  if (kind === "bestAnswer") return biggest(moments.filter((m) => m.kind === "answer"), (m) => m.points);
  if (kind === "biggestSteal") return biggest(moments.filter((m) => m.kind === "steal"), (m) => m.points);
  const misses = moments.filter((m) => m.kind === "miss");
  if (misses.some((m) => m.laughs.length > 0)) return biggest(misses, (m) => m.laughs.length);
  // Nobody tapped "Ha ha!" all game: it goes to the player who missed the most.
  return biggest(misses, (m) => (m.playerId ? misses.filter((x) => x.playerId === m.playerId).length : 0));
}

/** Awards somebody earned this game that haven't been given yet, in ceremony order. */
export function awardsLeft(state: GameState): AwardKind[] {
  return AWARD_KINDS.filter((kind) => !state.awardsGiven.includes(kind) && winningMoment(state.moments, kind) !== null);
}
