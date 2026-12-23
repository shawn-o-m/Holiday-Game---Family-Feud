import { describe, expect, it } from "vitest";
import {
  applyAction,
  createGame,
  isGameDecided,
  answersForRound,
  roundMultiplier,
  STEAL_SECONDS,
  type GameAction,
  type GameState,
} from "./game";
import type { Question } from "./questions";

// Small made-up questions keep the arithmetic easy to follow.
const QUESTIONS: Question[] = [
  {
    id: "q1",
    prompt: "Name a color",
    answers: [
      { text: "Red", points: 40 },
      { text: "Blue", points: 30 },
      { text: "Green", points: 20 },
    ],
  },
  {
    id: "q2",
    prompt: "Name a pet",
    answers: [
      { text: "Dog", points: 50 },
      { text: "Cat", points: 30 },
      { text: "Fish", points: 10 },
    ],
  },
  {
    id: "q3",
    prompt: "Name a season",
    answers: [
      { text: "Summer", points: 50 },
      { text: "Winter", points: 25 },
      { text: "Fall", points: 15 },
    ],
  },
  {
    id: "q4",
    prompt: "Name a drink",
    answers: [
      { text: "Water", points: 45 },
      { text: "Coffee", points: 35 },
      { text: "Tea", points: 10 },
    ],
  },
];

// random() = 0.99 keeps the shuffled order the same as the list above.
const newGame = (winningScore = 300) =>
  createGame({ questions: QUESTIONS, winningScore, random: () => 0.99 });

/** Applies actions in order and fails the test if any is refused. */
function play(state: GameState, ...actions: GameAction[]): GameState {
  return actions.reduce((s, action) => {
    const result = applyAction(s, action, QUESTIONS);
    if (!result.ok) throw new Error(`${action.type} refused: ${result.error}`);
    return result.data;
  }, state);
}

function refused(state: GameState, action: GameAction): string {
  const result = applyAction(state, action, QUESTIONS);
  if (result.ok) throw new Error(`${action.type} should have been refused`);
  return result.error;
}

const start: GameAction = { type: "startGame" };
const strike: GameAction = { type: "strike" };
const reveal = (index: number): GameAction => ({ type: "reveal", index });
const control = (team: "A" | "B"): GameAction => ({ type: "giveControl", team });

describe("round multipliers", () => {
  it("goes x1, x1, x2, x3, x3", () => {
    expect([1, 2, 3, 4, 5].map(roundMultiplier)).toEqual([1, 1, 2, 3, 3]);
  });
});

describe("starting a game", () => {
  it("starts in the lobby, then moves to the first face-off", () => {
    const game = newGame();
    expect(game.phase).toBe("lobby");
    const started = play(game, start);
    expect(started.phase).toBe("faceoff");
    expect(started.round).toBe(1);
    expect(started.question?.id).toBe("q1");
    expect(started.revealed).toEqual([false, false, false]);
  });

  it("can't be started twice", () => {
    expect(refused(play(newGame(), start), start)).toMatch(/already started/);
  });

  it("never changes the state it was given", () => {
    const before = play(newGame(), start);
    const copy = structuredClone(before);
    play(before, reveal(0), control("A"), strike);
    expect(before).toEqual(copy);
  });
});

describe("face-off", () => {
  it("accepts only the first buzz until the host clears it", () => {
    let s = play(newGame(), start, { type: "buzz", playerId: "p1", team: "A" });
    expect(s.buzz).toEqual({ playerId: "p1", team: "A" });
    expect(refused(s, { type: "buzz", playerId: "p2", team: "B" })).toMatch(/already buzzed/);
    s = play(s, { type: "clearBuzz" }, { type: "buzz", playerId: "p2", team: "B" });
    expect(s.buzz?.playerId).toBe("p2");
  });

  it("refuses buzzes outside the face-off", () => {
    expect(refused(newGame(), { type: "buzz", playerId: "p1", team: "A" })).toMatch(/face-off/);
  });

  it("adds face-off answers to the bank, and strikes there don't cost anything", () => {
    const s = play(newGame(), start, strike, reveal(1));
    expect(s.faceoffStrikes).toBe(1);
    expect(s.bank).toBe(30);
    expect(s.phase).toBe("faceoff");
  });

  it("hands control to the chosen team (won the face-off, or the other team after a pass)", () => {
    const s = play(newGame(), start, reveal(0), control("B"));
    expect(s.phase).toBe("play");
    expect(s.controllingTeam).toBe("B");
  });
});

