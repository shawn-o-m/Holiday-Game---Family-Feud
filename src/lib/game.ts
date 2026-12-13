// The rules of Holiday Face-Off, as plain functions.
//
// The game is a "state machine": it is always in one phase, and each action
// either moves it to a new state or is refused with a reason. Nothing here
// knows about screens or networking, which makes every rule easy to test.
//
//   lobby → faceoff → play → (3 strikes) → steal → roundOver → faceoff …
//                                                            → gameOver
import type { Result, TeamId } from "./protocol";
import { QUESTION_BANK, type Question } from "./questions";

export type Phase = "lobby" | "faceoff" | "play" | "steal" | "roundOver" | "gameOver";

export const DEFAULT_WINNING_SCORE = 300;
export const STRIKES_TO_LOSE_CONTROL = 3;

export interface GameState {
  phase: Phase;
  /** 1 for the first round. 0 in the lobby. */
  round: number;
  /** Ids of questions still to be played, in order. */
  upcoming: string[];
  question: Question | null;
  /** revealed[i] is true once answer i is showing on the board. */
  revealed: boolean[];
  /** Points collected this round, before the multiplier. */
  bank: number;
  /** Strikes against the team in control. */
  strikes: number;
  /** Wrong face-off answers this round (shown as an X, no other effect). */
  faceoffStrikes: number;
  scores: Record<TeamId, number>;
  controllingTeam: TeamId | null;
  /** Who buzzed first in the face-off. */
  buzz: { playerId: string; team: TeamId } | null;
  /** Set when a round ends: who got the points, and how many. */
  roundResult: { team: TeamId; points: number; stolen: boolean } | null;
  winningScore: number;
  /** Counts up on every change, with what happened, so screens can animate it. */
  lastEvent: { seq: number; type: GameEventType; index?: number };
}

export type GameEventType = "start" | "buzz" | "reveal" | "strike" | "control" | "award" | "end";

export type GameAction =
  | { type: "startGame" }
  | { type: "buzz"; playerId: string; team: TeamId }
  | { type: "clearBuzz" }
  | { type: "reveal"; index: number }
  | { type: "strike" }
  | { type: "giveControl"; team: TeamId }
  | { type: "nextRound" }
  | { type: "newGame" };

/** Points are multiplied in later rounds: x1, x1, x2, then x3. */
export function roundMultiplier(round: number): number {
  if (round >= 4) return 3;
  if (round === 3) return 2;
  return 1;
}

export const otherTeam = (team: TeamId): TeamId => (team === "A" ? "B" : "A");

/** The team that has won, if any (the higher score once someone reaches the target). */
export function leader(state: GameState): TeamId | null {
  const { A, B } = state.scores;
  if (A === B) return null;
  return A > B ? "A" : "B";
}

export function isGameDecided(state: GameState): boolean {
  return Math.max(state.scores.A, state.scores.B) >= state.winningScore || state.upcoming.length === 0;
}

export function shuffle<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function createGame(
  options: { questions?: Question[]; winningScore?: number; random?: () => number } = {},
): GameState {
  const questions = options.questions ?? QUESTION_BANK;
  return {
    phase: "lobby",
    round: 0,
    upcoming: shuffle(
      questions.map((q) => q.id),
      options.random,
    ),
    question: null,
    revealed: [],
    bank: 0,
    strikes: 0,
    faceoffStrikes: 0,
    scores: { A: 0, B: 0 },
    controllingTeam: null,
    buzz: null,
    roundResult: null,
    winningScore: options.winningScore ?? DEFAULT_WINNING_SCORE,
    lastEvent: { seq: 0, type: "start" },
  };
}

const fail = (error: string): Result<GameState> => ({ ok: false, error });

/**
 * Applies one action and returns the new state (the old one is never changed).
 * `questions` is where question ids are looked up.
 */
