// Connects Socket.IO messages to the room logic in src/lib/rooms.ts.
// Each handler: check who is asking, update the RoomStore, then send the
// new room state to every screen in that room.
import type { Server, Socket } from "socket.io";
import type {
  ClientToServerEvents,
  HostAction,
  ServerToClientEvents,
  TeamId,
} from "../lib/protocol";
import { AWARD_KINDS, type AwardKind } from "../lib/awards";
import { FAMILY_MODES, parseFamilyQuestions, type FamilyMode } from "../lib/familyQuestions";
import { AUTO_MODES, CHEERS, HOST_ID, PLAYER_CHOICES, TEAM_IDS, type AutoMode, type PlayerChoice } from "../lib/protocol";
import { parseMicSignal } from "../lib/micSignal";
import { RoomStore } from "../lib/rooms";
import { serverVersion } from "../lib/version";
import { parseEntrance } from "../lib/walkOn";

/** What the server remembers about each connected screen. */
interface SocketData {
  code?: string;
  role?: "host" | "board" | "player";
  playerId?: string;
  /** When this player last cheered (ms), to stop cheer spam. */
  lastCheerAt?: number;
}

/** A player can cheer at most once per this many milliseconds. */
export const CHEER_COOLDOWN_MS = 1000;

export type GameServer = Server<ClientToServerEvents, ServerToClientEvents, object, SocketData>;
type GameSocket = Socket<ClientToServerEvents, ServerToClientEvents, object, SocketData>;

/**
 * Messages come from browsers, which anyone can tamper with, so we rebuild
 * each action from known fields instead of trusting what arrived.
 */
const isTeam = (value: unknown): value is TeamId => TEAM_IDS.includes(value as TeamId);

export function parseHostAction(input: unknown): HostAction | null {
  if (!input || typeof input !== "object") return null;
  const raw = input as Record<string, unknown>;
  switch (raw.type) {
    case "startGame":
    case "playWelcome":
    case "cancelWelcome":
    case "startWalkOns":
    case "clearBuzz":
    case "strike":
    case "nextRound":
    case "newGame":
    case "skipQuestion":
    case "undo":
    case "undoCall":
    case "fastStartClock":
    case "fastDuplicate":
    case "fastPass":
    case "fastTimeUp":
    case "fastRevealNext":
    case "closeAwards":
      return { type: raw.type };
    case "playOrPass":
      return raw.choice === "play" || raw.choice === "pass" ? { type: "playOrPass", choice: raw.choice } : null;
    case "adjustScore":
      return isTeam(raw.team) && Number.isInteger(raw.delta)
        ? { type: "adjustScore", team: raw.team, delta: raw.delta as number }
        : null;
    case "setVoice":
      return typeof raw.on === "boolean" ? { type: "setVoice", on: raw.on } : null;
    case "setWalkOns":
      return typeof raw.on === "boolean" ? { type: "setWalkOns", on: raw.on } : null;
    case "nextWalkOn":
      return Number.isInteger(raw.id) ? { type: "nextWalkOn", id: raw.id as number } : null;
    case "clearNickname":
      return typeof raw.playerId === "string" ? { type: "clearNickname", playerId: raw.playerId } : null;
    case "setAuto":
      return AUTO_MODES.includes(raw.mode as AutoMode) ? { type: "setAuto", mode: raw.mode as AutoMode } : null;
    case "setPhoneAnswers":
      return typeof raw.on === "boolean" ? { type: "setPhoneAnswers", on: raw.on } : null;
    case "renameTeam":
      return isTeam(raw.team) && typeof raw.name === "string"
        ? { type: "renameTeam", team: raw.team, name: raw.name }
        : null;
    case "reveal":
      return Number.isInteger(raw.index) ? { type: "reveal", index: raw.index as number } : null;
    case "giveControl":
      return isTeam(raw.team) ? { type: "giveControl", team: raw.team } : null;
    case "hostBuzz":
      return isTeam(raw.team) ? { type: "hostBuzz", team: raw.team } : null;
    case "useFamilyQuestions": {
      if (!FAMILY_MODES.includes(raw.mode as FamilyMode)) return null;
      const parsed = parseFamilyQuestions(raw.questions ?? []);
      return parsed.ok ? { type: "useFamilyQuestions", questions: parsed.data, mode: raw.mode as FamilyMode } : null;
    }
    case "setFaceoffTimer":
      return Number.isInteger(raw.seconds) ? { type: "setFaceoffTimer", seconds: raw.seconds as number } : null;
    case "startFastRound":
      if (raw.team === undefined) return { type: "startFastRound" };
      return isTeam(raw.team) ? { type: "startFastRound", team: raw.team } : null;
    case "giveAward":
      return AWARD_KINDS.includes(raw.award as AwardKind) ? { type: "giveAward", award: raw.award as AwardKind } : null;
    case "fastPickPlayer":
      return typeof raw.name === "string" ? { type: "fastPickPlayer", name: raw.name } : null;
    case "fastAnswer":
      return raw.index === null || Number.isInteger(raw.index)
        ? { type: "fastAnswer", index: raw.index as number | null }
        : null;
    default:
      return null;
  }
}

