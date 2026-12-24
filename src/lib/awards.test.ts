import { describe, expect, it } from "vitest";
import { addMoment, MAX_MISSES } from "./awards";
import { createGame, type GameState } from "./game";
import { hostGuide } from "./hostGuide";
import type { HostAction, TeamId } from "./protocol";
import { RoomStore } from "./rooms";
import type { Question } from "./questions";

const question = (id: string, points: number[]): Question => ({
  id,
  prompt: `Prompt ${id}`,
  answers: points.map((p, i) => ({ text: `${id} answer ${i + 1}`, points: p })),
});
// Every question is the same shape, so the shuffled order doesn't matter.
const QUESTIONS = Array.from({ length: 12 }, (_, i) => question(`q${i}`, [40, 30, 20, 10]));

/** Ann and Cat play for A, Ben and Dan for B. Round 1 has started. */
function room() {
  let codes = 0;
  const store = new RoomStore(Date.now, () => ["GQZK", "BCDF"][codes++], undefined, QUESTIONS);
  const { code } = store.createRoom();
  const ids: Record<string, string> = {};
  for (const [name, team] of [["Ann", "A"], ["Ben", "B"], ["Cat", "A"], ["Dan", "B"]] as [string, TeamId][]) {
    const joined = store.joinRoom(code, name);
    if (!joined.ok) throw new Error(joined.error);
    ids[name] = joined.data.playerId;
    store.pickTeam(code, ids[name], team);
  }
  const act = (...actions: HostAction[]) => {
    for (const action of actions) {
      const result = store.hostAction(code, action);
      if (!result.ok) throw new Error(`${action.type}: ${result.error}`);
    }
  };
  act({ type: "startGame" });
  const state = () => store.getState(code)!;
  const finish = () => act({ type: "adjustScore", team: "A", delta: 300 }, { type: "nextRound" });
  return { store, code, ids, act, state, awards: () => state().game.awards!, finish };
}

const strike: HostAction = { type: "strike" };
const reveal = (index: number): HostAction => ({ type: "reveal", index });

/** Ann gets #2, Ben misses, A plays, Cat and Ann and Cat strike out, then B answers. */
const toSteal: HostAction[] = [
  { type: "hostBuzz", team: "A" }, reveal(1), strike,
  { type: "playOrPass", choice: "play" }, strike, strike, strike,
];

