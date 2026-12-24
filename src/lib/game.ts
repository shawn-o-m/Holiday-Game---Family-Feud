// The rules of Holiday Face-Off, as plain functions.
//
// The game is a "state machine": it is always in one phase, and each action
// either moves it to a new state or is refused with a reason. Nothing here
// knows about screens or networking, which makes every rule easy to test.
//
//   lobby → faceoff → play → (3 strikes) → steal → roundOver → faceoff …
//                                                            → gameOver
//   gameOver → fastRound (the bonus game, see fastRound.ts)
import { applyFastAction, createFastRound, FAST_QUESTIONS, type FastAction, type FastEvent, type FastRound } from "./fastRound";
import { winningMoment, type AwardKind, type Moment, type ShownAward } from "./awards";
import type { Result, TeamId } from "./protocol";
import type { FamilyMode } from "./familyQuestions";
import { MAX_ANSWERS, QUESTION_BANK, type Question } from "./questions";

export type Phase = "lobby" | "faceoff" | "play" | "steal" | "roundOver" | "gameOver" | "fastRound";

export const DEFAULT_WINNING_SCORE = 300;
export const STRIKES_TO_LOSE_CONTROL = 3;
/**
 * If nobody has reached the winning score after this many rounds, the next
 * round is sudden death: one face-off, triple points, and its winner wins the game.
 */
export const SUDDEN_DEATH_AFTER_ROUND = 4;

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
  /** Face-off progress: whose turn it is to answer, what each team got, and who won. */
  faceoff: FaceoffState;
  /**
   * Who takes turns for each team this round, in order (player ids). Fixed when
   * the round starts, so someone joining mid-round can't change whose turn it is.
   */
  lineups: Record<TeamId, string[]>;
  /** How many answers each team has given in control this round (to rotate players). */
  turns: Record<TeamId, number>;
  /** Set when a round ends: who got the points, and how many. */
  roundResult: { team: TeamId; points: number; stolen: boolean } | null;
  winningScore: number;
  /** Face-off answer clock in seconds (0 = off). The host sets it in the lobby. */
  faceoffSeconds: number;
  /** The bonus game after the main game, once it starts. */
  fast: FastRound | null;
  /** When the stealing team's huddle time runs out (server time, ms), or null. */
  stealEndsAt: number | null;
  /** True during the sudden-death round. */
  suddenDeath: boolean;
  /** Set when sudden death decides the game (otherwise the higher score wins). */
  winner: TeamId | null;
  /** Who gave each answer and each miss this game, for the awards at the end (see awards.ts). */
  moments: Moment[];
  /** The award on the TV now, after the final scores, or null. */
  award: ShownAward | null;
  /** Awards already given this game. */
  awardsGiven: AwardKind[];
  /** Questions the family wrote, and how to use them. */
  family: { questions: Question[]; mode: FamilyMode };
  /** Counts up on every change, with what happened, so screens can animate it. */
  lastEvent: { seq: number; type: GameEventType; index?: number };
}

export interface FaceoffState {
  /** The team whose player should answer now, or null before anyone buzzes. */
  turn: TeamId | null;
  /** Each team's face-off answer: an answer index, "miss", or undefined if they haven't answered. */
  answers: Partial<Record<TeamId, number | "miss">>;
  /** Set once the face-off is decided. That team chooses to play or pass. */
  winner: TeamId | null;
  /** When the buzzer's answer time runs out (server time, ms), or null with no clock. */
  clockEndsAt: number | null;
  /**
   * How many pairs have both missed this round. Like on the show, the next
   * teammates then answer in turn (no buzzers), starting with `starter`'s team.
   */
  misses: number;
  /** The team that buzzed first this round. */
  starter: TeamId | null;
}

/** Seconds the stealing team gets to huddle before the host asks for their answer. */
export const STEAL_SECONDS = 15;

/**
 * Like on the show, later rounds have fewer answers on the board: the most
 * popular ones are kept. Rounds 1 and 2 show them all.
 */
export function answersForRound(round: number): number {
  if (round >= 4) return 4;
  if (round === 3) return 5;
  return MAX_ANSWERS;
}

/** Seconds a player has to answer after buzzing in. 0 turns the clock off. */
export const DEFAULT_FACEOFF_SECONDS = 10;
export const FACEOFF_SECONDS_CHOICES = [0, 5, 10, 15, 20] as const;

export type GameEventType =
  | "start"
  | "buzz"
  | "reveal"
  | "strike"
  | "control"
  | "award"
  | "end"
  | "skip"
  | "score"
  | "undo"
  | "fastStart"
  | "trophy"
  | "awardsDone"
  | FastEvent;

