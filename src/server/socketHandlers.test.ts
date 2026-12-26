// Integration test: a real Socket.IO server and real clients talking over
// the network, like the host, TV and phones will. No browser needed.
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Server } from "socket.io";
import { io as connect, type Socket } from "socket.io-client";
import type { MicSignal } from "../lib/micSignal";
import type { ClientToServerEvents, PlayerPhoto, RoomState, ServerToClientEvents } from "../lib/protocol";
import { registerSocketHandlers, type GameServer } from "./socketHandlers";

type Client = Socket<ServerToClientEvents, ClientToServerEvents>;

let io: GameServer;
let url: string;
let stop: () => void;
const clients: Client[] = [];

beforeEach(async () => {
  const httpServer = createServer();
  io = new Server(httpServer);
  stop = registerSocketHandlers(io).stop;
  await new Promise<void>((resolve) => httpServer.listen(0, resolve));
  url = `http://localhost:${(httpServer.address() as AddressInfo).port}`;
});

afterEach(async () => {
  clients.splice(0).forEach((c) => c.disconnect());
  stop();
  await io.close();
});

function newClient(): Client {
  const client: Client = connect(url, { transports: ["websocket"], forceNew: true });
  clients.push(client);
  return client;
}

/** Waits for the next room:state that matches `check`. */
function nextState(client: Client, check: (s: RoomState) => boolean): Promise<RoomState> {
  return new Promise((resolve) => {
    const listener = (state: RoomState) => {
      if (check(state)) {
        client.off("room:state", listener);
        resolve(state);
      }
    };
    client.on("room:state", listener);
  });
}

describe("the host's microphone", () => {
  type Heard = { from: string; signal: MicSignal };
  const nextSignal = (client: Client) => new Promise<Heard>((resolve) => client.once("mic:signal", resolve));

  async function roomWithTvAndPlayer() {
    const [host, board, player] = [newClient(), newClient(), newClient()];
    const created = await host.emitWithAck("host:create");
    if (!created.ok) throw new Error(created.error);
    const { code } = created.data;
    await board.emitWithAck("board:watch", { code });
    await player.emitWithAck("player:join", { code, name: "Ann" });
    return { host, board, player, code };
  }

  it("connects the host and the TV, and leaves phones and other rooms out of it", async () => {
    const { host, board, player } = await roomWithTvAndPlayer();
    const other = await roomWithTvAndPlayer();
    const leaks: Heard[] = [];
    [player, other.host, other.board, other.player].forEach((c) => c.on("mic:signal", (s) => leaks.push(s)));

    const hello = nextSignal(board);
    host.emit("mic:signal", { to: null, signal: { kind: "hello" } });
    expect(await hello).toEqual({ from: host.id, signal: { kind: "hello" } });

    const ready = nextSignal(host);
    board.emit("mic:signal", { to: host.id!, signal: { kind: "ready" } });
    expect(await ready).toEqual({ from: board.id, signal: { kind: "ready" } });

    // A player can't speak through the TV, and a host can't reach outside their room.
    let boardHeard = 0;
    board.on("mic:signal", () => (boardHeard += 1));
    player.emit("mic:signal", { to: null, signal: { kind: "hello" } });
    player.emit("mic:signal", { to: board.id!, signal: { kind: "offer", sdp: "x" } });
    host.emit("mic:signal", { to: other.board.id!, signal: { kind: "offer", sdp: "x" } });
    host.emit("mic:signal", { to: player.id!, signal: { kind: "offer", sdp: "x" } });
    // Replies come back in order, so once these arrive, the messages above have been handled.
    await host.emitWithAck("host:action", { type: "setVoice", on: true });
    await player.emitWithAck("player:pickTeam", { team: "A" });
    await other.host.emitWithAck("host:action", { type: "setVoice", on: true });
    expect(boardHeard).toBe(0);
    expect(leaks).toEqual([]);
  });

  it("tells the TV when the host is gone", async () => {
    const first = await roomWithTvAndPlayer();
    const { id } = first.host;
    const dropped = nextSignal(first.board);
    first.host.disconnect();
    expect(await dropped).toEqual({ from: id, signal: { kind: "bye" } });

    const second = await roomWithTvAndPlayer();
    const moved = nextSignal(second.board);
    await second.host.emitWithAck("host:create"); // a new room
    expect((await moved).signal).toEqual({ kind: "bye" });
  });
});

