// The automatic host, end to end: a room where nobody is hosting.
import { describe, expect, it, vi } from "vitest";
import { TALKING_MS } from "./autopilot";
import type { Question } from "./questions";
import { RoomStore } from "./rooms";

const QUESTIONS: Question[] = Array.from({ length: 12 }, (_, i) => ({
  id: `t${i}`,
  prompt: `Question ${i}`,
  answers: [
    { text: "Apple", points: 40 },
    { text: "Banana", points: 30 },
    { text: "Cherry", points: 20 },
  ],
}));

const withAnswers = (texts: string[]) =>
  QUESTIONS.map((q) => ({ ...q, answers: texts.map((text, i) => ({ text, points: 40 - i * 10 })) }));

function setUp(answers = ["Apple", "Banana", "Cherry"]) {
  let time = 1_000_000;
  let tokens = 0;
  const store = new RoomStore(() => time, () => "GQZK", () => `token-${++tokens}`, withAnswers(answers));
  const { code } = store.createRoom();
  const ids: Record<string, string> = {};
  for (const [name, team] of [["Ann", "A"], ["Abe", "A"], ["Bea", "B"], ["Bob", "B"]] as const) {
    const joined = store.joinRoom(code, name);
    if (!joined.ok) throw new Error(joined.error);
    ids[name] = joined.data.playerId;
    store.pickTeam(code, joined.data.playerId, team);
  }
  store.hostAction(code, { type: "setAuto", mode: "on" });
  store.hostAction(code, { type: "startGame" });
  const state = () => store.getState(code)!;
  const seq = () => state().game.lastEvent.seq;
  return {
    store,
    code,
    ids,
    state,
    seq,
    say: (name: string, ...heard: string[]) => store.answer(code, ids[name], seq(), heard),
    /** Moves time along, checking as often as the server does. */
    wait: (seconds: number) => {
      for (let i = 0; i < seconds * 4; i++) {
        time += 250;
        store.runAutoHosts();
      }
    },
  };
}

/** Round 1, with Ann's team in control after she got the #1 answer. */
function setUpPlay(answers?: string[]) {
  const game = setUp(answers);
  game.store.buzz(game.code, game.ids.Ann);
  game.say("Ann", "an apple");
  game.store.choose(game.code, game.ids.Ann, game.seq(), "play");
  return game;
}