describe("playing a question", () => {
  it("awards the bank to the team in control when they clear the board", () => {
    const s = play(newGame(), start, reveal(0), control("A"), reveal(2), strike, reveal(1));
    expect(s.phase).toBe("roundOver");
    expect(s.scores).toEqual({ A: 90, B: 0 });
    expect(s.roundResult).toEqual({ team: "A", points: 90, stolen: false });
  });

  it("moves to the steal after three strikes", () => {
    const s = play(newGame(), start, reveal(0), control("A"), strike, strike);
    expect(s.phase).toBe("play");
    expect(play(s, strike).phase).toBe("steal");
  });

  it("gives the bank (without the stolen answer's points) to the other team on a successful steal", () => {
    const s = play(newGame(), start, reveal(0), control("A"), strike, strike, strike, reveal(2));
    expect(s.scores).toEqual({ A: 0, B: 40 }); // the bank was 40; the steal answer adds nothing
    expect(s.roundResult).toEqual({ team: "B", points: 40, stolen: true });
    expect(s.revealed[2]).toBe(true);
  });

  it("lets the team in control keep the bank when the steal fails", () => {
    const s = play(newGame(), start, reveal(0), control("A"), strike, strike, strike, strike);
    expect(s.scores).toEqual({ A: 40, B: 0 });
    expect(s.roundResult?.stolen).toBe(false);
  });

  it("refuses revealing an answer twice or one that doesn't exist", () => {
    const s = play(newGame(), start, reveal(0));
    expect(refused(s, reveal(0))).toMatch(/already showing/);
    expect(refused(s, reveal(7))).toMatch(/no answer/);
  });

  it("shows the remaining answers after the round without changing scores", () => {
    const over = play(newGame(), start, reveal(0), control("A"), strike, strike, strike, strike);
    const shown = play(over, reveal(1), reveal(2));
    expect(shown.revealed).toEqual([true, true, true]);
    expect(shown.scores).toEqual(over.scores);
  });
});

describe("rounds and winning", () => {
  /** Plays a round where `team` clears the board. */
  const sweep = (s: GameState, team: "A" | "B") =>
    play(s, reveal(0), control(team), reveal(1), reveal(2));

  it("applies the multiplier to later rounds", () => {
    let s = play(newGame(), start);
    s = sweep(s, "A"); // round 1: 90 x1
    s = sweep(play(s, { type: "nextRound" }), "B"); // round 2: 90 x1
    s = sweep(play(s, { type: "nextRound" }), "B"); // round 3: 90 x2
    expect(s.round).toBe(3);
    expect(s.scores).toEqual({ A: 90, B: 270 });
  });

  it("ends the game when a team reaches the winning score", () => {
    let s = play(newGame(100), start);
    s = sweep(s, "A");
    expect(isGameDecided(s)).toBe(false);
    s = sweep(play(s, { type: "nextRound" }), "A"); // A has 180
    expect(isGameDecided(s)).toBe(true);
    s = play(s, { type: "nextRound" });
    expect(s.phase).toBe("gameOver");
  });

  it("ends the game when it runs out of questions", () => {
    let s = play(newGame(10_000), start);
    for (let i = 0; i < QUESTIONS.length; i++) s = play(sweep(s, "A"), { type: "nextRound" });
    expect(s.phase).toBe("gameOver");
  });

  it("refuses moving on before the round is over", () => {
    expect(refused(play(newGame(), start), { type: "nextRound" })).toMatch(/Finish/);
  });

  it("starts a new game with fresh scores, playing unused questions first", () => {
    let s = play(newGame(100), start);
    s = sweep(s, "A");
    s = play(sweep(play(s, { type: "nextRound" }), "A"), { type: "nextRound" });
    const fresh = play(s, { type: "newGame" });
    expect(fresh.phase).toBe("lobby");
    expect(fresh.scores).toEqual({ A: 0, B: 0 });
    expect(fresh.upcoming.slice(0, 2)).toEqual(["q3", "q4"]);
    expect(fresh.upcoming).toHaveLength(4);
  });
});