export const ROOM_IDLE_LIMIT_MS = 2 * 60 * 60 * 1000; // 2 hours
/** How often to check whether a welcome has ended or an automatic host has something to do. */
const TICK_MS = 250;
const CLEANUP_EVERY_MS = 60 * 1000; // 1 minute

export function registerSocketHandlers(io: GameServer, store: RoomStore = new RoomStore()) {
  // Host sockets also join a private "<code>:host" room, so only they
  // receive the full answers.
  const hostRoom = (code: string) => `${code}:host`;
  // TV boards join "<code>:board", so selfies go to the TV and not to every phone.
  const boardRoom = (code: string) => `${code}:board`;

  const broadcast = (code: string) => {
    const state = store.getState(code);
    if (!state) return;
    io.to(code).emit("room:state", state);
    io.to(hostRoom(code)).emit("host:question", store.getHostQuestion(code));
    io.to(hostRoom(code)).emit("host:fast", store.getHostFast(code));
    io.to(hostRoom(code)).emit("host:said", store.getHostSaid(code));
  };

  // If a host leaves without switching their microphone off, the TVs shouldn't keep waiting for it.
  const hangUpMic = (socket: GameSocket) => {
    const { code, role } = socket.data;
    if (role === "host" && code) io.to(boardRoom(code)).emit("mic:signal", { from: socket.id, signal: { kind: "bye" } });
  };

  // A socket only belongs to one room. Leave the old one before joining a new one.
  const enterRoom = (socket: GameSocket, code: string, data: SocketData) => {
    if (socket.data.code) {
      hangUpMic(socket);
      if (socket.data.role === "board") {
        store.setBoard(socket.data.code, socket.id, null);
        broadcast(socket.data.code);
      }
      socket.leave(socket.data.code);
      socket.leave(hostRoom(socket.data.code));
      socket.leave(boardRoom(socket.data.code));
    }
    socket.data = data;
    socket.join(code);
    if (data.role === "host") socket.join(hostRoom(code));
    if (data.role === "board") socket.join(boardRoom(code));
  };

  io.on("connection", (socket: GameSocket) => {
    socket.emit("server:version", serverVersion());

    socket.on("host:create", (reply) => {
      // Leaving a room for a new one ends the old game, so its selfies go too.
      const old = socket.data.role === "host" ? socket.data.code : undefined;
      if (old && store.clearPhotos(old)) broadcast(old);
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
      const photo = store.getPhoto(code, HOST_ID);
      if (photo) socket.emit("room:photo", photo);
      broadcast(code);
    });

    socket.on("host:setPhoto", (args, reply) => {
      const result = store.setHostPhoto(String(args?.code ?? ""), String(args?.hostToken ?? ""), args?.photo, args?.look);
      if (!result.ok) return reply(result);
      reply({ ok: true, data: null });
      const { code } = result.data;
      // Send the picture before the room state that says to show it.
      const photo = store.getPhoto(code, HOST_ID);
      if (photo) io.to(boardRoom(code)).to(hostRoom(code)).emit("room:photo", photo);
      broadcast(code);
    });

    socket.on("board:watch", (args, reply) => {
      const room = store.findRoom(String(args?.code ?? ""));
      if (!room) return reply({ ok: false, error: "No room with that code." });
      enterRoom(socket, room.code, { code: room.code, role: "board" });
      store.setBoard(room.code, socket.id, Boolean(args?.soundOn));
      reply({ ok: true, data: null });
      store.getPhotos(room.code).forEach((photo) => socket.emit("room:photo", photo));
      broadcast(room.code);
    });

    socket.on("board:sound", (args) => {
      const { code, role } = socket.data;
      if (role !== "board" || !code) return;
      store.setBoard(code, socket.id, Boolean(args?.on));
      broadcast(code);
    });

    socket.on("board:welcome", (args) => {
      const { code, role } = socket.data;
      if (role !== "board" || !code) return;
      store.setWelcomeSound(code, Boolean(args?.playing));
      broadcast(code);
    });

    socket.on("player:join", (args, reply) => {
      const token = typeof args?.playerToken === "string" ? args.playerToken : undefined;
      const result = store.joinRoom(String(args?.code ?? ""), String(args?.name ?? ""), token);
      if (!result.ok) return reply(result);
      const { code, playerId, playerToken } = result.data;
      enterRoom(socket, code, { code, role: "player", playerId });
      reply({ ok: true, data: { playerId, playerToken } });
      const photo = store.getPhoto(code, playerId);
      if (photo) socket.emit("room:photo", photo);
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

    socket.on("player:setWalkOn", (args, reply) => {
      const { code, role, playerId } = socket.data;
      if (role !== "player" || !code || !playerId) {
        return reply({ ok: false, error: "Join a room first." });
      }
      const nickname = typeof args?.nickname === "string" ? args.nickname : "";
      const result = store.setWalkOn(code, playerId, nickname, parseEntrance(args?.entrance));
      reply(result);
      if (result.ok) broadcast(code);
    });

    socket.on("player:setPhoto", (args, reply) => {
      const { code, role, playerId } = socket.data;
      if (role !== "player" || !code || !playerId) {
        return reply({ ok: false, error: "Join a room first." });
      }
      const result = store.setPhoto(code, playerId, args?.photo, args?.look);
      reply(result);
      if (!result.ok) return;
      // Send the picture before the room state that says to show it.
      const photo = store.getPhoto(code, playerId);
      if (photo) {
        socket.emit("room:photo", photo);
        io.to(boardRoom(code)).emit("room:photo", photo);
      }
      broadcast(code);
    });

    socket.on("host:action", (action, reply) => {
      const { code, role } = socket.data;
      if (role !== "host" || !code) return reply({ ok: false, error: "Only the host can do that." });
      const parsed = parseHostAction(action);
      if (!parsed) return reply({ ok: false, error: "Unknown action." });
      const result = store.hostAction(code, parsed);
      reply(result);
      if (result.ok) broadcast(code);
    });

    socket.on("player:buzz", (reply) => {
      const { code, role, playerId } = socket.data;
      if (role !== "player" || !code || !playerId) {
        return reply({ ok: false, error: "Join a room first." });
      }
      const result = store.buzz(code, playerId);
      reply(result);
      if (result.ok) broadcast(code);
    });

    // Players can answer on their own phones, and decide things when nobody is hosting.
    socket.on("player:listening", (args) => {
      const { code, role, playerId } = socket.data;
      if (role !== "player" || !code || !playerId) return;
      if (store.setTalking(code, playerId, Number(args?.turn), Boolean(args?.on))) broadcast(code);
    });

    socket.on("player:answer", (args, reply) => {
      const { code, role, playerId } = socket.data;
      if (role !== "player" || !code || !playerId) {
        return reply({ ok: false, error: "Join a room first." });
      }
      const heard = Array.isArray(args?.heard) ? args.heard.filter((text) => typeof text === "string") : [];
      const result = store.answer(code, playerId, Number(args?.turn), heard);
      reply(result);
      if (result.ok) broadcast(code);
    });

    socket.on("player:choose", (args, reply) => {
      const { code, role, playerId } = socket.data;
      if (role !== "player" || !code || !playerId) {
        return reply({ ok: false, error: "Join a room first." });
      }
      if (!PLAYER_CHOICES.includes(args?.choice as PlayerChoice)) return reply({ ok: false, error: "Unknown choice." });
      const result = store.choose(code, playerId, Number(args.turn), args.choice);
      reply(result);
      if (result.ok) broadcast(code);
    });

    socket.on("host:soundCheck", () => {
      const { code, role } = socket.data;
      if (role !== "host" || !code) return;
      io.to(code).emit("room:soundCheck");
    });

    // The host's microphone and the TVs find each other through here. The sound doesn't pass through.
    socket.on("mic:signal", (args) => {
      const { code, role } = socket.data;
      const signal = parseMicSignal(args?.signal);
      if (!code || !signal || (role !== "host" && role !== "board")) return;
      const others = role === "host" ? boardRoom(code) : hostRoom(code);
      if (args.to === null) {
        io.to(others).emit("mic:signal", { from: socket.id, signal });
      } else if (io.sockets.adapter.rooms.get(others)?.has(args.to)) {
        io.to(args.to).emit("mic:signal", { from: socket.id, signal });
      }
    });

    socket.on("player:cheer", (args) => {
      const { code, role, playerId, lastCheerAt = 0 } = socket.data;
      if (role !== "player" || !code || !playerId) return;
      const kind = args?.kind;
      if (!CHEERS.includes(kind)) return;
      const now = Date.now();
      if (now - lastCheerAt < CHEER_COOLDOWN_MS) return;
      socket.data.lastCheerAt = now;
      const player = store.getState(code)?.players.find((p) => p.id === playerId);
      if (!player) return;
      if (kind === "haha") store.laugh(code, playerId);
      io.to(code).emit("room:cheer", { kind, name: player.name, team: player.team });
    });

    socket.on("disconnect", () => {
      const { code, role, playerId } = socket.data;
      if (!code) return;
      hangUpMic(socket);
      if (role === "player" && playerId) store.setPlayerConnected(code, playerId, false);
      if (role === "host") store.setHostConnected(code, false);
      if (role === "board") store.setBoard(code, socket.id, null);
      broadcast(code);
    });
  });

  // When a host's welcome ends, the players walk on and round 1 starts by itself, and automatic hosts
  // make their next move. The server keeps the time, so it still happens if
  // the host's phone has gone to sleep.
  const ticks = setInterval(() => {
    store.finishWelcomes().forEach(broadcast);
    store.runWalkOns().forEach(broadcast);
    store.runAutoHosts().forEach(broadcast);
  }, TICK_MS);
  ticks.unref();

  const cleanup = setInterval(() => {
    store.clearFinishedPhotos().forEach(broadcast);
    for (const code of store.removeIdleRooms(ROOM_IDLE_LIMIT_MS)) {
      io.to(code).emit("room:closed");
      io.in(code).socketsLeave(code);
    }
  }, CLEANUP_EVERY_MS);
  cleanup.unref(); // don't keep the process alive just for this timer

  const stop = () => {
    clearInterval(cleanup);
    clearInterval(ticks);
  };
  return { store, stop };
}
