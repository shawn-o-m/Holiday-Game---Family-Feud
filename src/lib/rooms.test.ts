import { describe, expect, it } from "vitest";
import { MAX_PLAYERS, PHOTO_GRACE_MS, RoomStore, WELCOME_MS, cleanPlayerName } from "./rooms";
import { HOST_ID } from "./protocol";
import { TEAM_INTRO_MS } from "./walkOn";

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

  it("plays the host's welcome, then starts round 1 by itself", () => {
    const { store, advance } = makeStore();
    const { code } = store.createRoom();
    expect(store.hostAction(code, { type: "playWelcome" }).ok).toBe(true);
    store.hostAction(code, { type: "startGame" }); // an accidental double tap
    advance(WELCOME_MS - 1);
    expect(store.finishWelcomes()).toEqual([]);
    expect(store.getState(code)).toMatchObject({ welcomePlayedMs: WELCOME_MS - 1, game: { phase: "lobby" } });
    advance(1);
    expect(store.finishWelcomes()).toEqual([code]);
    expect(store.getState(code)).toMatchObject({ welcomePlayedMs: null, game: { phase: "faceoff", round: 1 } });
    expect(store.finishWelcomes()).toEqual([]);
    expect(store.hostAction(code, { type: "playWelcome" }).ok).toBe(false); // too late: the game is on
  });

  it("remembers whether a TV is really playing the welcome", () => {
    const { store } = makeStore();
    const { code } = store.createRoom();
    store.setWelcomeSound(code, true); // no welcome yet: ignored
    store.hostAction(code, { type: "playWelcome" });
    expect(store.getState(code)?.welcomeSound).toBeNull();
    store.setWelcomeSound(code, false);
    expect(store.getState(code)?.welcomeSound).toBe("failed");
    store.setWelcomeSound(code, true); // a second TV managed it
    store.setWelcomeSound(code, false);
    expect(store.getState(code)?.welcomeSound).toBe("playing");
    store.hostAction(code, { type: "cancelWelcome" });
    store.hostAction(code, { type: "playWelcome" });
    expect(store.getState(code)?.welcomeSound).toBeNull();
  });

  it("lets the host skip or stop the welcome", () => {
    const { store, advance } = makeStore();
    const { code } = store.createRoom();
    store.hostAction(code, { type: "playWelcome" });
    advance(3000);
    store.hostAction(code, { type: "cancelWelcome" });
    advance(WELCOME_MS);
    expect(store.finishWelcomes()).toEqual([]);
    expect(store.getState(code)).toMatchObject({ welcomePlayedMs: null, game: { phase: "lobby" } });
    store.hostAction(code, { type: "playWelcome" });
    advance(3000);
    store.hostAction(code, { type: "startGame" });
    expect(store.getState(code)).toMatchObject({ welcomePlayedMs: null, game: { phase: "faceoff" } });
  });

  it("lets a player join with a lowercase code and shows them in the state", () => {
    const { store } = makeStore();
    const { code } = store.createRoom();
    mustJoin(store, " gqzk ", "Grandma");
    expect(store.getState(code)?.players).toEqual([
      { id: expect.any(String), name: "Grandma", team: null, connected: true, photo: null, nickname: null, entrance: null },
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
      { id: first.playerId, name: "Grandma", team: "A", connected: true, photo: null, nickname: null, entrance: null },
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

describe("RoomStore gameplay helpers", () => {
  function gameRoom() {
    const { store } = makeStore();
    const { code } = store.createRoom();
    const ids = ["Ann", "Ben", "Cat", "Dan"].map((name, i) => {
      const { playerId } = mustJoin(store, code, name);
      store.pickTeam(code, playerId, i % 2 === 0 ? "A" : "B"); // Ann, Cat → A; Ben, Dan → B
      return playerId;
    });
    store.hostAction(code, { type: "startGame" });
    return { store, code, ids };
  }

  it("undoes host actions one step at a time", () => {
    const { store, code } = gameRoom();
    store.hostAction(code, { type: "reveal", index: 0 });
    store.hostAction(code, { type: "strike" });
    const before = store.getState(code)!.game;
    expect(store.hostAction(code, { type: "undo" }).ok).toBe(true);
    const after = store.getState(code)!.game;
    expect(after.faceoffStrikes).toBe(before.faceoffStrikes - 1);
    expect(after.slots[0]).not.toBeNull(); // the reveal is still there
    expect(after.lastEvent.type).toBe("undo");
    expect(after.lastEvent.seq).toBeGreaterThan(before.lastEvent.seq);
  });

  it("can undo a buzz, and says so when there's nothing left to undo", () => {
    const { store, code, ids } = gameRoom();
    store.buzz(code, ids[1]);
    store.hostAction(code, { type: "undo" });
    expect(store.getState(code)!.game.buzz).toBeNull();
    store.hostAction(code, { type: "undo" }); // undoes startGame
    expect(store.getState(code)!.game.phase).toBe("lobby");
    expect(store.hostAction(code, { type: "undo" })).toEqual({ ok: false, error: "There's nothing to undo." });
  });

  it("names who faces off each round and who answers next", () => {
    const { store, code } = gameRoom();
    expect(store.getState(code)!.game.faceoffPlayers).toEqual({ A: "Ann", B: "Ben" });
    store.hostAction(code, { type: "reveal", index: 0 });
    store.hostAction(code, { type: "giveControl", team: "A" });
    expect(store.getState(code)!.game.upNext).toBe("Cat"); // Ann already answered in the face-off
    store.hostAction(code, { type: "strike" });
    expect(store.getState(code)!.game.upNext).toBe("Ann"); // back to the start
    store.hostAction(code, { type: "undo" });
    expect(store.getState(code)!.game.upNext).toBe("Cat");
  });

  // Three a side. Team A: Ann, Cat, Eve. Team B: Ben, Dan, Fay.
  const bigRoom = () => {
    const { store } = makeStore();
    const { code } = store.createRoom();
    ["Ann", "Ben", "Cat", "Dan", "Eve", "Fay"].forEach((name, i) => {
      store.pickTeam(code, mustJoin(store, code, name).playerId, i % 2 === 0 ? "A" : "B");
    });
    store.hostAction(code, { type: "startGame" });
    const game = () => store.getState(code)!.game;
    const act = (action: Parameters<typeof store.hostAction>[1]) =>
      expect(store.hostAction(code, action)).toEqual({ ok: true, data: null });
    return { store, code, game, act };
  };

  it("moves past the face-off player when their team plays", () => {
    const { game, act } = bigRoom();
    act({ type: "hostBuzz", team: "A" });
    act({ type: "reveal", index: 0 }); // Ann gets the top answer
    act({ type: "playOrPass", choice: "play" });
    expect(game().upNext).toBe("Cat");
  });

  it("moves past the other team's face-off player on a pass", () => {
    const { game, act } = bigRoom();
    act({ type: "hostBuzz", team: "A" });
    act({ type: "reveal", index: 0 });
    act({ type: "playOrPass", choice: "pass" });
    expect(game().upNext).toBe("Dan");
  });

  it("carries on from the last pair when the first pair both miss", () => {
    const { game, act } = bigRoom();
    act({ type: "hostBuzz", team: "A" });
    act({ type: "strike" }); // Ann
    act({ type: "strike" }); // Ben
    expect(game().faceoffPlayers).toEqual({ A: "Cat", B: "Dan" });
    act({ type: "reveal", index: 0 }); // Cat
    act({ type: "playOrPass", choice: "play" });
    expect(game().upNext).toBe("Eve");
  });

  it("starts each round after that round's face-off player, whatever happened before", () => {
    const { game, act } = bigRoom();
    act({ type: "giveControl", team: "A" });
    act({ type: "strike" });
    act({ type: "strike" });
    act({ type: "strike" });
    act({ type: "strike" }); // the steal fails
    act({ type: "nextRound" });
    expect(game().faceoffPlayers).toEqual({ A: "Cat", B: "Dan" });
    act({ type: "giveControl", team: "A" });
    expect(game().upNext).toBe("Eve");
  });

  it("keeps the turn when someone joins mid-round, and adds them next round", () => {
    const { store, code, game, act } = bigRoom();
    act({ type: "giveControl", team: "A" });
    act({ type: "strike" });
    act({ type: "strike" });
    expect(game().upNext).toBe("Ann");
    store.pickTeam(code, mustJoin(store, code, "Gus").playerId, "A");
    expect(game().upNext).toBe("Ann");
    act({ type: "strike" });
    act({ type: "strike" });
    act({ type: "nextRound" });
    act({ type: "giveControl", team: "A" }); // Cat faced off
    act({ type: "strike" }); // Eve
    expect(game().upNext).toBe("Gus");
  });

  it("only lets this round's face-off players buzz", () => {
    const { store, code, ids } = gameRoom();
    expect(store.buzz(code, ids[2])).toEqual({ ok: false, error: "It's Ann's turn to face off." }); // Cat
    expect(store.buzz(code, ids[0]).ok).toBe(true); // Ann
  });

  it("lets the host buzz in for a team's face-off player", () => {
    const { store, code, ids } = gameRoom();
    expect(store.hostAction(code, { type: "hostBuzz", team: "B" }).ok).toBe(true);
    expect(store.getState(code)!.game.buzz).toEqual({ playerId: ids[1], name: "Ben", team: "B" });
    expect(store.hostAction(code, { type: "hostBuzz", team: "A" })).toEqual({
      ok: false,
      error: "Someone already buzzed in.",
    });
  });

  it("lets a late arrival pick a team mid-game, but not switch", () => {
    const { store, code } = gameRoom();
    const { playerId } = mustJoin(store, code, "Eve");
    expect(store.pickTeam(code, playerId, "B").ok).toBe(true);
    expect(store.getState(code)!.players.find((p) => p.name === "Eve")!.team).toBe("B");
    expect(store.pickTeam(code, playerId, "A")).toEqual({ ok: false, error: "Teams are locked once the game starts." });
  });

  it("renames teams, within limits", () => {
    const { store, code } = gameRoom();
    expect(store.hostAction(code, { type: "renameTeam", team: "A", name: "  The   Smiths " }).ok).toBe(true);
    expect(store.getState(code)!.teams.A.name).toBe("The Smiths");
    expect(store.hostAction(code, { type: "renameTeam", team: "B", name: "" }).ok).toBe(false);
  });
});

describe("walk-ons", () => {
  const hosts = new Map<string, { hostToken: string }>();

  /** Two families: Ann and Cy against Bob. */
  function lobby() {
    const { store, advance } = makeStore();
    const room = store.createRoom();
    const { code } = room;
    hosts.set(code, room);
    const join = (name: string, team: "A" | "B") => {
      const { playerId } = mustJoin(store, code, name);
      store.pickTeam(code, playerId, team);
      return playerId;
    };
    const [ann, bob, cy] = [join("Ann", "A"), join("Bob", "B"), join("Cy", "A")];
    const walkOn = () => store.getState(code)!.walkOn;
    return { store, advance, code, join, ann, bob, cy, walkOn };
  }

  it("follow the welcome, one family at a time, and then round 1 starts", () => {
    const { store, advance, code, ann, bob, cy, walkOn } = lobby();
    store.hostAction(code, { type: "playWelcome" });
    advance(WELCOME_MS);
    expect(store.finishWelcomes()).toEqual([code]);
    expect(store.getState(code)).toMatchObject({ welcomePlayedMs: null, game: { phase: "lobby" } });
    expect(walkOn()).toMatchObject({ playerId: ann, nextPlayerId: cy, number: 1, total: 3, firstOfTeam: true, playedMs: 0 });

    advance(walkOn()!.ms - 1);
    expect(store.runWalkOns()).toEqual([]);
    advance(1);
    expect(store.runWalkOns()).toEqual([code]);
    expect(walkOn()).toMatchObject({ playerId: cy, number: 2, firstOfTeam: false });
    advance(walkOn()!.ms);
    store.runWalkOns();
    expect(walkOn()).toMatchObject({ playerId: bob, nextPlayerId: null, firstOfTeam: true });
    advance(walkOn()!.ms);
    expect(store.runWalkOns()).toEqual([code]);
    expect(store.getState(code)).toMatchObject({ walkOn: null, game: { phase: "faceoff", round: 1 } });
  });

  it("use each player's choices, and surprise everyone else", () => {
    const { store, advance, code, ann, walkOn } = lobby();
    expect(store.setWalkOn(code, ann, "  The  Gravy Boss ", "spy").ok).toBe(true);
    expect(store.setWalkOn(code, ann, "x".repeat(25), "spy").ok).toBe(false);
    expect(store.getState(code)!.players[0]).toMatchObject({ nickname: "The Gravy Boss", entrance: "spy" });
    store.hostAction(code, { type: "startWalkOns" });
    expect(walkOn()!.entrance).toBe("spy");
    store.setWalkOn(code, ann, "", "disco"); // too late for this entrance
    expect(walkOn()!.entrance).toBe("spy");
    advance(walkOn()!.ms);
    store.runWalkOns();
    expect(walkOn()!.entrance).toBeTruthy();
  });

  it("can be skipped one at a time, without a double tap or a late tap skipping two", () => {
    const { store, advance, code, cy, walkOn } = lobby();
    store.hostAction(code, { type: "startWalkOns" });
    const first = walkOn()!.id;
    store.hostAction(code, { type: "nextWalkOn", id: first });
    expect(walkOn()!.number).toBe(1); // tapped together with the button before it
    advance(1000);
    store.hostAction(code, { type: "nextWalkOn", id: first });
    store.hostAction(code, { type: "nextWalkOn", id: first });
    expect(walkOn()).toMatchObject({ playerId: cy, number: 2 });
  });

  it("can be skipped, stopped or switched off", () => {
    const { store, advance, code, walkOn } = lobby();
    store.hostAction(code, { type: "startWalkOns" });
    store.hostAction(code, { type: "startGame" }); // an accidental double tap
    expect(walkOn()).not.toBeNull();
    store.hostAction(code, { type: "cancelWelcome" });
    expect(store.getState(code)).toMatchObject({ walkOn: null, game: { phase: "lobby" } });

    store.hostAction(code, { type: "startWalkOns" });
    advance(2000);
    store.hostAction(code, { type: "startGame" });
    expect(store.getState(code)).toMatchObject({ walkOn: null, game: { phase: "faceoff" } });

    store.hostAction(code, { type: "undo" });
    store.hostAction(code, { type: "setWalkOns", on: false });
    store.hostAction(code, { type: "playWelcome" });
    advance(WELCOME_MS);
    store.finishWelcomes();
    expect(store.getState(code)).toMatchObject({ walkOn: null, game: { phase: "faceoff" } });
  });

  it("can be skipped right after they start by themselves", () => {
    const { store, advance, code } = lobby();
    store.hostAction(code, { type: "playWelcome" });
    advance(WELCOME_MS);
    store.finishWelcomes();
    store.hostAction(code, { type: "startGame" });
    expect(store.getState(code)!.game.phase).toBe("faceoff");
  });

  it("include someone who picks a team while they're going on", () => {
    const { store, code, join, walkOn } = lobby();
    store.hostAction(code, { type: "startWalkOns" });
    join("Dee", "A");
    expect(walkOn()!.total).toBe(4);
  });

  it("start each family with the host's character, if the host took a selfie", () => {
    const { store, advance, code, ann, bob, cy, walkOn } = lobby();
    const { hostToken } = hosts.get(code)!;
    expect(store.setHostPhoto(code, hostToken, "data:image/jpeg;base64,/9j/4AAQ", "showhost").ok).toBe(true);
    store.hostAction(code, { type: "startWalkOns" });
    const steps: unknown[] = [];
    const ids = new Set<number>();
    while (walkOn()) {
      const { id, playerId, introducing, firstOfTeam, ms } = walkOn()!;
      steps.push([introducing ? "family" : "player", playerId]);
      ids.add(id);
      expect(firstOfTeam).toBe(introducing); // the family's name is only called once
      expect(ms).toBe(introducing ? TEAM_INTRO_MS : 6500);
      advance(ms);
      store.runWalkOns();
    }
    expect(steps).toEqual([["family", ann], ["player", ann], ["player", cy], ["family", bob], ["player", bob]]);
    expect(ids.size).toBe(5);
    expect(store.getState(code)!.game).toMatchObject({ phase: "faceoff", round: 1 });
  });

  it("carry on if the host removes their selfie halfway through", () => {
    const { store, advance, code, ann, cy, bob, walkOn } = lobby();
    const { hostToken } = hosts.get(code)!;
    store.setHostPhoto(code, hostToken, "data:image/jpeg;base64,/9j/4AAQ");
    store.hostAction(code, { type: "startWalkOns" });
    expect(walkOn()!.introducing).toBe(true);
    store.setHostPhoto(code, hostToken, null);
    const seen: string[] = [];
    for (let i = 0; i < 3; i++) {
      advance(walkOn()!.ms);
      store.runWalkOns();
      expect(walkOn()!.introducing).toBe(false);
      seen.push(walkOn()!.playerId);
    }
    expect(seen).toEqual([ann, cy, bob]);
  });

  it("let the host take back a nickname, and lock once the game starts", () => {
    const { store, code, ann } = lobby();
    store.setWalkOn(code, ann, "Rude Name", "rock");
    store.hostAction(code, { type: "clearNickname", playerId: ann });
    expect(store.getState(code)!.players[0]).toMatchObject({ nickname: null, entrance: "rock" });
    store.hostAction(code, { type: "startGame" });
    expect(store.setWalkOn(code, ann, "Ann the Late", null).ok).toBe(false);
  });
});

describe("player selfies", () => {
  const SELFIE = "data:image/jpeg;base64,/9j/4AAQSkZJRg==";

  function startedRoom() {
    const { store, advance } = makeStore();
    const { code } = store.createRoom();
    const ann = mustJoin(store, code, "Ann").playerId;
    const bob = mustJoin(store, code, "Bob").playerId;
    store.pickTeam(code, ann, "A");
    store.pickTeam(code, bob, "B");
    expect(store.setPhoto(code, ann, SELFIE).ok).toBe(true);
    store.hostAction(code, { type: "startGame" });
    const photoOf = (id: string) => store.getState(code)!.players.find((p) => p.id === id)!.photo;
    /** Plays out the current round and jumps to the final scores. */
    const finishGame = () => {
      store.hostAction(code, { type: "adjustScore", team: "A", delta: 300 });
      store.hostAction(code, { type: "giveControl", team: "A" });
      for (let i = 0; i < 4; i++) store.hostAction(code, { type: "strike" });
      store.hostAction(code, { type: "nextRound" });
      expect(store.getState(code)!.game.phase).toBe("gameOver");
    };
    return { store, advance, code, ann, bob, photoOf, finishGame };
  }

  it("are optional, and the room state only says which one to show", () => {
    const { store, code, ann, bob, photoOf } = startedRoom();
    expect(photoOf(ann)).toBe(1);
    expect(photoOf(bob)).toBeNull();
    expect(JSON.stringify(store.getState(code))).not.toContain("base64");
    expect(store.getPhotos(code)).toEqual([{ playerId: ann, version: 1, data: SELFIE, look: "none" }]);
  });

  it("can wear a look, and unknown looks are ignored", () => {
    const { store, code, ann } = startedRoom();
    store.setPhoto(code, ann, SELFIE, "desert");
    expect(store.getPhoto(code, ann)!.look).toBe("desert");
    store.setPhoto(code, ann, SELFIE, "<script>");
    expect(store.getPhoto(code, ann)!.look).toBe("none");
  });

  it("can be retaken or removed", () => {
    const { store, code, ann, photoOf } = startedRoom();
    store.setPhoto(code, ann, SELFIE);
    expect(photoOf(ann)).toBe(2);
    store.setPhoto(code, ann, null);
    expect(photoOf(ann)).toBeNull();
    expect(store.getPhotos(code)).toEqual([]);
  });

  it("work for the host too, only with the host's token, and are deleted with the rest", () => {
    const { store } = makeStore();
    const { code, hostToken } = store.createRoom();
    const photo = () => store.getState(code)!.host.photo;
    expect(photo()).toBeNull();
    expect(store.setHostPhoto(code, "wrong", SELFIE).ok).toBe(false);
    expect(store.setHostPhoto(code, hostToken, "https://example.com/me.jpg").ok).toBe(false);
    expect(photo()).toBeNull();
    expect(store.setHostPhoto(code, hostToken, SELFIE, "showhost").ok).toBe(true);
    expect(photo()).toBe(1);
    expect(store.getPhoto(code, HOST_ID)).toMatchObject({ data: SELFIE, look: "showhost" });
    store.clearPhotos(code);
    expect(photo()).toBeNull();
  });

  it("are refused if they aren't small JPEGs", () => {
    const { store, code, bob, photoOf } = startedRoom();
    expect(store.setPhoto(code, bob, "https://example.com/me.jpg").ok).toBe(false);
    expect(store.setPhoto(code, bob, undefined).ok).toBe(false);
    expect(photoOf(bob)).toBeNull();
  });

  it("wait a little after the final scores in case of a Fast Round, then are deleted", () => {
    const { store, advance, code, finishGame } = startedRoom();
    finishGame();
    advance(PHOTO_GRACE_MS - 1);
    expect(store.clearFinishedPhotos()).toEqual([]);
    expect(store.getPhotos(code)).toHaveLength(1);
    advance(1);
    expect(store.clearFinishedPhotos()).toEqual([code]);
    expect(store.getPhotos(code)).toEqual([]);
    expect(store.clearFinishedPhotos()).toEqual([]); // nothing left to do
  });

  it("aren't deleted by the timer if the ending was undone", () => {
    const { store, advance, code, finishGame } = startedRoom();
    finishGame();
    store.hostAction(code, { type: "undo" });
    advance(PHOTO_GRACE_MS * 2);
    expect(store.clearFinishedPhotos()).toEqual([]);
    expect(store.getPhotos(code)).toHaveLength(1);
  });

  it("last through the Fast Round and are deleted the moment it ends", () => {
    const { store, advance, code, ann, finishGame } = startedRoom();
    finishGame();
    store.hostAction(code, { type: "startFastRound" });
    advance(PHOTO_GRACE_MS * 2);
    expect(store.clearFinishedPhotos()).toEqual([]);
    for (const name of ["Ann", "Bob"]) {
      expect(store.getPhotos(code)).toHaveLength(1);
      store.hostAction(code, { type: "fastPickPlayer", name });
      store.hostAction(code, { type: "fastStartClock" });
      for (let i = 0; i < 5; i++) store.hostAction(code, { type: "fastAnswer", index: null });
      for (let i = 0; i < 12 && store.getState(code)!.game.fast!.stage === "reveal"; i++) {
        store.hostAction(code, { type: "fastRevealNext" });
      }
    }
    expect(store.getState(code)!.game.fast!.stage).toBe("done");
    expect(store.getPhotos(code)).toEqual([]);
    // Nobody can add one back to a finished game.
    expect(store.setPhoto(code, ann, SELFIE).ok).toBe(false);
  });

  it("are deleted when a new game starts, and undo can't bring them back", () => {
    const { store, code, finishGame } = startedRoom();
    finishGame();
    store.hostAction(code, { type: "newGame" });
    expect(store.getPhotos(code)).toEqual([]);
    store.hostAction(code, { type: "undo" });
    expect(store.getPhotos(code)).toEqual([]);
  });
});