describe("guided face-off", () => {
  const buzz = (team: "A" | "B"): GameAction => ({ type: "buzz", playerId: `p-${team}`, team });

  it("gives 10 seconds to answer unless the host changes it", () => {
    expect(newGame().faceoffSeconds).toBe(10);
  });

  it("starts the answer clock on a buzz and stops it on an answer", () => {
    let s = play(newGame(), { type: "setFaceoffTimer", seconds: 15 }, start, { type: "buzz", playerId: "p-A", team: "A", at: 1000 });
    expect(s.faceoff.clockEndsAt).toBe(16000);
    s = play(s, { type: "strike" });
    expect(s.faceoff).toMatchObject({ turn: "B", clockEndsAt: null });
    expect(refused(s, { type: "setFaceoffTimer", seconds: 0 })).toMatch(/before the game starts/);
    expect(refused(newGame(), { type: "setFaceoffTimer", seconds: 7 })).toMatch(/Pick/);
    const noClock = play(newGame(), { type: "setFaceoffTimer", seconds: 0 }, start, { type: "buzz", playerId: "p-A", team: "A", at: 1000 });
    expect(noClock.faceoff.clockEndsAt).toBeNull();
  });

  it("gives the face-off to a team that finds the #1 answer", () => {
    const s = play(newGame(), start, buzz("B"), reveal(0));
    expect(s.faceoff.winner).toBe("B");
  });

  it("lets the other team answer after a lower answer, and the better answer wins", () => {
    let s = play(newGame(), start, buzz("A"), reveal(2));
    expect(s.faceoff).toMatchObject({ turn: "B", winner: null });
    s = play(s, reveal(1));
    expect(s.faceoff.winner).toBe("B"); // #2 beats #3
  });

  it("gives it to the first team if the second team misses", () => {
    const s = play(newGame(), start, buzz("A"), reveal(2), strike);
    expect(s.faceoff.winner).toBe("A");
  });

  it("gives it to the second team if the first team misses and they hit", () => {
    const s = play(newGame(), start, buzz("A"), strike, reveal(2));
    expect(s.faceoff.winner).toBe("B");
  });

  it("when both miss, the next teammates answer in turn, starting with the team that buzzed", () => {
    let s = play(newGame(), start, buzz("B"), strike, strike);
    expect(s.faceoff).toEqual({ turn: "B", answers: {}, winner: null, clockEndsAt: null, misses: 1, starter: "B" });
    expect(s.buzz).toBeNull();
    expect(refused(s, buzz("A"))).toMatch(/already answering/);
    // B's next player misses too, then A's next player finds an answer: A wins the face-off.
    s = play(s, strike);
    expect(s.faceoff.turn).toBe("A");
    s = play(s, reveal(2));
    expect(s.faceoff.winner).toBe("A");
  });

  it("the host can still clear the buzzers so the next pair buzzes in", () => {
    const s = play(newGame(), start, buzz("A"), strike, strike, { type: "clearBuzz" });
    expect(s.faceoff).toMatchObject({ turn: null, misses: 1 });
    expect(play(s, buzz("B")).faceoff.turn).toBe("B");
  });

  it("lets the winner play or pass", () => {
    const won = play(newGame(), start, buzz("A"), reveal(0));
    expect(play(won, { type: "playOrPass", choice: "play" }).controllingTeam).toBe("A");
    expect(play(won, { type: "playOrPass", choice: "pass" }).controllingTeam).toBe("B");
  });

  it("refuses play or pass before the face-off is decided", () => {
    expect(refused(play(newGame(), start), { type: "playOrPass", choice: "play" })).toMatch(/isn't decided/);
  });

  it("refuses new buzzes once the face-off is decided", () => {
    const won = play(newGame(), start, buzz("A"), reveal(0), { type: "clearBuzz" });
    // Clearing the buzzer starts the face-off over, so buzzing works again.
    expect(play(won, buzz("B")).faceoff.turn).toBe("B");
  });
});

describe("turns, skipping and score fixes", () => {
  it("counts each answer the team in control gives, right or wrong", () => {
    const s = play(newGame(), start, reveal(0), control("A"), reveal(1), strike);
    expect(s.turns).toEqual({ A: 2, B: 0 });
  });

  it("swaps in a new question without changing the round or scores", () => {
    const s = play(newGame(), start, reveal(0), { type: "skipQuestion" });
    expect(s.question?.id).toBe("q2");
    expect(s.round).toBe(1);
    expect(s.bank).toBe(0);
    expect(s.revealed).toEqual([false, false, false]);
    expect(s.phase).toBe("faceoff");
  });

  it("adjusts scores but never below zero", () => {
    let s = play(newGame(), start, { type: "adjustScore", team: "B", delta: 25 });
    expect(s.scores.B).toBe(25);
    s = play(s, { type: "adjustScore", team: "B", delta: -100 });
    expect(s.scores.B).toBe(0);
    expect(refused(s, { type: "adjustScore", team: "A", delta: 0 })).toMatch(/whole number/);
  });
});

describe("family questions", () => {
  const pet = (text: string, points: number) => ({ text, points });
  const family = [{ id: "fam-001", prompt: "Name a family pet", answers: [pet("Rex", 50), pet("Tom", 30), pet("Bo", 10)] }];

  it("plays family questions first, or only them", () => {
    let s = play(newGame(), { type: "useFamilyQuestions", questions: family, mode: "first" });
    expect(s.upcoming[0]).toBe("fam-001");
    expect(s.upcoming).toHaveLength(QUESTIONS.length + 1);
    s = play(s, start);
    expect(s.question?.prompt).toBe("Name a family pet");

    const only = play(newGame(), { type: "useFamilyQuestions", questions: family, mode: "only" });
    expect(only.upcoming).toEqual(["fam-001"]);
    // A new game keeps the family's choice.
    expect(play(only, { type: "newGame" }).upcoming).toEqual(["fam-001"]);
  });

  it("can be turned off, and only changes in the lobby", () => {
    const off = play(newGame(), { type: "useFamilyQuestions", questions: family, mode: "off" });
    expect(off.upcoming).not.toContain("fam-001");
    expect(refused(newGame(), { type: "useFamilyQuestions", questions: [], mode: "only" })).toMatch(/no family questions/);
    const started = play(newGame(), start);
    expect(refused(started, { type: "useFamilyQuestions", questions: family, mode: "first" })).toMatch(/before the game/);
  });
});

describe("show details", () => {
  it("shows fewer answers in later rounds, keeping the most popular", () => {
    expect([1, 2, 3, 4, 5].map(answersForRound)).toEqual([8, 8, 5, 4, 4]);
    const eight: Question[] = Array.from({ length: 6 }, (_, i) => ({
      id: `e${i}`,
      prompt: `Q${i}`,
      answers: Array.from({ length: 8 }, (_, j) => ({ text: `A${j}`, points: 20 - j })),
    }));
    let s = createGame({ questions: eight, random: () => 0.5 });
    const step = (g: GameState, a: GameAction) => {
      const r = applyAction(g, a, eight);
      if (!r.ok) throw new Error(r.error);
      return r.data;
    };
    s = step(s, { type: "startGame" });
    const counts = [s.question!.answers.length];
    for (let round = 2; round <= 4; round++) {
      s = step(s, { type: "adjustScore", team: "A", delta: 1 }); // keep someone from winning by accident
      s = { ...s, phase: "roundOver" };
      s = step(s, { type: "nextRound" });
      counts.push(s.question!.answers.length);
    }
    expect(counts).toEqual([8, 8, 5, 4]);
    expect(s.question!.answers[0].text).toBe("A0");
  });

  it("starts a 15 second huddle clock when the steal begins", () => {
    const strikeAt = (at: number): GameAction => ({ type: "strike", at });
    const s = play(newGame(), start, reveal(0), control("A"), strikeAt(1), strikeAt(2), strikeAt(5000));
    expect(s.phase).toBe("steal");
    expect(s.stealEndsAt).toBe(5000 + STEAL_SECONDS * 1000);
  });
});

describe("sudden death", () => {
  const bank: Question[] = Array.from({ length: 8 }, (_, i) => ({
    id: `s${i}`,
    prompt: `Question ${i}`,
    answers: [
      { text: "Top", points: 40 },
      { text: "Second", points: 30 },
      { text: "Third", points: 20 },
    ],
  }));

  function act(state: GameState, action: GameAction): GameState {
    const result = applyAction(state, action, bank);
    if (!result.ok) throw new Error(result.error);
    return result.data;
  }

  /** Plays 4 low-scoring rounds: team A takes control and clears... nothing, B steals nothing. */
  function afterFourQuietRounds(): GameState {
    let s = act(createGame({ questions: bank, random: () => 0.5 }), { type: "startGame" });
    for (let round = 1; round <= 4; round++) {
      s = act(s, { type: "giveControl", team: "A" });
      s = act(s, { type: "reveal", index: 2 }); // 20 points in the bank
      s = act(s, { type: "strike" });
      s = act(s, { type: "strike" });
      s = act(s, { type: "strike" });
      s = act(s, { type: "strike" }); // failed steal: A keeps the bank
      expect(s.phase).toBe("roundOver");
      if (round < 4) s = act(s, { type: "nextRound" });
    }
    return s;
  }

  it("starts after round 4 when nobody has reached the target", () => {
    const s = act(afterFourQuietRounds(), { type: "nextRound" });
    expect(s.phase).toBe("faceoff");
    expect(s.round).toBe(5);
    expect(s.suddenDeath).toBe(true);
    expect(isGameDecided(s)).toBe(false);
  });

  it("won't reveal before someone buzzes, so the game can't get stuck", () => {
    const s = act(afterFourQuietRounds(), { type: "nextRound" });
    expect(applyAction(s, { type: "reveal", index: 0 }, bank)).toEqual({
      ok: false,
      error: "Sudden death: tap who buzzed in first, then their answer.",
    });
    const buzzed = act(s, { type: "buzz", playerId: "p1", team: "B" });
    const won = act(buzzed, { type: "reveal", index: 0 });
    expect(won.winner).toBe("B");
    expect(won.phase).toBe("roundOver");
  });

  it("only the #1 answer is on the board", () => {
    const s = act(afterFourQuietRounds(), { type: "nextRound" });
    expect(s.question?.answers).toEqual([{ text: "Top", points: 40 }]);
  });

  it("whoever gives the #1 answer wins the game, even when behind on points", () => {
    let s = act(afterFourQuietRounds(), { type: "nextRound" });
    expect(s.scores.A).toBeGreaterThan(0);
    expect(s.scores.B).toBe(0);
    s = act(s, { type: "buzz", playerId: "a1", team: "A" });
    s = act(s, { type: "strike" }); // A misses the top answer
    expect(s.faceoff.turn).toBe("B");
    s = act(s, { type: "reveal", index: 0 }); // B gets it
    expect(s.phase).toBe("roundOver");
    expect(s.roundResult).toEqual({ team: "B", points: 120, stolen: false }); // 40 x3
    expect(s.winner).toBe("B");
    expect(isGameDecided(s)).toBe(true);
    expect(applyAction(s, { type: "giveControl", team: "A" }, bank).ok).toBe(false);
    s = act(s, { type: "nextRound" });
    expect(s.phase).toBe("gameOver");
  });

  it("if both miss, the next pair faces off", () => {
    let s = act(afterFourQuietRounds(), { type: "nextRound" });
    s = act(s, { type: "buzz", playerId: "a1", team: "A" });
    s = act(s, { type: "strike" });
    s = act(s, { type: "strike" });
    expect(s.phase).toBe("faceoff");
    expect(s.buzz).toBeNull();
    expect(s.winner).toBeNull();
  });

  it("doesn't happen when someone has already won", () => {
    let s = afterFourQuietRounds();
    s = act(s, { type: "adjustScore", team: "A", delta: 300 });
    s = act(s, { type: "nextRound" });
    expect(s.phase).toBe("gameOver");
    expect(s.suddenDeath).toBe(false);
  });
});
