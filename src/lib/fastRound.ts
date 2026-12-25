// The Fast Round: our bonus game after the main game.
//
// Two players from the winning team answer the same 5 survey questions
// against the clock. Player 1 has 20 seconds; player 2 has 25 seconds and
// can't repeat an answer player 1 gave. Their points add up, and reaching
// 200 wins the bonus.
//
// Like game.ts, these are plain functions with no screens or networking.
//
//   pickPlayer → ready → answering → reveal → (player 2) pickPlayer … → done
import type { Result, TeamId } from "./protocol";
import type { Question } from "./questions";

export const FAST_QUESTIONS = 5;
export const FAST_TARGET = 200;
export const FAST_SECONDS = [20, 25] as const;

export type FastStage = "pickPlayer" | "ready" | "answering" | "reveal" | "done";

export interface FastRound {
  team: TeamId;
  questions: Question[];
  /** 0 for player 1, 1 for player 2. */
  turn: 0 | 1;
  players: [string | null, string | null];
  /** answers[player][question]: the matching survey answer's index, or null for no match / no time / not yet. */
  answers: [(number | null)[], (number | null)[]];
  /**
   * The current player's questions still to answer, in order: the first is
   * being asked now. Passing moves it to the back, so the player can come
   * back to it if there's time, like on the show.
   */
  pending: number[];
  stage: FastStage;
  /** When the clock runs out, in milliseconds since 1970 (server time). */
  clockEndsAt: number | null;
  /** How many of the current player's answers are showing on the TV. */
  shown: number;
}

export type FastAction =
  | { type: "fastPickPlayer"; name: string }
  | { type: "fastStartClock"; now: number; extraSeconds?: number }
  | { type: "fastAnswer"; index: number | null }
  | { type: "fastDuplicate" }
  | { type: "fastPass" }
  | { type: "fastTimeUp" }
  | { type: "fastRevealNext" };

export type FastEvent = "fastPlayer" | "fastClock" | "fastAnswer" | "fastPass" | "fastDuplicate" | "fastTimeUp" | "fastReveal" | "fastWin" | "fastEnd";

const allQuestions = () => Array.from({ length: FAST_QUESTIONS }, (_, q) => q);
const noAnswers = (): (number | null)[] => Array.from({ length: FAST_QUESTIONS }, () => null);

export function createFastRound(team: TeamId, questions: Question[]): FastRound {
  return {
    team,
    questions,
    turn: 0,
    players: [null, null],
    answers: [noAnswers(), noAnswers()],
    pending: allQuestions(),
    stage: "pickPlayer",
    clockEndsAt: null,
    shown: 0,
  };
}

const pointsOf = (f: FastRound, q: number, index: number | null | undefined) =>
  index === null || index === undefined ? 0 : f.questions[q].answers[index].points;

/** Is player `p`'s answer to question `q` showing on the TV? */
export function isShown(f: FastRound, p: 0 | 1, q: number): boolean {
  if (q >= f.answers[p].length) return false;
  if (f.stage === "done") return p === 0 || f.turn === 1;
  if (p === f.turn) return f.stage === "reveal" && q < f.shown;
  // Player 1's answers are covered while player 2 plays, then shown again for the final reveal.
  return p === 0 && f.stage === "reveal";
}

/** The running total: player 1's points (once revealed, even while covered) plus player 2's revealed points. */
export function fastTotal(f: FastRound): number {
  let total = 0;
  for (const p of [0, 1] as const) {
    f.answers[p].forEach((index, q) => {
      if (isShown(f, p, q) || (p === 0 && f.turn === 1)) total += pointsOf(f, q, index);
    });
  }
  return total;
}

const fail = (error: string): Result<never> => ({ ok: false, error });