describe("automatic host", () => {
  it("reveals a spoken answer and lets the winner choose play or pass", () => {
    const { store, code, ids, state, seq, say } = setUp();
    expect(state().auto.speakerIds).toEqual([]);
    store.buzz(code, ids.Ann);
    expect(state().auto.speakerIds).toEqual([ids.Ann]);
    expect(say("Bea", "apple").ok).toBe(false); // not her turn
    expect(say("Ann", "um, apples")).toEqual({ ok: true, data: "judged" });
    expect(state().game.slots[0]?.text).toBe("Apple");
    expect(state().auto.heard).toEqual({ seq: seq(), name: "Ann", text: "um, apples" });
    expect(state().auto.deciding).toEqual({ kind: "playOrPass", playerIds: [ids.Ann] });
    expect(store.choose(code, ids.Abe, seq(), "play").ok).toBe(false);
    expect(store.choose(code, ids.Ann, seq(), "pass").ok).toBe(true);
    expect(state().game).toMatchObject({ phase: "play", controllingTeam: "B" });
  });

  it("gives a strike for a wrong answer, and none for one that's already up", () => {
    const { state, say } = setUpPlay();
    expect(say("Abe", "apple")).toEqual({ ok: true, data: "taken" });
    expect(state().game).toMatchObject({ strikes: 0, upNext: "Abe" });
    expect(say("Abe", "a shoe")).toEqual({ ok: true, data: "judged" });
    expect(state().game).toMatchObject({ strikes: 1, upNext: "Ann" });
  });

  it("gives a strike when time runs out, but waits for someone who's talking", () => {
    const { store, code, ids, state, seq, wait } = setUpPlay();
    wait(17);
    expect(state().game.strikes).toBe(0);
    store.setTalking(code, ids.Abe, seq(), true);
    wait(TALKING_MS / 1000 - 1);
    expect(state().game.strikes).toBe(0);
    wait(2);
    expect(state().game.strikes).toBe(1);
    expect(state().auto.heard).toMatchObject({ name: "Abe", text: null });
  });

  it("doesn't let anyone stall by talking forever", () => {
    const { store, code, ids, state, seq, wait } = setUpPlay();
    const turn = seq();
    for (let i = 0; i < 10; i++) {
      store.setTalking(code, ids.Abe, turn, true);
      wait(10);
    }
    expect(state().game.strikes).toBeGreaterThan(0);
  });

  it("ignores an answer that arrives after the turn has moved on", () => {
    const { store, code, ids, state, seq, wait } = setUpPlay();
    const turn = seq();
    wait(19);
    expect(state().game.strikes).toBe(1);
    expect(store.answer(code, ids.Abe, turn, ["banana"]).ok).toBe(false);
  });

  it("takes back a wrong call, even after the game has moved on", () => {
    const { store, code, state, say, wait } = setUpPlay();
    say("Abe", "shoe");
    say("Ann", "shoe");
    say("Abe", "shoe");
    expect(state().game.phase).toBe("steal");
    say("Bea", "shoe"); // the steal fails, and Ann's team wins the round
    wait(8);
    expect(state().game.phase).toBe("roundOver");
    expect(store.hostAction(code, { type: "undoCall" }).ok).toBe(true);
    expect(state().game).toMatchObject({ phase: "steal", scores: { A: 0, B: 0 } });
    expect(say("Bea", "cherry").ok).toBe(true);
    expect(state().game.roundResult).toMatchObject({ team: "B", stolen: true });
    expect(state().auto.canUndoCall).toBe(true);
  });

  it("lets a teammate answer when the player's phone has dropped out", () => {
    const { store, code, ids, state } = setUpPlay();
    store.setPlayerConnected(code, ids.Abe, false);
    expect(state().auto.speakerIds).toEqual([ids.Ann]);
  });

  it("lets a teammate buzz when the face-off player's phone has dropped out", () => {
    const { store, code, ids, state } = setUp();
    expect(store.buzz(code, ids.Abe).ok).toBe(false);
    store.setPlayerConnected(code, ids.Ann, false);
    expect(store.buzz(code, ids.Abe).ok).toBe(true);
    expect(state().auto.speakerIds).toEqual([ids.Abe]);
  });

  it("never shows the answers to anyone, and does when the host takes over", () => {
    const { store, code } = setUpPlay();
    expect(store.getHostQuestion(code)).toBeNull();
    store.hostAction(code, { type: "setAuto", mode: "paused" });
    expect(store.getHostQuestion(code)).toBeNull();
    store.hostAction(code, { type: "setAuto", mode: "off" });
    expect(store.getHostQuestion(code)?.answers).toHaveLength(3);
  });

  it("asks once to say it another way when an answer is only close", () => {
    const { state, say } = setUpPlay(["Apple", "Red banana bread", "Cherry"]);
    expect(say("Abe", "a loaf of banana")).toEqual({ ok: true, data: "closer" });
    expect(state().game.strikes).toBe(0);
    expect(say("Abe", "a loaf of banana")).toEqual({ ok: true, data: "judged" });
    expect(state().game.strikes).toBe(1);
  });

  it("waits while it's paused", () => {
    const { store, code, state, say, wait } = setUpPlay();
    store.hostAction(code, { type: "setAuto", mode: "paused" });
    wait(120);
    expect(state().game.strikes).toBe(0);
    expect(say("Abe", "banana").ok).toBe(false);
    store.hostAction(code, { type: "setAuto", mode: "on" });
    wait(10);
    expect(state().game.strikes).toBe(0); // a fresh clock
    expect(say("Abe", "banana").ok).toBe(true);
  });

  it("does nothing by itself when a person is hosting", () => {
    const { store, code, state, wait } = setUpPlay();
    store.hostAction(code, { type: "setAuto", mode: "off" });
    wait(120);
    expect(state().game).toMatchObject({ phase: "play", strikes: 0 });
  });

  it("plays a whole game, the awards and the Fast Round without a host", () => {
    const { store, code, ids, state, seq, say, wait } = setUp();
    const nameOf = (id: string) => Object.keys(ids).find((name) => ids[name] === id)!;
    const phases = new Set<string>();
    for (let i = 0; i < 2000 && state().game.fast?.stage !== "done"; i++) {
      const { game, auto } = state();
      phases.add(game.phase);
      if (game.awards?.current) phases.add("awards");
      if (game.phase === "faceoff" && !game.faceoff.turn && !game.faceoff.winner) store.buzz(code, ids[game.faceoffPlayers.A!]);
      else if (auto.speakerIds.length) {
        const next = game.fast ? "banana" : ["Apple", "Banana", "Cherry"].find((text) => !game.slots.some((s) => s?.text === text))!;
        // Player 2 can't repeat player 1's "banana" in the Fast Round.
        const speaker = nameOf(auto.speakerIds[0]);
        const result = say(speaker, next);
        if (result.ok && result.data === "taken") say(speaker, "apple");
      } else if (auto.deciding?.kind === "fastStart") store.choose(code, auto.deciding.playerIds[0], seq(), "fastStart");
      wait(1);
    }
    expect([...phases].sort()).toEqual(["awards", "faceoff", "fastRound", "gameOver", "play", "roundOver"]);
    expect(state().game.fast).toMatchObject({ stage: "done", won: true });
  });

  it("lets a person take over mid-game with the scores and board as they were", () => {
    const { store, code, state, say, wait } = setUpPlay();
    say("Abe", "banana");
    say("Ann", "shoe");
    const before = state().game;
    store.hostAction(code, { type: "setAuto", mode: "off" });
    wait(60);
    expect(state().game).toEqual({ ...before, faceoff: { ...before.faceoff, clockEndsAt: state().game.faceoff.clockEndsAt } });
    expect(store.hostAction(code, { type: "reveal", index: 2 }).ok).toBe(true); // clears the board
    expect(state().game).toMatchObject({ phase: "roundOver", scores: { A: 90, B: 0 } });
    expect(store.hostAction(code, { type: "nextRound" }).ok).toBe(true);
  });

  it("hands the game to the host instead of crashing if something goes wrong", () => {
    const { store, state, wait } = setUpPlay();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(store as unknown as { runAutoHost: () => boolean }, "runAutoHost").mockImplementation(() => {
      throw new Error("bug");
    });
    wait(1);
    expect(log).toHaveBeenCalledOnce();
    expect(state()).toMatchObject({ auto: { mode: "off" }, game: { phase: "play", bank: 40 } });
    vi.restoreAllMocks();
  });

  it("stops when everyone has gone home", () => {
    const { store, code, ids, state, wait } = setUpPlay();
    Object.values(ids).forEach((id) => store.setPlayerConnected(code, id, false));
    wait(300);
    expect(state().game.strikes).toBe(0);
  });
});