describe("room events", () => {
  it("lets a player set up their walk-on, and tidies up whatever arrives", async () => {
    const [host, ann] = [newClient(), newClient()];
    const created = await host.emitWithAck("host:create");
    if (!created.ok) throw new Error(created.error);
    await ann.emitWithAck("player:join", { code: created.data.code, name: "Ann" });
    const saved = nextState(host, (s) => s.players[0]?.nickname === "Turbo");
    expect(await ann.emitWithAck("player:setWalkOn", { nickname: "Turbo", entrance: "rock" })).toEqual({ ok: true, data: null });
    expect((await saved).players[0].entrance).toBe("rock");
    const tampered = nextState(host, (s) => s.players[0]?.nickname === null);
    ann.emit("player:setWalkOn", { nickname: 5, entrance: "<script>" } as never, () => {});
    expect((await tampered).players[0].entrance).toBeNull();
    expect((await host.emitWithAck("player:setWalkOn", { nickname: "Host", entrance: null })).ok).toBe(false);
  });

  it("sends a selfie to the TV and the player's own phone, but not to other phones", async () => {
    const SELFIE = "data:image/jpeg;base64,/9j/4AAQSkZJRg==";
    const host = newClient();
    const created = await host.emitWithAck("host:create");
    if (!created.ok) throw new Error(created.error);
    const { code } = created.data;
    const [board, ann, bob] = [newClient(), newClient(), newClient()];
    await board.emitWithAck("board:watch", { code });
    const joined = await ann.emitWithAck("player:join", { code, name: "Ann" });
    await bob.emitWithAck("player:join", { code, name: "Bob" });
    if (!joined.ok) throw new Error(joined.error);

    const photoFor = (client: Client) => new Promise<PlayerPhoto>((resolve) => client.once("room:photo", resolve));
    let bobSawIt = false;
    bob.on("room:photo", () => (bobSawIt = true));
    const [onTv, onPhone, bobState] = [photoFor(board), photoFor(ann), nextState(bob, (s) => s.players[0].photo === 1)];
    expect(await ann.emitWithAck("player:setPhoto", { photo: SELFIE, look: "hero" })).toEqual({ ok: true, data: null });
    const expected = { playerId: joined.data.playerId, version: 1, data: SELFIE, look: "hero" };
    expect(await onTv).toEqual(expected);
    expect(await onPhone).toEqual(expected);
    await bobState;
    expect(bobSawIt).toBe(false);

    // A TV that opens (or reloads) later gets it too.
    const lateBoard = newClient();
    const onLateTv = photoFor(lateBoard);
    await lateBoard.emitWithAck("board:watch", { code });
    expect(await onLateTv).toEqual(expected);

    // The host starting a new room deletes the old room's selfies.
    const gone = nextState(board, (s) => s.players[0].photo === null);
    await host.emitWithAck("host:create");
    await gone;

    // Only players can send one.
    expect((await board.emitWithAck("player:setPhoto", { photo: SELFIE })).ok).toBe(false);
  });

  it("sends the host's selfie to the TV and the host, also right after a dropped connection", async () => {
    const SELFIE = "data:image/jpeg;base64,/9j/4AAQSkZJRg==";
    const [host, board, ann] = [newClient(), newClient(), newClient()];
    const created = await host.emitWithAck("host:create");
    if (!created.ok) throw new Error(created.error);
    const { code } = created.data;
    await board.emitWithAck("board:watch", { code });
    await ann.emitWithAck("player:join", { code, name: "Ann" });
    let annSawIt = false;
    ann.on("room:photo", () => (annSawIt = true));
    const photoFor = (client: Client) => new Promise<PlayerPhoto>((resolve) => client.once("room:photo", resolve));

    // The phone reconnected, and the selfie arrives before "host:resume".
    host.disconnect();
    const again = newClient();
    const [onTv, annState] = [photoFor(board), nextState(ann, (s) => s.host.photo === 1)];
    const args = { ...created.data, photo: SELFIE, look: "showhost" as const };
    expect((await again.emitWithAck("host:setPhoto", args)).ok).toBe(true);
    const expected = { playerId: "host", version: 1, data: SELFIE, look: "showhost" };
    expect(await onTv).toEqual(expected);
    await annState;
    expect(annSawIt).toBe(false);
    const onHost = photoFor(again);
    await again.emitWithAck("host:resume", created.data);
    expect(await onHost).toEqual(expected);

    // Nobody else can set it.
    expect((await ann.emitWithAck("host:setPhoto", { ...args, hostToken: "guess" })).ok).toBe(false);
  });

  it("host creates a room, a phone joins and picks a team, and the board sees it all", async () => {
    const host = newClient();
    const created = await host.emitWithAck("host:create");
    if (!created.ok) throw new Error(created.error);
    const { code } = created.data;
    expect(code).toMatch(/^[A-Z]{4}$/);

    const board = newClient();
    expect(await board.emitWithAck("board:watch", { code })).toEqual({ ok: true, data: null });

    const phone = newClient();
    const sawJoin = nextState(board, (s) => s.players.some((p) => p.name === "Grandma"));
    const joined = await phone.emitWithAck("player:join", { code: code.toLowerCase(), name: "Grandma" });
    expect(joined.ok).toBe(true);
    await sawJoin;

    const sawTeam = nextState(board, (s) => s.players[0]?.team === "B");
    expect(await phone.emitWithAck("player:pickTeam", { team: "B" })).toEqual({ ok: true, data: null });
    await sawTeam;

    // When the phone goes away the board shows it as disconnected...
    const sawLeave = nextState(board, (s) => s.players[0]?.connected === false);
    phone.disconnect();
    await sawLeave;

    // ...and it can come back as the same player with its token.
    if (!joined.ok) throw new Error("unreachable");
    const sawBack = nextState(board, (s) => s.players[0]?.connected === true);
    const rejoined = await newClient().emitWithAck("player:join", {
      code,
      name: "Grandma",
      playerToken: joined.data.playerToken,
    });
    expect(rejoined.ok && rejoined.data.playerId).toBe(joined.data.playerId);
    const state = await sawBack;
    expect(state.players).toHaveLength(1);
    expect(state.players[0].team).toBe("B");
  });

  it("tells the host whether the TV board's sound is on", async () => {
    const host = newClient();
    const created = await host.emitWithAck("host:create");
    if (!created.ok) throw new Error(created.error);
    const { code } = created.data;

    const board = newClient();
    const sawMuted = nextState(host, (s) => s.tv.boards === 1 && s.tv.soundOn === 0);
    await board.emitWithAck("board:watch", { code });
    await sawMuted;

    const sawSound = nextState(host, (s) => s.tv.soundOn === 1);
    board.emit("board:sound", { on: true });
    await sawSound;

    const sawGone = nextState(host, (s) => s.tv.boards === 0);
    board.disconnect();
    await sawGone;
  });

  it("passes cheers to the board, one per second per player", async () => {
    const host = newClient();
    const created = await host.emitWithAck("host:create");
    if (!created.ok) throw new Error(created.error);
    const { code } = created.data;
    const board = newClient();
    await board.emitWithAck("board:watch", { code });
    const phone = newClient();
    await phone.emitWithAck("player:join", { code, name: "Grandma" });

    const cheers: string[] = [];
    board.on("room:cheer", (c) => cheers.push(`${c.name}:${c.kind}`));
    phone.emit("player:cheer", { kind: "good" });
    phone.emit("player:cheer", { kind: "clap" }); // too soon: dropped
    phone.emit("player:cheer", { kind: "boo" as never }); // not a cheer: dropped
    await new Promise((r) => setTimeout(r, 200));
    expect(cheers).toEqual(["Grandma:good"]);
  });

  it("rejects joining a room that doesn't exist", async () => {
    const result = await newClient().emitWithAck("player:join", { code: "BCDF", name: "Bob" });
    expect(result.ok).toBe(false);
  });

  it("rejects picking a team before joining", async () => {
    const result = await newClient().emitWithAck("player:pickTeam", { team: "A" });
    expect(result).toEqual({ ok: false, error: "Join a room first." });
  });

  it("rejects a host resume with the wrong token", async () => {
    const host = newClient();
    const created = await host.emitWithAck("host:create");
    if (!created.ok) throw new Error(created.error);
    const result = await newClient().emitWithAck("host:resume", {
      code: created.data.code,
      hostToken: "guess",
    });
    expect(result.ok).toBe(false);
  });
});