/** Applies one Fast Round action. Returns the new state and what happened, for sounds and animations. */
export function applyFastAction(f: FastRound, action: FastAction): Result<{ fast: FastRound; event: FastEvent }> {
  const s: FastRound = structuredClone(f);
  const ok = (event: FastEvent) => ({ ok: true as const, data: { fast: s, event } });

  switch (action.type) {
    case "fastPickPlayer": {
      if (s.stage !== "pickPlayer" && s.stage !== "ready") return fail("Players are picked before the clock starts.");
      const name = action.name.trim();
      if (!name) return fail("Pick a player.");
      if (s.turn === 1 && name === s.players[0]) return fail(`${name} already played. Pick someone else.`);
      s.players[s.turn] = name;
      s.stage = "ready";
      return ok("fastPlayer");
    }

    case "fastStartClock": {
      if (s.stage !== "ready") return fail("Pick the player first.");
      s.clockEndsAt = action.now + (FAST_SECONDS[s.turn] + (action.extraSeconds ?? 0)) * 1000;
      s.stage = "answering";
      return ok("fastClock");
    }

    case "fastAnswer": {
      if (s.stage !== "answering") return fail("Start the clock first.");
      const q = s.pending[0];
      const question = s.questions[q];
      if (!question) return fail("Every question has an answer.");
      if (action.index !== null && !question.answers[action.index]) return fail("That answer isn't on the list.");
      if (s.turn === 1 && action.index !== null && s.answers[0][q] === action.index) {
        return fail("Player 1 already said that. Ask for another answer.");
      }
      s.answers[s.turn][q] = action.index;
      s.pending.shift();
      if (s.pending.length === 0) finishAnswering(s);
      return ok("fastAnswer");
    }

    case "fastPass": {
      if (s.stage !== "answering") return fail("Start the clock first.");
      if (s.pending.length < 2) return fail("That's the last question. Tap an answer or No match.");
      // Come back to it later, if there's time.
      s.pending.push(s.pending.shift()!);
      return ok("fastPass");
    }

    case "fastDuplicate": {
      if (s.stage !== "answering" || s.turn !== 1) return fail("Only player 2 can repeat an answer.");
      return ok("fastDuplicate");
    }

    case "fastTimeUp": {
      if (s.stage !== "answering") return fail("The clock isn't running.");
      // Questions with no answer yet stay at "no answer".
      s.pending = [];
      finishAnswering(s);
      return ok("fastTimeUp");
    }

    case "fastRevealNext": {
      if (s.stage !== "reveal") return fail("Nothing to reveal right now.");
      if (s.turn === 0 && s.shown === FAST_QUESTIONS) {
        // Player 1's answers have all been seen: cover them and bring in player 2.
        s.turn = 1;
        s.shown = 0;
        s.pending = allQuestions();
        s.stage = "pickPlayer";
        return ok("fastPlayer");
      }
      s.shown += 1;
      if (fastTotal(s) >= FAST_TARGET) {
        // Reaching 200 wins straight away, like on TV.
        s.shown = FAST_QUESTIONS;
        s.stage = "done";
        return ok("fastWin");
      }
      if (s.turn === 1 && s.shown === FAST_QUESTIONS) {
        s.stage = "done";
        return ok("fastEnd");
      }
      return ok("fastReveal");
    }
  }
}

function finishAnswering(s: FastRound) {
  s.stage = "reveal";
  s.clockEndsAt = null;
  s.shown = 0;
}

/** The Fast Round as everyone sees it: only revealed answers are included. */
export interface PublicFastRound {
  team: TeamId;
  turn: 0 | 1;
  players: [string | null, string | null];
  stage: FastStage;
  clockEndsAt: number | null;
  /** The question being asked now (while answering), or null. */
  prompt: string | null;
  /** How many questions the current player has answered. */
  answered: number;
  /** While answering: which question (0-4) is being asked now. */
  current: number | null;
  /** rows[question][player]: the answer once showing, otherwise null. */
  rows: [FastCell, FastCell][];
  total: number;
  target: number;
  won: boolean;
}

export type FastCell = { text: string; points: number } | null;

export function publicFastRound(f: FastRound): PublicFastRound {
  const answered = FAST_QUESTIONS - f.pending.length;
  const current = f.stage === "answering" ? (f.pending[0] ?? null) : null;
  const cell = (p: 0 | 1, q: number): FastCell => {
    if (!isShown(f, p, q)) return null;
    const index = f.answers[p][q];
    return index === null || index === undefined
      ? { text: "—", points: 0 }
      : { text: f.questions[q].answers[index].text, points: f.questions[q].answers[index].points };
  };
  const total = fastTotal(f);
  return {
    team: f.team,
    turn: f.turn,
    players: f.players,
    stage: f.stage,
    clockEndsAt: f.clockEndsAt,
    prompt: current === null ? null : f.questions[current].prompt,
    answered,
    current,
    rows: f.questions.map((_, q) => [cell(0, q), cell(1, q)]),
    total,
    target: FAST_TARGET,
    won: total >= FAST_TARGET,
  };
}