describe("phone answers while a person hosts", () => {
  function setUpHosted(answers?: string[]) {
    const game = setUpPlay(answers);
    game.store.hostAction(game.code, { type: "setAuto", mode: "off" });
    return game;
  }

  it("is on in a new room, and the host still sees every answer", () => {
    const store = new RoomStore();
    const { code } = store.createRoom();
    expect(store.getState(code)?.auto).toMatchObject({ mode: "off", phoneAnswers: true });
    store.hostAction(code, { type: "startGame" });
    expect(store.getHostQuestion(code)?.answers.length).toBeGreaterThan(0);
  });

  it("reveals an answer it's certain about", () => {
    const { store, code, state, say } = setUpHosted();
    expect(say("Abe", "bananas")).toEqual({ ok: true, data: "judged" });
    expect(state().game.slots[1]?.text).toBe("Banana");
    expect(store.getHostSaid(code)).toBeNull();
  });

  it("never gives a strike: the host decides, and sees the closest answer", () => {
    const { store, code, state, seq, say } = setUpHosted(["Apple", "Wallet", "Cherry"]);
    expect(say("Abe", "a billfold")).toEqual({ ok: true, data: "host" });
    expect(state().game.strikes).toBe(0);
    expect(store.getHostSaid(code)).toEqual({ name: "Abe", text: "a billfold", closest: 1 });
    store.hostAction(code, { type: "reveal", index: 1 });
    expect(state().auto.heard).toEqual({ seq: seq(), name: "Abe", text: "a billfold" });
    expect(store.getHostSaid(code)).toBeNull();

    expect(say("Ann", "a shoe")).toEqual({ ok: true, data: "host" });
    expect(store.getHostSaid(code)).toEqual({ name: "Ann", text: "a shoe", closest: null });
    store.hostAction(code, { type: "strike" });
    expect(state().game.strikes).toBe(1);
  });

  it("lets the host carry on without waiting for a phone", () => {
    const { store, code, ids, state, seq } = setUpHosted();
    const turn = seq();
    store.setTalking(code, ids.Abe, turn, true);
    expect(store.hostAction(code, { type: "strike" }).ok).toBe(true);
    expect(store.answer(code, ids.Abe, turn, ["banana"]).ok).toBe(false); // too late, the host already called it
    expect(state().game).toMatchObject({ strikes: 1, bank: 40 });
  });

  it("makes no moves by itself, and leaves play or pass to the host", () => {
    const { store, code, ids, state, wait, seq } = setUp();
    store.hostAction(code, { type: "setAuto", mode: "off" });
    store.buzz(code, ids.Ann);
    store.answer(code, ids.Ann, seq(), ["apple"]);
    expect(store.choose(code, ids.Ann, seq(), "play").ok).toBe(false);
    wait(120);
    expect(state().game).toMatchObject({ phase: "faceoff", faceoff: { winner: "A" } });
  });

  it("can be switched off", () => {
    const { store, code, state, say } = setUpHosted();
    store.hostAction(code, { type: "setPhoneAnswers", on: false });
    expect(state().auto.speakerIds).toEqual([]);
    expect(say("Abe", "banana").ok).toBe(false);
  });
});
