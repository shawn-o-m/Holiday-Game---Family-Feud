import { describe, expect, it } from "vitest";
import { MAX_PLAYERS, RoomStore, cleanPlayerName } from "./rooms";

// A store with predictable codes, tokens and clock, so tests are repeatable.
function makeStore(codes = ["GQZK", "BCDF", "HJKM"]) {
  let time = 0;
  let tokenCount = 0;
  const queue = [...codes];
  const store = new RoomStore(
    () => time,
    () => queue.shift() ?? "ZZZZ",
    () => `token-${++tokenCount}`,
  );
  return { store, advance: (ms: number) => (time += ms) };
}

function mustJoin(store: RoomStore, code: string, name: string, token?: string) {
  const result = store.joinRoom(code, name, token);
  if (!result.ok) throw new Error(result.error);
  return result.data;
}

describe("cleanPlayerName", () => {
  it("trims and collapses spaces", () => {
    expect(cleanPlayerName("  Aunt   Linda ")).toBe("Aunt Linda");
  });

  it("rejects empty and too-long names", () => {
    expect(cleanPlayerName("   ")).toBeNull();
    expect(cleanPlayerName("x".repeat(17))).toBeNull();
  });
});

describe("RoomStore", () => {
  it("creates rooms with unique codes", () => {
    const { store } = makeStore(["GQZK", "GQZK", "BCDF"]);
    expect(store.createRoom().code).toBe("GQZK");
    expect(store.createRoom().code).toBe("BCDF"); // the duplicate was skipped
  });

  it("lets a player join with a lowercase code and shows them in the state", () => {
    const { store } = makeStore();
    const { code } = store.createRoom();
    mustJoin(store, " gqzk ", "Grandma");
    expect(store.getState(code)?.players).toEqual([
      { id: expect.any(String), name: "Grandma", team: null, connected: true },
    ]);
  });

  it("never exposes secret tokens in the room state", () => {
    const { store } = makeStore();
    const { code, hostToken } = store.createRoom();
    const { playerToken } = mustJoin(store, code, "Grandma");
    const json = JSON.stringify(store.getState(code));
    expect(json).not.toContain(hostToken);
    expect(json).not.toContain(playerToken);
  });

  it("rejects unknown rooms, bad names and duplicate names", () => {
    const { store } = makeStore();
    const { code } = store.createRoom();
    expect(store.joinRoom("BCDF", "Bob").ok).toBe(false);
    expect(store.joinRoom(code, "").ok).toBe(false);
    mustJoin(store, code, "Bob");
    expect(store.joinRoom(code, "bob").ok).toBe(false);
  });

  it("rejects players once the room is full", () => {
    const { store } = makeStore();
    const { code } = store.createRoom();
    for (let i = 0; i < MAX_PLAYERS; i++) mustJoin(store, code, `Player ${i}`);
    expect(store.joinRoom(code, "One too many").ok).toBe(false);
  });

  it("lets a player rejoin as themselves with their token", () => {
    const { store } = makeStore();
    const { code } = store.createRoom();
    const first = mustJoin(store, code, "Grandma");
    store.pickTeam(code, first.playerId, "A");
    store.setPlayerConnected(code, first.playerId, false);

    const again = mustJoin(store, code, "Grandma", first.playerToken);
    expect(again.playerId).toBe(first.playerId);
    expect(store.getState(code)?.players).toEqual([
      { id: first.playerId, name: "Grandma", team: "A", connected: true },
    ]);
  });

  it("lets players pick and switch teams", () => {
    const { store } = makeStore();
    const { code } = store.createRoom();
    const { playerId } = mustJoin(store, code, "Grandma");
    expect(store.pickTeam(code, playerId, "A").ok).toBe(true);
    expect(store.pickTeam(code, playerId, "B").ok).toBe(true);
    expect(store.getState(code)?.players[0].team).toBe("B");
    expect(store.pickTeam(code, "not-a-player", "A").ok).toBe(false);
  });

  it("only lets the real host resume a room", () => {
    const { store } = makeStore();
    const { code, hostToken } = store.createRoom();
    expect(store.resumeHost(code, "wrong").ok).toBe(false);
    expect(store.resumeHost(code.toLowerCase(), hostToken).ok).toBe(true);
  });

  it("removes rooms that have been idle too long, and keeps active ones", () => {
    const { store, advance } = makeStore();
    const idle = store.createRoom().code;
    advance(1000);
    const active = store.createRoom().code;
    advance(1000);
    mustJoin(store, active, "Grandma"); // activity keeps the room alive

    expect(store.removeIdleRooms(1500)).toEqual([idle]);
    expect(store.hasRoom(idle)).toBe(false);
    expect(store.hasRoom(active)).toBe(true);
  });
});