describe("gameplay events", () => {
  /** Sets up a host, a board and one player on each team. */
  async function setUpGame() {
    const host = newClient();
    const created = await host.emitWithAck("host:create");
    if (!created.ok) throw new Error(created.error);
    const { code } = created.data;
    const board = newClient();
    await board.emitWithAck("board:watch", { code });
    const alice = newClient();
    const bob = newClient();
    await alice.emitWithAck("player:join", { code, name: "Alice" });
    await bob.emitWithAck("player:join", { code, name: "Bob" });
    await alice.emitWithAck("player:pickTeam", { team: "A" });
    await bob.emitWithAck("player:pickTeam", { team: "B" });
    return { host, board, alice, bob };
  }

  it("runs a round: buzz, reveal, control, strikes, steal", async () => {
    const { host, board, alice, bob } = await setUpGame();

    const hostSawQuestion = new Promise<unknown>((resolve) =>
      host.on("host:question", (q) => q && resolve(q)),
    );
    expect(await host.emitWithAck("host:action", { type: "startGame" })).toEqual({ ok: true, data: null });
    expect(await hostSawQuestion).toMatchObject({ answers: expect.any(Array) });

    // First buzz wins; the second is refused.
    const sawBuzz = nextState(board, (s) => s.game.buzz?.name === "Bob");
    expect((await bob.emitWithAck("player:buzz")).ok).toBe(true);
    expect((await alice.emitWithAck("player:buzz")).ok).toBe(false);
    expect((await sawBuzz).game.buzz?.team).toBe("B");

    // Bob says the top answer; his team plays.
    const sawReveal = nextState(board, (s) => s.game.slots[0] !== null);
    await host.emitWithAck("host:action", { type: "reveal", index: 0 });
    const revealed = await sawReveal;
    expect(revealed.game.bank).toBe(revealed.game.slots[0]!.points);

    await host.emitWithAck("host:action", { type: "giveControl", team: "B" });
    for (let i = 0; i < 3; i++) await host.emitWithAck("host:action", { type: "strike" });

    // Alice's team fails to steal: Bob's team keeps the bank.
    const sawEnd = nextState(board, (s) => s.game.phase === "roundOver");
    await host.emitWithAck("host:action", { type: "strike" });
    const ended = await sawEnd;
    expect(ended.game.roundResult).toMatchObject({ team: "B", stolen: false });
    expect(ended.game.scores.B).toBe(revealed.game.bank);
  });

  it("never sends unrevealed answers to the board or phones", async () => {
    const { host, board } = await setUpGame();
    const sawStart = nextState(board, (s) => s.game.phase === "faceoff");
    await host.emitWithAck("host:action", { type: "startGame" });
    const state = await sawStart;
    expect(state.game.prompt).toBeTruthy();
    expect(state.game.slots.length).toBeGreaterThanOrEqual(3);
    expect(state.game.slots.every((slot) => slot === null)).toBe(true);
  });

  it("only lets the host run the game", async () => {
    const { alice } = await setUpGame();
    const result = await alice.emitWithAck("host:action", { type: "startGame" });
    expect(result).toEqual({ ok: false, error: "Only the host can do that." });
  });

  it("rejects malformed host actions", async () => {
    const { host } = await setUpGame();
    await host.emitWithAck("host:action", { type: "startGame" });
    for (const bad of [{ type: "reveal", index: "0" }, { type: "giveControl", team: "C" }, { type: "buzz" }]) {
      // @ts-expect-error: deliberately sending messages a tampered browser might send
      expect((await host.emitWithAck("host:action", bad)).ok).toBe(false);
    }
  });

  it("locks teams once the game starts", async () => {
    const { host, alice } = await setUpGame();
    await host.emitWithAck("host:action", { type: "startGame" });
    const result = await alice.emitWithAck("player:pickTeam", { team: "B" });
    expect(result).toEqual({ ok: false, error: "Teams are locked once the game starts." });
  });
});

