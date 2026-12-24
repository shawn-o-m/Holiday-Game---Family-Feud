// Room logic: plain TypeScript with no networking, so it's easy to test.
// The Socket.IO layer (src/server/socketHandlers.ts) calls into this.
import { randomUUID } from "node:crypto";
import { addLaugh, addMoment, awardsLeft, type PublicAward, type PublicAwards } from "./awards";
import { publicFastRound } from "./fastRound";
import { generateRoomCode, normalizeRoomCode } from "./roomCode";
import {
  applyAction,
  createGame,
  isGameDecided,
  leader,
  roundMultiplier,
  type GameAction,
  type GameState,
} from "./game";
import { parseLook } from "./looks";
import { isSelfieData } from "./selfie";
import type {
  HostAction,
  HostFastView,
  PlayerPhoto,
  PublicGameState,
  PublicPlayer,
  Result,
  RoomState,
  TeamId,
} from "./protocol";
import { QUESTION_BANK, type Question } from "./questions";

export const MAX_PLAYERS = 16;
export const MAX_NAME_LENGTH = 16;
export const MAX_TEAM_NAME_LENGTH = 20;
/** How many steps back the host can undo. */
export const UNDO_LIMIT = 100;

/** Length of public/audio/host-intro.mp3 (42.4 s) plus a moment for it to load. */
export const WELCOME_MS = 42_900;
/** A quick second tap on "Start the game" must not skip the welcome. */
const DOUBLE_TAP_MS = 1500;
/** After the final scores, how long selfies wait for a Fast Round before they're deleted. */
export const PHOTO_GRACE_MS = 5 * 60 * 1000;

interface Player extends Omit<PublicPlayer, "photo"> {
  /** Secret the player's phone keeps, so it can rejoin as the same player. */
  token: string;
}

interface Room {
  code: string;
  hostToken: string;
  hostConnected: boolean;
  /** Is the TV's announcer voice on? */
  voice: boolean;
  /** Each TV board watching (by connection id), and whether its sound is on. */
  boards: Map<string, boolean>;
  /** When the host's recorded welcome started playing (ms), or null. */
  welcomeStartedAt: number | null;
  /** What the TV last said about playing it. */
  welcomeSound: RoomState["welcomeSound"];
  teams: Record<TeamId, { name: string }>;
  players: Player[];
  /**
   * Players' selfies, by player id. They live only here, in memory: never on
   * disk, never in the undo history, and they're deleted when the game is over.
   */
  photos: Map<string, PlayerPhoto>;
  /** Counts up with every selfie, so screens can tell a retake from the old one. */
  photoCount: number;
  /** When the final scores came up (ms), or null while the game is still going. */
  gameOverAt: number | null;
  game: GameState;
  /** Earlier game states, newest last, so the host can undo. */
  history: GameState[];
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
      boards: new Map(),
      voice: true,
      welcomeStartedAt: null,
      welcomeSound: null,
      teams: { A: { name: "Team Tinsel" }, B: { name: "Team Snowflake" } },
      players: [],
      photos: new Map(),
      photoCount: 0,
      gameOverAt: null,
      game: createGame({ questions: this.questions }),
      history: [],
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

  /** A TV board starts watching, or reports its sound. `soundOn: null` means it left. */
  setBoard(code: string, boardId: string, soundOn: boolean | null): void {
    const room = this.rooms.get(code);
    if (!room) return;
    if (soundOn === null) room.boards.delete(boardId);
    else room.boards.set(boardId, soundOn);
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
    // Late arrivals can still pick a team mid-game; switching is locked once it starts.
    if (room.game.phase !== "lobby" && player.team) return fail("Teams are locked once the game starts.");
    player.team = team;
    this.touch(room);
    return ok(null);
  }

  /** Saves a player's selfie and its look, or removes it with null. */
  setPhoto(code: string, playerId: string, data: unknown, look?: unknown): Result<null> {
    const room = this.rooms.get(code);
    const player = room?.players.find((p) => p.id === playerId);
    if (!room || !player) return fail("You're not in this room.");
    if (data === null) {
      room.photos.delete(playerId);
      this.touch(room);
      return ok(null);
    }
    // Selfies are deleted when the game ends, so don't accept new ones after that.
    if (room.game.phase === "gameOver" || room.game.phase === "fastRound") {
      return fail("This game is over. You can add a selfie for the next one.");
    }
    if (!isSelfieData(data)) return fail("That photo didn't work. Try taking it again.");
    room.photos.set(playerId, { playerId, version: ++room.photoCount, data, look: parseLook(look) });
    this.touch(room);
    return ok(null);
  }

