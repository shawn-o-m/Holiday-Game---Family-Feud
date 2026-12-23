import { describe, expect, it } from "vitest";
import { applyFastAction, createFastRound, type FastAction, type FastRound, publicFastRound } from "./fastRound";
import { applyAction, createGame, type GameState } from "./game";
import type { Question } from "./questions";

// Five questions; answer i is worth 40, 30, 20, 10 points.
const questions: Question[] = [1, 2, 3, 4, 5].map((n) => ({
  id: `f${n}`,
  prompt: `Question ${n}`,
  answers: ["A", "B", "C", "D"].map((text, i) => ({ text: `${text}${n}`, points: 40 - i * 10 })),
}));

function run(f: FastRound, ...actions: FastAction[]) {
  for (const action of actions) {
    const result = applyFastAction(f, action);
    if (!result.ok) throw new Error(result.error);
    f = result.data.fast;
  }
  return f;
}
const answers = (...indexes: (number | null)[]): FastAction[] => indexes.map((index) => ({ type: "fastAnswer", index }));
const reveal = (n: number): FastAction[] => Array.from({ length: n }, () => ({ type: "fastRevealNext" }));

describe("Fast Round", () => {
  it("lets a player pass and come back to a question if there's time", () => {
    let f = run(createFastRound("A", questions), { type: "fastPickPlayer", name: "Ann" }, { type: "fastStartClock", now: 0 });
    f = run(f, { type: "fastPass" }); // skip question 1 for now
    expect(publicFastRound(f).prompt).toBe("Question 2");
    f = run(f, ...answers(0, 1, 2, 3)); // questions 2 to 5
    expect(publicFastRound(f)).toMatchObject({ prompt: "Question 1", current: 0, answered: 4 });
    expect(applyFastAction(f, { type: "fastPass" }).ok).toBe(false); // the last one can't be passed
    f = run(f, ...answers(0)); // back to question 1
    expect(f.stage).toBe("reveal");
    expect(f.answers[0]).toEqual([0, 0, 1, 2, 3]);
  });

  it("a passed question counts as no answer if time runs out", () => {
    let f = run(createFastRound("A", questions), { type: "fastPickPlayer", name: "Ann" }, { type: "fastStartClock", now: 0 });
    f = run(f, { type: "fastPass" }, ...answers(0, 0), { type: "fastTimeUp" });
    expect(f.answers[0]).toEqual([null, 0, 0, null, null]);
  });

  it("runs player 1: pick, clock, five answers, then a reveal one by one", () => {
    let f = run(createFastRound("A", questions), { type: "fastPickPlayer", name: "Ann" }, { type: "fastStartClock", now: 1000 });
    expect(f.clockEndsAt).toBe(21_000); // 20 seconds for player 1
    expect(publicFastRound(f).prompt).toBe("Question 1");

    f = run(f, ...answers(3, 3, 3, null, 3));
    expect(f.stage).toBe("reveal");
    expect(publicFastRound(f).rows.every(([a]) => a === null)).toBe(true); // nothing showing yet

    f = run(f, ...reveal(2));
    expect(publicFastRound(f).rows.slice(0, 3).map(([a]) => a)).toEqual([
      { text: "D1", points: 10 },
      { text: "D2", points: 10 },
      null,
    ]);
    expect(publicFastRound(f).total).toBe(20);

    f = run(f, ...reveal(3));
    expect(f).toMatchObject({ turn: 0, stage: "reveal", shown: 5 }); // all five stay up on the TV
    expect(publicFastRound(f).total).toBe(40);

    f = run(f, ...reveal(1)); // "Bring in player 2"
    expect(f).toMatchObject({ turn: 1, stage: "pickPlayer" });
    expect(publicFastRound(f).rows[3][0]).toBeNull(); // covered while player 2 plays
    expect(publicFastRound(f).total).toBe(40); // but the total stays
  });

  it("covers player 1's answers for player 2 and refuses repeats", () => {
    let f = run(createFastRound("A", questions), { type: "fastPickPlayer", name: "Ann" }, { type: "fastStartClock", now: 0 });
    f = run(f, ...answers(1, 1, 1, 1, 1), ...reveal(6));
    expect(applyFastAction(f, { type: "fastPickPlayer", name: "Ann" })).toMatchObject({ ok: false });
    f = run(f, { type: "fastPickPlayer", name: "Ben" }, { type: "fastStartClock", now: 0 });
    expect(f.clockEndsAt).toBe(25_000); // 25 seconds for player 2
    expect(applyFastAction(f, { type: "fastAnswer", index: 1 })).toEqual({
      ok: false,
      error: "Player 1 already said that. Ask for another answer.",
    });
    expect(applyFastAction(f, { type: "fastDuplicate" })).toMatchObject({ ok: true, data: { event: "fastDuplicate" } });

    // Time runs out after two answers: the rest count as zero.
    f = run(f, ...answers(2, 3), { type: "fastTimeUp" });
    expect(f.answers[1]).toEqual([2, 3, null, null, null]);
    // During player 2's reveal, player 1's answers show again (150 points).
    expect(publicFastRound(f).total).toBe(150);
    f = run(f, ...reveal(5));
    expect(publicFastRound(f)).toMatchObject({ stage: "done", total: 180, won: false });
  });

  it("wins as soon as the total reaches 200", () => {
    let f = run(createFastRound("B", questions), { type: "fastPickPlayer", name: "Ann" }, { type: "fastStartClock", now: 0 });
    f = run(f, ...answers(0, 0, 0, 0, 0), ...reveal(4)); // 160 so far
    const result = applyFastAction(f, { type: "fastRevealNext" });
    expect(result).toMatchObject({ ok: true, data: { event: "fastWin" } });
    if (result.ok) expect(publicFastRound(result.data.fast)).toMatchObject({ stage: "done", total: 200, won: true });
  });

  it("starts from the end of the main game with the winning team", () => {
    let game: GameState = { ...createGame({ questions: [...questions, ...questions.map((q) => ({ ...q, id: `x${q.id}` }))] }) };
    expect(applyAction(game, { type: "startFastRound" }, questions)).toMatchObject({ ok: false });
    game = { ...game, phase: "gameOver", scores: { A: 120, B: 310 } };
    const all = [...questions, ...questions.map((q) => ({ ...q, id: `x${q.id}` }))];
    const result = applyAction(game, { type: "startFastRound" }, all);
    if (!result.ok) throw new Error(result.error);
    expect(result.data.phase).toBe("fastRound");
    expect(result.data.fast).toMatchObject({ team: "B", stage: "pickPlayer" });
    expect(result.data.upcoming).toHaveLength(5);
    expect(applyAction({ ...game, scores: { A: 300, B: 300 } }, { type: "startFastRound" }, all)).toMatchObject({ ok: false });
  });
});
