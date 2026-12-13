// Integration test: a real Socket.IO server and real clients talking over
// the network, like the host, TV and phones will. No browser needed.
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Server } from "socket.io";
import { io as connect, type Socket } from "socket.io-client";
import type { ClientToServerEvents, RoomState, ServerToClientEvents } from "../lib/protocol";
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

describe("room events", () => {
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