  getPhoto(code: string, playerId: string): PlayerPhoto | undefined {
    return this.rooms.get(code)?.photos.get(playerId);
  }

  getPhotos(code: string): PlayerPhoto[] {
    return [...(this.rooms.get(code)?.photos.values() ?? [])];
  }

  /** Deletes every selfie in the room. Returns true if there were any. */
  clearPhotos(code: string): boolean {
    const photos = this.rooms.get(code)?.photos;
    if (!photos?.size) return false;
    photos.clear();
    return true;
  }

  /** Deletes selfies in rooms where the game ended a while ago. Returns their codes. */
  clearFinishedPhotos(): string[] {
    const over = [...this.rooms.values()].filter(
      (room) => room.gameOverAt !== null && this.now() - room.gameOverAt >= PHOTO_GRACE_MS,
    );
    return over.map((room) => room.code).filter((code) => this.clearPhotos(code));
  }

  /** Notes when the final scores come up (or are undone). */
  private trackGameOver(room: Room): void {
    room.gameOverAt = room.game.phase === "gameOver" ? (room.gameOverAt ?? this.now()) : null;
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
    if (action.type === "undo") return this.undo(code);
    if (action.type === "renameTeam") return this.renameTeam(code, action.team, action.name);
    if (action.type === "setVoice") return this.setVoice(code, action.on);
    if (action.type === "playWelcome") return this.playWelcome(code);
    if (action.type === "cancelWelcome") return this.cancelWelcome(code);
    if (action.type === "startGame") return this.startGame(code);
    if (action.type === "hostBuzz") return this.hostBuzz(code, action.team);
    if (action.type === "fastStartClock") return this.updateGame(code, { type: "fastStartClock", now: this.now() });
    // The server stamps the time, so the steal huddle clock agrees on every screen.
    if (action.type === "strike") return this.updateGame(code, { type: "strike", at: this.now() });
    return this.updateGame(code, action);
  }

  private playWelcome(code: string): Result<null> {
    const room = this.rooms.get(code);
    if (!room) return fail("That room doesn't exist anymore.");
    if (room.game.phase !== "lobby") return fail("The game has already started.");
    if (room.welcomeStartedAt === null) {
      room.welcomeStartedAt = this.now();
      room.welcomeSound = null;
    }
    this.touch(room);
    return ok(null);
  }

  /** A TV reports whether the welcome is playing. One working TV is enough. */
  setWelcomeSound(code: string, playing: boolean): void {
    const room = this.rooms.get(code);
    if (!room || room.welcomeStartedAt === null || room.welcomeSound === "playing") return;
    room.welcomeSound = playing ? "playing" : "failed";
  }

  private cancelWelcome(code: string): Result<null> {
    const room = this.rooms.get(code);
    if (!room) return fail("That room doesn't exist anymore.");
    room.welcomeStartedAt = null;
    this.touch(room);
    return ok(null);
  }

  /** Starts round 1 right away, skipping the rest of the welcome if it's playing. */
  private startGame(code: string): Result<null> {
    const room = this.rooms.get(code);
    const startedAt = room?.welcomeStartedAt ?? null;
    if (startedAt !== null && this.now() - startedAt < DOUBLE_TAP_MS) return ok(null);
    const result = this.updateGame(code, { type: "startGame" });
    if (result.ok && room) room.welcomeStartedAt = null;
    return result;
  }

  /** Starts round 1 in every room whose welcome has finished. Returns their codes. */
  finishWelcomes(): string[] {
    const started: string[] = [];
    for (const room of this.rooms.values()) {
      if (room.welcomeStartedAt === null || this.now() - room.welcomeStartedAt < WELCOME_MS) continue;
      if (this.startGame(room.code).ok) started.push(room.code);
      else room.welcomeStartedAt = null;
    }
    return started;
  }