describe("awards", () => {
  it("give best answer to whoever said the biggest one, with their selfie", () => {
    const { act, awards, finish, ids } = room();
    act({ type: "hostBuzz", team: "A" }, reveal(1), reveal(0)); // Ann 30, then Ben 40
    act({ type: "playOrPass", choice: "play" }, reveal(2), reveal(3)); // clears the board
    finish();
    act({ type: "giveAward", award: "bestAnswer" });
    expect(awards().current).toMatchObject({ winner: "Ben", team: "B", points: 40, playerIds: [ids.Ben] });
    expect(awards().current!.answer).toMatch(/answer 1$/);
  });

  it("give biggest steal to the whole team, for the points they won", () => {
    const { act, awards, finish, ids } = room();
    act(...toSteal, reveal(0));
    finish();
    act({ type: "giveAward", award: "biggestSteal" });
    expect(awards().current).toMatchObject({
      winner: "Team Snowflake", team: "B", points: 30, answer: null, playerIds: [ids.Ben, ids.Dan],
    });
  });

  it("don't count the stealing answer or answers shown after the round as anyone's best answer", () => {
    const { act, awards, finish } = room();
    act(...toSteal, reveal(0), reveal(2), reveal(3));
    finish();
    act({ type: "giveAward", award: "bestAnswer" });
    expect(awards().current).toMatchObject({ winner: "Ann", points: 30 });
  });

  it("give funniest miss to the one with the most laughs, one per player", () => {
    const { act, awards, finish, store, code, ids } = room();
    act({ type: "hostBuzz", team: "A" }, reveal(1));
    store.laugh(code, ids.Dan); // Ann was right, so this isn't about a miss
    act(strike); // Ben misses
    store.laugh(code, ids.Ann);
    store.laugh(code, ids.Ann);
    store.laugh(code, ids.Ann);
    act({ type: "playOrPass", choice: "play" }, strike); // Cat misses
    store.laugh(code, ids.Ann);
    store.laugh(code, ids.Dan);
    act(strike, strike, strike);
    finish();
    act({ type: "giveAward", award: "funniestMiss" });
    expect(awards().current).toMatchObject({ winner: "Cat", laughs: 2, points: null, answer: null });
  });

  it("can go to a whole team for a failed steal", () => {
    const { act, awards, finish, store, code, ids } = room();
    act(...toSteal, strike);
    store.laugh(code, ids.Ann);
    finish();
    act({ type: "giveAward", award: "funniestMiss" });
    expect(awards().current).toMatchObject({ winner: "Team Snowflake", laughs: 1, playerIds: [ids.Ben, ids.Dan] });
  });

  it("go to whoever missed the most if nobody laughed", () => {
    const { act, awards, finish } = room();
    act(...toSteal, strike); // Ben once, Ann once, Cat twice
    finish();
    expect(awards().left).toEqual(["bestAnswer", "funniestMiss"]); // nobody stole
    act({ type: "giveAward", award: "funniestMiss" });
    expect(awards().current).toMatchObject({ winner: "Cat", laughs: 0 });
  });

  it("ignore laughs once the next question is up", () => {
    const { act, store, code, ids, awards, finish } = room();
    act(...toSteal, strike, { type: "nextRound" });
    store.laugh(code, ids.Ann);
    act({ type: "giveControl", team: "A" }, strike, strike, strike, strike);
    finish();
    act({ type: "giveAward", award: "funniestMiss" });
    expect(awards().current!.laughs).toBe(0);
  });

  it("forget an undone answer, and answers to a skipped question", () => {
    const { act, awards, finish } = room();
    act({ type: "hostBuzz", team: "A" }, reveal(0), { type: "undo" }, strike); // Ann really missed
    act({ type: "skipQuestion" });
    act({ type: "hostBuzz", team: "B" }, reveal(2), { type: "skipQuestion" }); // Ben's answer is thrown out
    act({ type: "giveControl", team: "A" }, strike, strike, strike, strike);
    finish();
    expect(awards().left).toEqual(["funniestMiss"]);
    act({ type: "giveAward", award: "funniestMiss" });
    expect(awards().current!.winner).toBe("Ann"); // the undone right answer became a miss
  });

  it("come only after the final scores, and a new game starts clean", () => {
    const { act, awards, finish, state, store, code } = room();
    expect(state().game.awards).toBeNull();
    expect(store.hostAction(code, { type: "giveAward", award: "bestAnswer" }).ok).toBe(false);
    act(...toSteal, strike);
    finish();
    act({ type: "giveAward", award: "bestAnswer" }, { type: "closeAwards" });
    expect(awards().current).toBeNull();
    act({ type: "newGame" }, { type: "startGame" }, { type: "giveControl", team: "A" }, strike, strike, strike, strike);
    finish();
    expect(awards()).toMatchObject({ current: null, left: ["funniestMiss"] });
  });

  it("don't get in the way of the Fast Round", () => {
    const { act, finish, state } = room();
    act(...toSteal, strike);
    finish();
    act({ type: "giveAward", award: "bestAnswer" }, { type: "startFastRound" });
    expect(state().game).toMatchObject({ phase: "fastRound", awards: null });
  });

  it("keep a limited number of misses", () => {
    let game: GameState = { ...createGame({ questions: QUESTIONS }), phase: "play", question: QUESTIONS[0], controllingTeam: "A" };
    for (let i = 0; i < MAX_MISSES + 5; i++) {
      const after: GameState = { ...game, lastEvent: { seq: i + 1, type: "strike" } };
      game = { ...after, moments: addMoment(game, after, { id: `p${i}`, team: "A" }) };
    }
    expect(game.moments).toHaveLength(MAX_MISSES);
    expect(game.moments.at(-1)!.playerId).toBe(`p${MAX_MISSES + 4}`);
  });

  it("guide the host through them, then on to the Fast Round", () => {
    const { act, finish, state } = room();
    const primary = () => hostGuide(state()).actions.find((a) => a.primary)?.label;
    act(...toSteal, reveal(0));
    finish();
    expect(primary()).toBe("🏆 Show best answer");
    act({ type: "giveAward", award: "bestAnswer" });
    expect(primary()).toBe("🏆 Show biggest steal");
    act({ type: "giveAward", award: "biggestSteal" });
    expect(primary()).toBe("🏆 Show funniest miss");
    act({ type: "giveAward", award: "funniestMiss" });
    expect(primary()).toBe("Back to the final scores");
    act({ type: "closeAwards" });
    expect(primary()).toBe("Play the Fast Round");
  });
});
