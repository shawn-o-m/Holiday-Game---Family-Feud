// Room logic: plain TypeScript with no networking, so it's easy to test.
// The Socket.IO layer (src/server/socketHandlers.ts) calls into this.
import { randomUUID } from "node:crypto";
import { generateRoomCode, normalizeRoomCode } from "./roomCode";
import {
  applyAction,
  createGame,
  isGameDecided,
  roundMultiplier,
  type GameAction,
  type GameState,
} from "./game";
import type {
  HostAction,
  PublicGameState,
  PublicPlayer,
  Result,
  RoomState,
  TeamId,
} from "./protocol";
import { QUESTION_BANK, type Question } from "./questions";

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
  game: GameState;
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
    private questions: Question[] = QUESTION_BANK,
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
      game: createGame({ questions: this.questions }),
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
    if (room.game.phase !== "lobby") return fail("Teams are locked once the game starts.");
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

  /** A host action (reveal, strike...). The rules engine decides if it's allowed. */
  hostAction(code: string, action: HostAction): Result<null> {
    return this.updateGame(code, action);
  }

  /** A player buzzes in. Their team comes from the room, not from the phone. */
  buzz(code: string, playerId: string): Result<null> {
    const player = this.rooms.get(code)?.players.find((p) => p.id === playerId);
    if (!player) return fail("You're not in this room.");
    if (!player.team) return fail("Pick a team first.");
    return this.updateGame(code, { type: "buzz", playerId, team: player.team });
  }

  /** The current question with all its answers. Only the host should see this. */
  getHostQuestion(code: string): Question | null {
    return this.rooms.get(code)?.game.question ?? null;
  }

  private updateGame(code: string, action: GameAction): Result<null> {
    const room = this.rooms.get(code);
    if (!room) return fail("That room doesn't exist anymore.");
    const result = applyAction(room.game, action, this.questions);
    if (!result.ok) return result;
    room.game = result.data;
    this.touch(room);
    return ok(null);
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
      game: publicGame(room.game, room.players),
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

/** The game as everyone may see it: unrevealed answers are hidden. */
export function publicGame(game: GameState, players: PublicPlayer[]): PublicGameState {
  const buzzer = game.buzz && players.find((p) => p.id === game.buzz!.playerId);
  return {
    phase: game.phase,
    round: game.round,
    multiplier: roundMultiplier(game.round),
    prompt: game.question?.prompt ?? null,
    slots: (game.question?.answers ?? []).map((answer, i) =>
      game.revealed[i] ? { text: answer.text, points: answer.points } : null,
    ),
    bank: game.bank,
    strikes: game.strikes,
    faceoffStrikes: game.faceoffStrikes,
    scores: { ...game.scores },
    controllingTeam: game.controllingTeam,
    buzz: game.buzz && {
      playerId: game.buzz.playerId,
      name: buzzer ? buzzer.name : "Someone",
      team: game.buzz.team,
    },
    roundResult: game.roundResult && { ...game.roundResult },
    winningScore: game.winningScore,
    decided: isGameDecided(game),
    questionsLeft: game.upcoming.length,
    lastEvent: { ...game.lastEvent },
  };
}