  /** Goes back one step. The event number keeps counting up so screens notice. */
  private undo(code: string): Result<null> {
    const room = this.rooms.get(code);
    if (!room) return fail("That room doesn't exist anymore.");
    const previous = room.history.pop();
    if (!previous) return fail("There's nothing to undo.");
    previous.lastEvent = { seq: room.game.lastEvent.seq + 1, type: "undo" };
    room.game = previous;
    this.trackGameOver(room);
    room.welcomeStartedAt = null;
    this.touch(room);
    return ok(null);
  }

  private setVoice(code: string, on: boolean): Result<null> {
    const room = this.rooms.get(code);
    if (!room) return fail("That room doesn't exist anymore.");
    room.voice = on;
    this.touch(room);
    return ok(null);
  }

  private renameTeam(code: string, team: TeamId, rawName: string): Result<null> {
    const room = this.rooms.get(code);
    if (!room) return fail("That room doesn't exist anymore.");
    const name = rawName.trim().replace(/\s+/g, " ");
    if (!name || name.length > MAX_TEAM_NAME_LENGTH) {
      return fail(`Team names need 1 to ${MAX_TEAM_NAME_LENGTH} characters.`);
    }
    room.teams[team].name = name;
    this.touch(room);
    return ok(null);
  }

  /** A player buzzes in. Their team comes from the room, not from the phone. */
  buzz(code: string, playerId: string): Result<null> {
    const player = this.rooms.get(code)?.players.find((p) => p.id === playerId);
    if (!player) return fail("You're not in this room.");
    if (!player.team) return fail("Pick a team first.");
    const room = this.rooms.get(code)!;
    const facingOff = publicGame(room.game, room.players).faceoffPlayers[player.team];
    if (facingOff && facingOff !== player.name) return fail(`It's ${facingOff}'s turn to face off.`);
    return this.updateGame(code, { type: "buzz", playerId, team: player.team, at: this.now() });
  }

  /**
   * The host buzzes in for a team: for players who shout instead of buzzing,
   * or whose phone died. It counts as that team's face-off player buzzing.
   */
  private hostBuzz(code: string, team: TeamId): Result<null> {
    const room = this.rooms.get(code);
    if (!room) return fail("That room doesn't exist anymore.");
    const name = publicGame(room.game, room.players).faceoffPlayers[team];
    const player = room.players.find((p) => p.team === team && p.name === name);
    if (!player) return fail("That team has no players.");
    return this.updateGame(code, { type: "buzz", playerId: player.id, team, at: this.now() });
  }

  /** A player tapped "Ha ha!": it counts towards the funniest miss award. */
  laugh(code: string, playerId: string): void {
    const room = this.rooms.get(code);
    if (room) addLaugh(room.game, playerId);
  }

  /** The current question with all its answers. Only the host should see this. */
  getHostQuestion(code: string): Question | null {
    const game = this.rooms.get(code)?.game;
    return game && game.phase !== "fastRound" ? game.question : null;
  }

  /** The Fast Round with every answer. Only the host should see this. */
  getHostFast(code: string): HostFastView | null {
    const fast = this.rooms.get(code)?.game.fast;
    return fast ? { questions: fast.questions, answers: fast.answers } : null;
  }