export type GameAction =
  | { type: "startGame" }
  | { type: "buzz"; playerId: string; team: TeamId; at?: number }
  | { type: "setFaceoffTimer"; seconds: number }
  | { type: "useFamilyQuestions"; questions: Question[]; mode: FamilyMode }
  | { type: "clearBuzz" }
  | { type: "reveal"; index: number }
  | { type: "strike"; at?: number }
  | { type: "giveControl"; team: TeamId }
  | { type: "playOrPass"; choice: "play" | "pass" }
  | { type: "nextRound" }
  | { type: "skipQuestion" }
  | { type: "adjustScore"; team: TeamId; delta: number }
  | { type: "newGame" }
  | { type: "startFastRound"; team?: TeamId }
  | { type: "giveAward"; award: AwardKind }
  | { type: "closeAwards" }
  | FastAction;

const emptyFaceoff = (): FaceoffState => ({ turn: null, answers: {}, winner: null, clockEndsAt: null, misses: 0, starter: null });

/**
 * Works out the face-off after a team answers. The classic rules:
 * the #1 answer wins outright; otherwise the other team gets a turn, and the
 * better (higher-ranked) answer wins. If both miss, the next pair steps up.
 */
export function decideFaceoff(f: FaceoffState): FaceoffState {
  // Any answer stops the clock.
  const next: FaceoffState = { ...f, answers: { ...f.answers }, clockEndsAt: null };
  const team = f.turn;
  if (!team) return next;
  const mine = f.answers[team];
  const other = otherTeam(team);
  const theirs = f.answers[other];
  if (mine === 0) return { ...next, winner: team, turn: null };
  if (theirs === undefined) return { ...next, turn: other };
  // Both have answered now.
  const rank = (a: number | "miss" | undefined) => (typeof a === "number" ? a : Infinity);
  if (rank(mine) === Infinity && rank(theirs) === Infinity) {
    // Both missed: the next teammates answer, starting with the team that buzzed first.
    return { ...emptyFaceoff(), misses: f.misses + 1, starter: f.starter, turn: f.starter };
  }
  return { ...next, winner: rank(mine) < rank(theirs) ? team : other, turn: null };
}

/** Points are multiplied in later rounds: x1, x1, x2, then x3. */
export function roundMultiplier(round: number): number {
  if (round >= 4) return 3;
  if (round === 3) return 2;
  return 1;
}

export const otherTeam = (team: TeamId): TeamId => (team === "A" ? "B" : "A");

/** The team that has won, if any: the sudden-death winner, or else the higher score. */
export function leader(state: GameState): TeamId | null {
  if (state.winner) return state.winner;
  const { A, B } = state.scores;
  if (A === B) return null;
  return A > B ? "A" : "B";
}

export function isGameDecided(state: GameState): boolean {
  return (
    Math.max(state.scores.A, state.scores.B) >= state.winningScore ||
    state.upcoming.length === 0 ||
    state.winner !== null
  );
}

