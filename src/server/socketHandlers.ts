// Connects Socket.IO messages to the room logic in src/lib/rooms.ts.
// Each handler: check who is asking, update the RoomStore, then send the
// new room state to every screen in that room.
import type { Server, Socket } from "socket.io";
import type { ClientToServerEvents, ServerToClientEvents, TeamId } from "../lib/protocol";
import { TEAM_IDS } from "../lib/protocol";
import { RoomStore } from "../lib/rooms";

/** What the server remembers about each connected screen. */
interface SocketData {
  code?: string;
  role?: "host" | "board" | "player";
  playerId?: string;
}

export type GameServer = Server<ClientToServerEvents, ServerToClientEvents, object, SocketData>;
type GameSocket = Socket<ClientToServerEvents, ServerToClientEvents, object, SocketData>;

export const ROOM_IDLE_LIMIT_MS = 2 * 60 * 60 * 1000; // 2 hours
const CLEANUP_EVERY_MS = 10 * 60 * 1000; // 10 minutes

export function registerSocketHandlers(io: GameServer, store: RoomStore = new RoomStore()) {
  const broadcast = (code: string) => {
    const state = store.getState(code);
    if (state) io.to(code).emit("room:state", state);
  };

  // A socket only belongs to one room. Leave the old one before joining a new one.
  const enterRoom = (socket: GameSocket, code: string, data: SocketData) => {
    if (socket.data.code && socket.data.code !== code) socket.leave(socket.data.code);
    socket.data = data;
    socket.join(code);
  };

  io.on("connection", (socket: GameSocket) => {
    socket.on("host:create", (reply) => {
      const { code, hostToken } = store.createRoom();
      enterRoom(socket, code, { code, role: "host" });
      reply({ ok: true, data: { code, hostToken } });
      broadcast(code);
    });

    socket.on("host:resume", (args, reply) => {
      const result = store.resumeHost(String(args?.code ?? ""), String(args?.hostToken ?? ""));
      if (!result.ok) return reply(result);
      const { code } = result.data;
      enterRoom(socket, code, { code, role: "host" });
      reply({ ok: true, data: null });
      broadcast(code);
    });

    socket.on("board:watch", (args, reply) => {
      const room = store.findRoom(String(args?.code ?? ""));
      if (!room) return reply({ ok: false, error: "No room with that code." });
      enterRoom(socket, room.code, { code: room.code, role: "board" });
      reply({ ok: true, data: null });
      const state = store.getState(room.code);
      if (state) socket.emit("room:state", state);
    });

    socket.on("player:join", (args, reply) => {
      const token = typeof args?.playerToken === "string" ? args.playerToken : undefined;
      const result = store.joinRoom(String(args?.code ?? ""), String(args?.name ?? ""), token);
      if (!result.ok) return reply(result);
      const { code, playerId, playerToken } = result.data;
      enterRoom(socket, code, { code, role: "player", playerId });
      reply({ ok: true, data: { playerId, playerToken } });
      broadcast(code);
    });

    socket.on("player:pickTeam", (args, reply) => {
      const { code, role, playerId } = socket.data;
      const team = args?.team as TeamId;
      if (role !== "player" || !code || !playerId) {
        return reply({ ok: false, error: "Join a room first." });
      }
      if (!TEAM_IDS.includes(team)) return reply({ ok: false, error: "Unknown team." });
      const result = store.pickTeam(code, playerId, team);
      reply(result);
      if (result.ok) broadcast(code);
    });

    socket.on("disconnect", () => {
      const { code, role, playerId } = socket.data;
      if (!code) return;
      if (role === "player" && playerId) store.setPlayerConnected(code, playerId, false);
      if (role === "host") store.setHostConnected(code, false);
      broadcast(code);
    });
  });

  const cleanup = setInterval(() => {
    for (const code of store.removeIdleRooms(ROOM_IDLE_LIMIT_MS)) {
      io.to(code).emit("room:closed");
      io.in(code).socketsLeave(code);
    }
  }, CLEANUP_EVERY_MS);
  cleanup.unref(); // don't keep the process alive just for this timer

  return { store, stop: () => clearInterval(cleanup) };
}
