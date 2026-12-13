// Room logic: plain TypeScript with no networking, so it's easy to test.
// The Socket.IO layer (src/server/socketHandlers.ts) calls into this.
import { randomUUID } from "node:crypto";
import { generateRoomCode, normalizeRoomCode } from "./roomCode";
import type { PublicPlayer, Result, RoomState, TeamId } from "./protocol";

export const MAX_PLAYERS = 16;
export const MAX_NAME_LENGTH = 16;

interface Player extends PublicPlayer {
  /** Secret the player's phone keeps, so it can rejoin as the same player. */
  token: string;
}

interface Room {
  code: string;
  hostToken: string;
  hostConnected: boolean;
  teams: Record<TeamId, { name: string }>;
  players: Player[];
  lastActivity: number;
}

const ok = <T>(data: T): Result<T> => ({ ok: true, data });
const fail = <T>(error: string): Result<T> => ({ ok: false, error });

/** Trims extra spaces and checks the name is usable. */
export function cleanPlayerName(input: string): string | null {
  const name = input.trim().replace(/\s+/g, " ");
  if (name.length === 0 || name.length > MAX_NAME_LENGTH) return null;
  return name;
}

export class RoomStore {
  private rooms = new Map<string, Room>();

  constructor(
    private now: () => number = Date.now,
    private makeCode: () => string = generateRoomCode,
    private makeToken: () => string = randomUUID,
  ) {}

  get size(): number {
    return this.rooms.size;
  }

  createRoom(): { code: string; hostToken: string } {
    let code = this.makeCode();
    // Codes are random, so two rooms could get the same one. Try again if so.
    for (let attempt = 0; this.rooms.has(code); attempt++) {
      if (attempt > 100) throw new Error("Could not find a free room code");
      code = this.makeCode();
    }
    const room: Room = {
      code,
      hostToken: this.makeToken(),
      hostConnected: true,
      teams: { A: { name: "Team Tinsel" }, B: { name: "Team Snowflake" } },
      players: [],
      lastActivity: this.now(),
    };
    this.rooms.set(code, room);
    return { code, hostToken: room.hostToken };
  }

  /** Finds a room from whatever the user typed, e.g. " gqzk". */
  findRoom(input: string): Room | undefined {
    const code = normalizeRoomCode(input);
    return code ? this.rooms.get(code) : undefined;
  }

  hasRoom(input: string): boolean {
    return this.findRoom(input) !== undefined;
  }

  resumeHost(input: string, hostToken: string): Result<{ code: string }> {
    const room = this.findRoom(input);
    if (!room) return fail("That room doesn't exist anymore.");
    if (room.hostToken !== hostToken) return fail("You're not the host of this room.");
    this.touch(room);
    room.hostConnected = true;
    return ok({ code: room.code });
  }

  setHostConnected(code: string, connected: boolean): void {
    const room = this.rooms.get(code);
    if (!room) return;
    room.hostConnected = connected;
    this.touch(room);
  }

  joinRoom(
    input: string,
    rawName: string,
    playerToken?: string,
  ): Result<{ code: string; playerId: string; playerToken: string }> {
    const room = this.findRoom(input);
    if (!room) return fail("No room with that code. Check the code on the TV.");

    // Rejoining: same phone, same player, even if they type a new name.
    const existing = playerToken ? room.players.find((p) => p.token === playerToken) : undefined;
    if (existing) {
      existing.connected = true;
      this.touch(room);
      return ok({ code: room.code, playerId: existing.id, playerToken: existing.token });
    }

    const name = cleanPlayerName(rawName);
    if (!name) return fail(`Enter a name of 1 to ${MAX_NAME_LENGTH} characters.`);
    const taken = room.players.some((p) => p.name.toLowerCase() === name.toLowerCase());
    if (taken) return fail("Someone already has that name. Try another one.");
    if (room.players.length >= MAX_PLAYERS) return fail("This room is full.");

    const player: Player = {
      id: this.makeToken(),
      token: this.makeToken(),
      name,
      team: null,
      connected: true,
    };
    room.players.push(player);
    this.touch(room);
    return ok({ code: room.code, playerId: player.id, playerToken: player.token });
  }

  pickTeam(code: string, playerId: string, team: TeamId): Result<null> {
    const room = this.rooms.get(code);
    const player = room?.players.find((p) => p.id === playerId);
    if (!room || !player) return fail("You're not in this room.");
    player.team = team;
    this.touch(room);
    return ok(null);
  }

  setPlayerConnected(code: string, playerId: string, connected: boolean): void {
    const room = this.rooms.get(code);
    const player = room?.players.find((p) => p.id === playerId);
    if (!room || !player) return;
    player.connected = connected;
    this.touch(room);
  }

  /** The room as screens see it: no tokens. */
  getState(code: string): RoomState | undefined {
    const room = this.rooms.get(code);
    if (!room) return undefined;
    return {
      code: room.code,
      teams: structuredClone(room.teams),
      hostConnected: room.hostConnected,
      players: room.players.map(({ id, name, team, connected }) => ({ id, name, team, connected })),
    };
  }

  /** Deletes rooms nobody has used for a while, so memory doesn't fill up. Returns their codes. */
  removeIdleRooms(maxIdleMs: number): string[] {
    const cutoff = this.now() - maxIdleMs;
    const removed: string[] = [];
    for (const room of this.rooms.values()) {
      if (room.lastActivity < cutoff) {
        this.rooms.delete(room.code);
        removed.push(room.code);
      }
    }
    return removed;
  }

  private touch(room: Room): void {
    room.lastActivity = this.now();
  }
}