export function shuffle<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/** The order questions come up in: family questions first (or only), then the shuffled bank. */
export function playOrder(
  bank: Question[],
  family: { questions: Question[]; mode: FamilyMode },
  random: () => number = Math.random,
): string[] {
  const familyIds = shuffle(family.questions.map((q) => q.id), random);
  const bankIds = shuffle(bank.map((q) => q.id), random);
  if (family.mode === "only") return familyIds;
  if (family.mode === "first") return [...familyIds, ...bankIds];
  return bankIds;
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
    faceoff: emptyFaceoff(),
    lineups: { A: [], B: [] },
    turns: { A: 0, B: 0 },
    roundResult: null,
    winningScore: options.winningScore ?? DEFAULT_WINNING_SCORE,
    faceoffSeconds: DEFAULT_FACEOFF_SECONDS,
    fast: null,
    stealEndsAt: null,
    suddenDeath: false,
    winner: null,
    moments: [],
    award: null,
    awardsGiven: [],
    family: { questions: [], mode: "off" },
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
  // Family questions are looked up alongside the main bank.
  const pool = s.family.questions.length ? [...questions, ...s.family.questions] : questions;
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

  // Sudden death: as soon as the face-off has a winner, they get that answer's
  // points (tripled) and win the game.
  const settleSuddenDeath = () => {
    const team = s.faceoff.winner;
    if (!s.suddenDeath || !team || !s.question) return;
    const answer = s.faceoff.answers[team];
    s.bank = typeof answer === "number" ? s.question.answers[answer].points : 0;
    s.controllingTeam = team;
    s.buzz = null;
    s.winner = team;
    award(team, false);
  };

  // Puts the next question on the board. Returns false if there are none left.
  const loadNextQuestion = (round: number): boolean => {
    const id = s.upcoming.shift();
    const found = pool.find((q) => q.id === id);
    if (!found) return false;
    // Sudden death plays for the #1 answer only, so it's the only one on the board.
    // Later rounds keep only the most popular answers, like on the show.
    const keep = s.suddenDeath ? 1 : answersForRound(round);
    const question = found.answers.length > keep ? { ...found, answers: found.answers.slice(0, keep) } : found;
    s.question = question;
    s.revealed = question.answers.map(() => false);
    s.bank = 0;
    s.strikes = 0;
    s.faceoffStrikes = 0;
    s.controllingTeam = null;
    s.buzz = null;
    s.faceoff = emptyFaceoff();
    s.turns = { A: 0, B: 0 };
    s.stealEndsAt = null;
    s.roundResult = null;
    s.phase = "faceoff";
    return true;
  };

  // Moves to the next round, or ends the game if there are no questions left.
  const startNextRound = () => {
    if (!loadNextQuestion(s.round + 1)) {
      s.phase = "gameOver";
      event("end");
      return;
    }
    s.round += 1;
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
      if (s.faceoff.winner) return fail("The face-off is already decided.");
      if (s.faceoff.turn) return fail("Someone is already answering.");
      s.buzz = { playerId: action.playerId, team: action.team };
      s.faceoff = { ...emptyFaceoff(), turn: action.team, starter: action.team, misses: s.faceoff.misses };
      if (s.faceoffSeconds > 0 && action.at !== undefined) s.faceoff.clockEndsAt = action.at + s.faceoffSeconds * 1000;
      event("buzz");
      return done();
    }

    case "setFaceoffTimer": {
      if (s.phase !== "lobby") return fail("Set the face-off clock before the game starts.");
      if (!(FACEOFF_SECONDS_CHOICES as readonly number[]).includes(action.seconds)) return fail(`Pick one of: ${FACEOFF_SECONDS_CHOICES.join(", ")} seconds.`);
      s.faceoffSeconds = action.seconds;
      event("score");
      return done();
    }

    case "clearBuzz": {
      if (s.phase !== "faceoff") return fail("Buzzers only work during the face-off.");
      s.buzz = null;
      s.faceoff = { ...emptyFaceoff(), misses: s.faceoff.misses };
      event("buzz");
      return done();
    }

    case "reveal": {
      if (!s.question) return fail("There's no question on the board.");
      const answer = s.question.answers[action.index];
      if (!answer) return fail("There's no answer in that spot.");
      if (s.revealed[action.index]) return fail("That answer is already showing.");
      if (s.phase === "lobby" || s.phase === "gameOver") return fail("No round is being played.");
      // Sudden death is decided by who answers, so the host must say who buzzed first.
      if (s.phase === "faceoff" && s.suddenDeath && !s.faceoff.turn && !s.faceoff.winner) {
        return fail("Sudden death: tap who buzzed in first, then their answer.");
      }

      s.revealed[action.index] = true;
      event("reveal", action.index);
      // After the round ends, revealing just shows the rest of the board: no points.
      if (s.phase === "roundOver") return done();

      // A steal wins the bank as it stands, like on the show: the stealing
      // answer is revealed, but its points aren't added.
      if (s.phase !== "steal") s.bank += answer.points;
      if (s.phase === "faceoff" && s.faceoff.turn) {
        s.faceoff.answers[s.faceoff.turn] = action.index;
        s.faceoff = decideFaceoff(s.faceoff);
        settleSuddenDeath();
        if (s.winner) return done();
      }
      if (s.phase === "play") s.turns[s.controllingTeam!] += 1;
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
        if (s.faceoff.turn) {
          s.faceoff.answers[s.faceoff.turn] = "miss";
          const before = s.faceoff.misses;
          s.faceoff = decideFaceoff(s.faceoff);
          if (s.faceoff.misses > before) {
            // Both missed. Normally the next teammates answer in turn; in
            // sudden death the next pair buzzes in again.
            s.buzz = null;
            if (s.suddenDeath) s.faceoff.turn = null;
          }
        }
        event("strike");
        settleSuddenDeath();
        return done();
      }
      if (s.phase === "play") {
        s.turns[s.controllingTeam!] += 1;
        s.strikes += 1;
        event("strike");
        if (s.strikes >= STRIKES_TO_LOSE_CONTROL) {
          s.phase = "steal";
          s.stealEndsAt = action.at !== undefined ? action.at + STEAL_SECONDS * 1000 : null;
        }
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
      if (s.suddenDeath) return fail("In sudden death, the face-off decides the game.");
      s.controllingTeam = action.team;
      s.strikes = 0;
      s.buzz = null;
      s.phase = "play";
      event("control");
      // If the face-off somehow revealed everything, the round is already won.
      if (s.revealed.every(Boolean)) award(action.team, false);
      return done();
    }

    case "playOrPass": {
      if (s.phase !== "faceoff" || !s.faceoff.winner) return fail("The face-off isn't decided yet.");
      const team = action.choice === "play" ? s.faceoff.winner : otherTeam(s.faceoff.winner);
      return applyAction(s, { type: "giveControl", team }, questions);
    }

    case "skipQuestion": {
      if (s.phase !== "faceoff" && s.phase !== "play" && s.phase !== "steal") {
        return fail("You can only skip the question during a round.");
      }
      // The round number and scores stay; the bank and board reset with a new question.
      if (!loadNextQuestion(s.round)) return fail("There are no more questions to swap in.");
      event("skip");
      return done();
    }

    case "adjustScore": {
      if (s.phase === "lobby") return fail("The game hasn't started yet.");
      if (!Number.isInteger(action.delta) || action.delta === 0) return fail("Enter a whole number of points.");
      s.scores[action.team] = Math.max(0, s.scores[action.team] + action.delta);
      event("score");
      return done();
    }

    case "nextRound": {
      if (s.phase !== "roundOver") return fail("Finish the current round first.");
      if (s.winner || Math.max(s.scores.A, s.scores.B) >= s.winningScore) {
        s.phase = "gameOver";
        s.suddenDeath = false;
        event("end");
        return done();
      }
      if (s.round >= SUDDEN_DEATH_AFTER_ROUND) s.suddenDeath = true;
      startNextRound();
      return done();
    }

    case "startFastRound": {
      if (s.phase !== "gameOver") return fail("The Fast Round comes after the main game.");
      const team = action.team ?? leader(s);
      if (!team) return fail("It's a tie! Pick which team plays the Fast Round.");
      const picked = s.upcoming.slice(0, FAST_QUESTIONS);
      const fastQuestions = picked.flatMap((id) => pool.filter((q) => q.id === id));
      if (fastQuestions.length < FAST_QUESTIONS) return fail("There aren't enough questions left for a Fast Round.");
      s.upcoming = s.upcoming.slice(FAST_QUESTIONS);
      s.fast = createFastRound(team, fastQuestions);
      s.phase = "fastRound";
      s.award = null;
      event("fastStart");
      return done();
    }

    case "giveAward": {
      if (s.phase !== "gameOver") return fail("Awards come after the final scores.");
      const moment = winningMoment(s.moments, action.award);
      if (!moment) return fail("Nobody earned that award this game.");
      s.award = { kind: action.award, moment };
      if (!s.awardsGiven.includes(action.award)) s.awardsGiven.push(action.award);
      event("trophy");
      return done();
    }

    case "closeAwards": {
      if (!s.award) return fail("No award is showing.");
      s.award = null;
      event("awardsDone");
      return done();
    }

    case "fastPickPlayer":
    case "fastStartClock":
    case "fastAnswer":
    case "fastDuplicate":
    case "fastPass":
    case "fastTimeUp":
    case "fastRevealNext": {
      if (s.phase !== "fastRound" || !s.fast) return fail("The Fast Round hasn't started.");
      const result = applyFastAction(s.fast, action);
      if (!result.ok) return result;
      s.fast = result.data.fast;
      event(result.data.event);
      return done();
    }

    case "useFamilyQuestions": {
      if (s.phase !== "lobby") return fail("Pick questions before the game starts.");
      if (action.mode !== "off" && action.questions.length === 0) return fail("There are no family questions yet.");
      s.family = { questions: action.mode === "off" ? [] : action.questions, mode: action.mode };
      s.upcoming = playOrder(questions, s.family);
      event("score");
      return done();
    }

    case "newGame": {
      const fresh = createGame({ questions, winningScore: s.winningScore });
      fresh.faceoffSeconds = s.faceoffSeconds;
      fresh.family = s.family;
      // Keep playing through the unused questions first, so repeats come last.
      const ids = s.family.mode === "only" ? s.family.questions.map((q) => q.id) : pool.map((q) => q.id);
      const played = ids.filter((id) => !s.upcoming.includes(id));
      fresh.upcoming = [...s.upcoming, ...shuffle(played)];
      fresh.lastEvent = { seq: state.lastEvent.seq + 1, type: "start" };
      return { ok: true, data: fresh };
    }
  }
}