describe("version", () => {
  it("tells each screen which version the server is running", async () => {
    const client = newClient();
    const version = await new Promise<string>((resolve) => client.once("server:version", resolve));
    expect(version).toBe("dev"); // RENDER_GIT_COMMIT isn't set in tests
  });
});

describe("parseHostAction", () => {
  it("accepts well-formed actions and rejects anything else", async () => {
    const { parseHostAction } = await import("./socketHandlers");
    expect(parseHostAction({ type: "undo" })).toEqual({ type: "undo" });
    expect(parseHostAction({ type: "playOrPass", choice: "pass", extra: 1 })).toEqual({ type: "playOrPass", choice: "pass" });
    expect(parseHostAction({ type: "adjustScore", team: "A", delta: -10 })).toEqual({ type: "adjustScore", team: "A", delta: -10 });
    expect(parseHostAction({ type: "renameTeam", team: "B", name: "Smiths" })).toEqual({ type: "renameTeam", team: "B", name: "Smiths" });
    // The clock time is added by the server, never taken from the browser.
    expect(parseHostAction({ type: "fastStartClock", now: 0 })).toEqual({ type: "fastStartClock" });
    expect(parseHostAction({ type: "fastAnswer", index: null })).toEqual({ type: "fastAnswer", index: null });
    expect(parseHostAction({ type: "startFastRound", team: "B" })).toEqual({ type: "startFastRound", team: "B" });
    const pie = { id: "x", prompt: "Name a pie", answers: [{ text: "Apple", points: 40 }, { text: "Peach", points: 20 }, { text: "Pecan", points: 10 }] };
    expect(parseHostAction({ type: "useFamilyQuestions", mode: "first", questions: [pie] })).toMatchObject({
      type: "useFamilyQuestions",
      mode: "first",
      questions: [{ id: "fam-001", prompt: "Name a pie" }],
    });
    expect(parseHostAction({ type: "giveAward", award: "funniestMiss", extra: 1 })).toEqual({ type: "giveAward", award: "funniestMiss" });
    expect(parseHostAction({ type: "giveAward", award: "worstSinger" })).toBeNull();
    for (const bad of [
      { type: "useFamilyQuestions", mode: "all", questions: [] },
      { type: "useFamilyQuestions", mode: "only", questions: [{ ...pie, answers: [] }] },
      { type: "fastAnswer", index: "1" },
      { type: "startFastRound", team: "C" },
      { type: "playOrPass", choice: "maybe" },
      { type: "adjustScore", team: "A", delta: 1.5 },
      { type: "renameTeam", team: "C", name: "x" },
      { type: "buzz" },
      null,
    ]) {
      expect(parseHostAction(bad)).toBeNull();
    }
  });
});