  private updateGame(code: string, action: GameAction): Result<null> {
    const room = this.rooms.get(code);
    if (!room) return fail("That room doesn't exist anymore.");
    const answering = whoAnswers(room.game, room.players);
    const result = applyAction(room.game, action, this.questions);
    if (!result.ok) return result;
    result.data.moments = action.type === "newGame" ? [] : addMoment(room.game, result.data, answering);
    room.history.push(room.game);
    if (room.history.length > UNDO_LIMIT) room.history.shift();
    room.game = result.data;
    if (room.game.round !== room.history.at(-1)?.round) {
      // A new round: everyone on a team now is in the lineup until it ends.
      const ids = (team: TeamId) => room.players.filter((p) => p.team === team).map((p) => p.id);
      room.game.lineups = { A: ids("A"), B: ids("B") };
    }
    this.touch(room);
    this.trackGameOver(room);
    // The game is over for good: delete the selfies right away.
    if (action.type === "newGame" || room.game.fast?.stage === "done") room.photos.clear();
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
      voice: room.voice,
      welcomePlayedMs: room.welcomeStartedAt === null ? null : this.now() - room.welcomeStartedAt,
      welcomeSound: room.welcomeStartedAt === null ? null : room.welcomeSound,
      tv: { boards: room.boards.size, soundOn: [...room.boards.values()].filter(Boolean).length },
      players: room.players.map(({ id, name, team, connected }) => ({
        id,
        name,
        team,
        connected,
        photo: room.photos.get(id)?.version ?? null,
      })),
      game: publicGame(room.game, room.players, { A: room.teams.A.name, B: room.teams.B.name }),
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

type RosterPlayer = Omit<PublicPlayer, "photo">;

/** The player whose answer the host is waiting for, or null if nobody in particular is up. */
function whoAnswers(game: GameState, players: RosterPlayer[]): { id: string; team: TeamId } | null {
  const { faceoff, faceoffPlayers, controllingTeam, upNext } = publicGame(game, players);
  const team = game.phase === "faceoff" ? faceoff.turn : game.phase === "play" ? controllingTeam : null;
  if (!team) return null;
  const name = game.phase === "faceoff" ? faceoffPlayers[team] : upNext;
  const player = players.find((p) => p.team === team && p.name === name);
  return player ? { id: player.id, team } : null;
}

/** The awards ceremony as everyone may see it. */
function publicAwards(game: GameState, players: RosterPlayer[], teamNames: Record<TeamId, string>): PublicAwards {
  let current: PublicAward | null = null;
  if (game.award) {
    const { kind, moment } = game.award;
    current = {
      kind,
      playerIds: moment.playerId ? [moment.playerId] : players.filter((p) => p.team === moment.team).map((p) => p.id),
      winner: players.find((p) => p.id === moment.playerId)?.name ?? teamNames[moment.team],
      team: moment.team,
      prompt: moment.prompt,
      answer: moment.kind === "answer" ? moment.text : null,
      points: moment.kind === "miss" ? null : moment.points,
      laughs: moment.kind === "miss" ? moment.laughs.length : 0,
    };
  }
  return { current, left: awardsLeft(game) };
}

/** The game as everyone may see it: unrevealed answers are hidden. */
export function publicGame(
  game: GameState,
  players: RosterPlayer[],
  teamNames: Record<TeamId, string> = { A: "Team A", B: "Team B" },
): PublicGameState {
  const buzzer = game.buzz && players.find((p) => p.id === game.buzz!.playerId);
  // Players take turns in the order they joined.
  const pick = (team: TeamId, count: number): string | null => {
    const lineup = players.filter((p) => game.lineups[team].includes(p.id));
    // A team that was empty when the round started uses whoever has joined since.
    const roster = lineup.length ? lineup : players.filter((p) => p.team === team);
    return roster.length ? roster[count % roster.length].name : null;
  };
  // Each round the next teammate faces off. After a pair both miss, the ones after them step up.
  const faceoffSpot = game.round - 1 + game.faceoff.misses;
  const inRound = game.phase !== "lobby" && game.phase !== "gameOver" && game.phase !== "fastRound";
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
    faceoff: {
      turn: game.faceoff.turn,
      winner: game.faceoff.winner,
      clockEndsAt: game.faceoff.clockEndsAt,
      misses: game.faceoff.misses,
    },
    stealEndsAt: game.phase === "steal" ? game.stealEndsAt : null,
    faceoffSeconds: game.faceoffSeconds,
    faceoffPlayers: {
      A: inRound ? pick("A", faceoffSpot) : null,
      B: inRound ? pick("B", faceoffSpot) : null,
    },
    // The face-off player has already answered, so play starts with the teammate after them.
    upNext:
      game.phase === "play" && game.controllingTeam
        ? pick(game.controllingTeam, faceoffSpot + 1 + game.turns[game.controllingTeam])
        : null,
    roundResult: game.roundResult && { ...game.roundResult },
    winningScore: game.winningScore,
    decided: isGameDecided(game),
    questionsLeft: game.upcoming.length,
    fast: game.fast && publicFastRound(game.fast),
    suddenDeath: game.suddenDeath,
    winner: game.phase === "gameOver" || game.phase === "fastRound" ? leader(game) : null,
    awards: game.phase === "gameOver" ? publicAwards(game, players, teamNames) : null,
    family: { count: game.family.questions.length, mode: game.family.mode },
    lastEvent: { ...game.lastEvent },
  };
}