export function applyAction(
  state: GameState,
  action: GameAction,
  questions: Question[] = QUESTION_BANK,
): Result<GameState> {
  const s: GameState = structuredClone(state);
  const event = (type: GameEventType, index?: number) => {
    s.lastEvent = { seq: state.lastEvent.seq + 1, type, index };
  };
  const done = (): Result<GameState> => ({ ok: true, data: s });

  // Ends the round, giving the bank (times the multiplier) to `team`.
  const award = (team: TeamId, stolen: boolean) => {
    const points = s.bank * roundMultiplier(s.round);
    s.scores[team] += points;
    s.roundResult = { team, points, stolen };
    s.phase = "roundOver";
    event("award");
  };

  // Moves to the next question, or ends the game if there isn't one.
  const startNextRound = () => {
    const id = s.upcoming.shift();
    const question = questions.find((q) => q.id === id);
    if (!question) {
      s.phase = "gameOver";
      event("end");
      return;
    }
    s.round += 1;
    s.question = question;
    s.revealed = question.answers.map(() => false);
    s.bank = 0;
    s.strikes = 0;
    s.faceoffStrikes = 0;
    s.controllingTeam = null;
    s.buzz = null;
    s.roundResult = null;
    s.phase = "faceoff";
    event("start");
  };

  switch (action.type) {
    case "startGame": {
      if (s.phase !== "lobby") return fail("The game has already started.");
      startNextRound();
      return done();
    }

    case "buzz": {
      if (s.phase !== "faceoff") return fail("Buzzers only work during the face-off.");
      if (s.buzz) return fail("Someone already buzzed in.");
      s.buzz = { playerId: action.playerId, team: action.team };
      event("buzz");
      return done();
    }

    case "clearBuzz": {
      if (s.phase !== "faceoff") return fail("Buzzers only work during the face-off.");
      s.buzz = null;
      event("buzz");
      return done();
    }

    case "reveal": {
      if (!s.question) return fail("There's no question on the board.");
      const answer = s.question.answers[action.index];
      if (!answer) return fail("There's no answer in that spot.");
      if (s.revealed[action.index]) return fail("That answer is already showing.");
      if (s.phase === "lobby" || s.phase === "gameOver") return fail("No round is being played.");

      s.revealed[action.index] = true;
      event("reveal", action.index);
      // After the round ends, revealing just shows the rest of the board: no points.
      if (s.phase === "roundOver") return done();

      s.bank += answer.points;
      if (s.phase === "steal") {
        award(otherTeam(s.controllingTeam!), true); // steal succeeded
      } else if (s.phase === "play" && s.revealed.every(Boolean)) {
        award(s.controllingTeam!, false); // cleared the board
      }
      return done();
    }

    case "strike": {
      if (s.phase === "faceoff") {
        s.faceoffStrikes += 1;
        event("strike");
        return done();
      }
      if (s.phase === "play") {
        s.strikes += 1;
        event("strike");
        if (s.strikes >= STRIKES_TO_LOSE_CONTROL) s.phase = "steal";
        return done();
      }
      if (s.phase === "steal") {
        // Steal failed: the team that had control keeps the bank.
        event("strike");
        award(s.controllingTeam!, false);
        return done();
      }
      return fail("Strikes only count while a round is being played.");
    }

    case "giveControl": {
      // Covers "won the face-off" and "play or pass": the host gives the
      // question to whichever team is going to play it.
      if (s.phase !== "faceoff") return fail("Control is decided during the face-off.");
      s.controllingTeam = action.team;
      s.strikes = 0;
      s.buzz = null;
      s.phase = "play";
      event("control");
      // If the face-off somehow revealed everything, the round is already won.
      if (s.revealed.every(Boolean)) award(action.team, false);
      return done();
    }

    case "nextRound": {
      if (s.phase !== "roundOver") return fail("Finish the current round first.");
      if (Math.max(s.scores.A, s.scores.B) >= s.winningScore) {
        s.phase = "gameOver";
        event("end");
        return done();
      }
      startNextRound();
      return done();
    }

    case "newGame": {
      const fresh = createGame({ questions, winningScore: s.winningScore });
      // Keep playing through the unused questions first, so repeats come last.
      const played = questions.map((q) => q.id).filter((id) => !s.upcoming.includes(id));
      fresh.upcoming = [...s.upcoming, ...shuffle(played)];
      fresh.lastEvent = { seq: state.lastEvent.seq + 1, type: "start" };
      return { ok: true, data: fresh };
    }
  }
}
