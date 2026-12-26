// Room logic: plain TypeScript with no networking, so it's easy to test.
// The Socket.IO layer (src/server/socketHandlers.ts) calls into this.
import { randomUUID } from "node:crypto";
import { addLaugh, addMoment, awardsLeft, type PublicAward, type PublicAwards } from "./awards";
import { answerBy, deciding, FAST_EXTRA_SECONDS, nextStep, speakers } from "./autopilot";
import { publicFastRound } from "./fastRound";
import { isPass, judge, MAX_SAID_LENGTH } from "./judge";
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
import { HOST_ID } from "./protocol";
import type {
  AnswerOutcome,
  AutoMode,
  HostAction,
  HostFastView,
  HostSaid,
  PlayerChoice,
  PlayerPhoto,
  PublicAuto,
  PublicGameState,
  PublicPlayer,
  Result,
  RoomState,
  TeamId,
  WalkOn,
} from "./protocol";
import { QUESTION_BANK, type Question } from "./questions";
import { cleanNickname, ENTRANCE_IDS, MAX_NICKNAME_LENGTH, TEAM_INTRO_MS, walkOnMs, walkOnOrder, type EntranceId } from "./walkOn";

export const MAX_PLAYERS = 16;
export const MAX_NAME_LENGTH = 16;
export const MAX_TEAM_NAME_LENGTH = 20;
/** How many steps back the host can undo. */
export const UNDO_LIMIT = 100;

/** Length of public/audio/host-intro.mp3 (42.4 s) plus a moment for it to load. */
export const WELCOME_MS = 42_900;
/** A quick second tap on "Start the game" must not skip the welcome. */
const DOUBLE_TAP_MS = 1500;
/** Tapping "Next player" twice by accident must not skip two people. */
const NEXT_WALK_ON_MS = 500;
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
  /** When the host last tapped a button that starts the opening (ms). */
  openedAt: number;
  /** Does everyone get a walk-on before round 1? */
  walkOns: boolean;
  /** The walk-ons going on now, or null. */
  walkOn: WalkOnShow | null;
  /** Counts up with every entrance. */
  walkOnCount: number;
  teams: Record<TeamId, { name: string }>;
  players: Player[];
  /**
   * Players' selfies by player id, and the host's under HOST_ID. They live only here, in memory: never on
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
  auto: AutoHost;
}

/** Players walking on one by one. */
interface WalkOnShow {
  id: number;
  /** Player ids, in order. Latecomers are added at the end. */
  order: string[];
  index: number;
  /** "family": the host's character introduces the family of whoever is next. "player": they're on. */
  step: "family" | "player";
  /** Was this player's family introduced just before them? */
  introduced: boolean;
  /** For whoever is on now. Kept here so it can't change halfway through. */
  entrance: EntranceId;
  startedAt: number;
  ms: number;
}

/** What the server remembers about phone answers and the automatic host (see autopilot.ts). */
interface AutoHost {
  mode: AutoMode;
  phoneAnswers: boolean;
  /** A phone answer waiting for the person hosting to decide. */
  said: (HostSaid & { seq: number }) | null;
  /** The turn (event number) in which the automatic host already said "say it another way". */
  nudged: number | null;
  /** When the last thing happened (ms). Every wait counts from here. */
  turnAt: number;
  /** The speaker's phone is listening. `times` stops anyone from stalling forever. */
  talking: { seq: number; on: boolean; since: number; times: number } | null;
  heard: PublicAuto["heard"];
  /** The game just before the last answer, so a wrong call can be taken back. */
  beforeCall: GameState | null;
}

/** A player can restart talking (or switch to typing) this many times per turn. */
const MAX_TALKING_TIMES = 3;
/** How many guesses from speech recognition we look at. */
export const MAX_GUESSES = 5;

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
      openedAt: 0,
      walkOns: true,
      walkOn: null,
      walkOnCount: 0,
      teams: { A: { name: "Team Tinsel" }, B: { name: "Team Snowflake" } },
      players: [],
      photos: new Map(),
      photoCount: 0,
      gameOverAt: null,
      game: createGame({ questions: this.questions }),
      history: [],
      lastActivity: this.now(),
      auto: { mode: "off", phoneAnswers: true, said: null, nudged: null, turnAt: this.now(), talking: null, heard: null, beforeCall: null },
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
      nickname: null,
      entrance: null,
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
    // Just in time: they get an entrance too.
    if (room.walkOn && !room.walkOn.order.includes(playerId)) room.walkOn.order.push(playerId);
    this.touch(room);
    return ok(null);
  }

  /** Saves how a player walks on. An empty nickname means none, and a null entrance means "surprise me". */
  setWalkOn(code: string, playerId: string, rawNickname: string, entrance: EntranceId | null): Result<null> {
    const room = this.rooms.get(code);
    const player = room?.players.find((p) => p.id === playerId);
    if (!room || !player) return fail("You're not in this room.");
    if (room.game.phase !== "lobby") return fail("The game has already started.");
    const nickname = cleanNickname(rawNickname);
    if (nickname === undefined) return fail(`Keep your nickname to ${MAX_NICKNAME_LENGTH} characters.`);
    player.nickname = nickname;
    player.entrance = entrance;
    this.touch(room);
    return ok(null);
  }

  private clearNickname(code: string, playerId: string): Result<null> {
    const room = this.rooms.get(code);
    const player = room?.players.find((p) => p.id === playerId);
    if (!room || !player) return fail("That player isn't in this room.");
    player.nickname = null;
    this.touch(room);
    return ok(null);
  }

  /** Saves a player's selfie and its look, or removes it with null. */
  setPhoto(code: string, playerId: string, data: unknown, look?: unknown): Result<null> {
    const room = this.rooms.get(code);
    const player = room?.players.find((p) => p.id === playerId);
    if (!room || !player) return fail("You're not in this room.");
    return this.savePhoto(room, playerId, data, look);
  }

  /** The same for the host. The token proves who they are. */
  setHostPhoto(input: string, hostToken: string, data: unknown, look?: unknown): Result<{ code: string }> {
    const room = this.findRoom(input);
    if (!room) return fail("That room doesn't exist anymore.");
    if (room.hostToken !== hostToken) return fail("You're not the host of this room.");
    const saved = this.savePhoto(room, HOST_ID, data, look);
    return saved.ok ? ok({ code: room.code }) : saved;
  }

  private savePhoto(room: Room, id: string, data: unknown, look: unknown): Result<null> {
    if (data === null) {
      room.photos.delete(id);
      this.touch(room);
      return ok(null);
    }
    // Selfies are deleted when the game ends, so don't accept new ones after that.
    if (room.game.phase === "gameOver" || room.game.phase === "fastRound") {
      return fail("This game is over. You can add a selfie for the next one.");
    }
    if (!isSelfieData(data)) return fail("That photo didn't work. Try taking it again.");
    room.photos.set(id, { playerId: id, version: ++room.photoCount, data, look: parseLook(look) });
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
    if (action.type === "setAuto") return this.setAuto(code, action.mode);
    if (action.type === "undoCall") return this.undoCall(code);
    if (action.type === "setPhoneAnswers") return this.setPhoneAnswers(code, action.on);
    if (action.type === "reveal" || action.type === "strike") return this.hostCall(code, action);
    if (action.type === "playWelcome") return this.playWelcome(code);
    if (action.type === "cancelWelcome") return this.cancelWelcome(code);
    if (action.type === "startWalkOns") return this.startWalkOns(code);
    if (action.type === "nextWalkOn") return this.nextWalkOn(code, action.id);
    if (action.type === "setWalkOns") return this.setWalkOns(code, action.on);
    if (action.type === "clearNickname") return this.clearNickname(code, action.playerId);
    if (action.type === "startGame") return this.startGame(code);
    if (action.type === "hostBuzz") return this.hostBuzz(code, action.team);
    if (action.type === "fastStartClock") return this.updateGame(code, { type: "fastStartClock", now: this.now() });
    return this.updateGame(code, action);
  }

  private playWelcome(code: string): Result<null> {
    const room = this.rooms.get(code);
    if (!room) return fail("That room doesn't exist anymore.");
    if (room.game.phase !== "lobby") return fail("The game has already started.");
    if (room.welcomeStartedAt === null && !room.walkOn) {
      room.openedAt = this.now();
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
    room.walkOn = null;
    this.touch(room);
    return ok(null);
  }

  private setWalkOns(code: string, on: boolean): Result<null> {
    const room = this.rooms.get(code);
    if (!room) return fail("That room doesn't exist anymore.");
    room.walkOns = on;
    this.touch(room);
    return ok(null);
  }

  /** Brings players on one by one, instead of the rest of the welcome if it's playing. */
  private startWalkOns(code: string): Result<null> {
    const room = this.rooms.get(code);
    if (!room) return fail("That room doesn't exist anymore.");
    if (room.game.phase !== "lobby") return fail("The game has already started.");
    if (room.walkOn) return ok(null); // a second tap
    const order = walkOnOrder(room.players);
    if (!order.length) return fail("Nobody has picked a team yet.");
    if (room.welcomeStartedAt === null) room.openedAt = this.now();
    room.welcomeStartedAt = null;
    this.bringOn(room, order, 0);
    this.touch(room);
    return ok(null);
  }

  /** Brings on the next player, or first the host's character (if there is one) to introduce a new family. */
  private bringOn(room: Room, order: string[], index: number, introduced = false): void {
    const player = room.players.find((p) => p.id === order[index]);
    const introduce = !introduced && room.photos.has(HOST_ID) && this.isFirstOfTeam(room, order, index);
    room.walkOn = {
      id: ++room.walkOnCount,
      order,
      index,
      step: introduce ? "family" : "player",
      introduced,
      // Whoever didn't pick a style still gets one, different from their neighbors'.
      entrance: player?.entrance ?? ENTRANCE_IDS[index % ENTRANCE_IDS.length],
      startedAt: this.now(),
      ms: introduce ? TEAM_INTRO_MS : walkOnMs(order.length),
    };
  }

  private isFirstOfTeam(room: Room, order: string[], index: number): boolean {
    const teamOf = (playerId: string) => room.players.find((p) => p.id === playerId)?.team;
    return !order.slice(0, index).some((earlier) => teamOf(earlier) === teamOf(order[index]));
  }

  /** The next player (or family) comes on, or round 1 starts after the last one. */
  private advanceWalkOn(room: Room): Result<null> {
    const { order, index, step } = room.walkOn!;
    if (step === "family") {
      this.bringOn(room, order, index, true);
      this.touch(room);
      return ok(null);
    }
    if (index + 1 < order.length) {
      this.bringOn(room, order, index + 1);
      this.touch(room);
      return ok(null);
    }
    room.walkOn = null;
    return this.updateGame(room.code, { type: "startGame" });
  }

  private nextWalkOn(code: string, id: number): Result<null> {
    const room = this.rooms.get(code);
    if (!room) return fail("That room doesn't exist anymore.");
    if (room.walkOn?.id !== id || this.now() - room.walkOn.startedAt < NEXT_WALK_ON_MS) return ok(null);
    return this.advanceWalkOn(room);
  }

  /** Moves the walk-ons along in every room where it's time. Returns their codes. */
  runWalkOns(): string[] {
    const due = [...this.rooms.values()].filter(({ walkOn }) => walkOn && this.now() - walkOn.startedAt >= walkOn.ms);
    due.forEach((room) => this.advanceWalkOn(room));
    return due.map((room) => room.code);
  }

  /** Starts round 1 right away, skipping the rest of the welcome or the walk-ons. */
  private startGame(code: string): Result<null> {
    const room = this.rooms.get(code);
    const opening = room && (room.welcomeStartedAt !== null || room.walkOn !== null);
    if (opening && this.now() - room.openedAt < DOUBLE_TAP_MS) return ok(null);
    const result = this.updateGame(code, { type: "startGame" });
    if (result.ok && room) {
      room.welcomeStartedAt = null;
      room.walkOn = null;
    }
    return result;
  }

  /** Starts the walk-ons (or round 1) in every room whose welcome has finished. Returns their codes. */
  finishWelcomes(): string[] {
    const started: string[] = [];
    for (const room of this.rooms.values()) {
      if (room.welcomeStartedAt === null || this.now() - room.welcomeStartedAt < WELCOME_MS) continue;
      const next = room.walkOns && walkOnOrder(room.players).length ? this.startWalkOns(room.code) : this.startGame(room.code);
      if (next.ok) started.push(room.code);
      else room.welcomeStartedAt = null;
    }
    return started;
  }

  private setAuto(code: string, mode: AutoMode): Result<null> {
    const room = this.rooms.get(code);
    if (!room) return fail("That room doesn't exist anymore.");
    if (mode === "paused" && room.game.fast?.stage === "answering") return fail("Let the Fast Round clock finish first.");
    room.auto = { ...room.auto, mode, turnAt: this.now(), talking: null };
    this.touch(room);
    return ok(null);
  }

  private setPhoneAnswers(code: string, on: boolean): Result<null> {
    const room = this.rooms.get(code);
    if (!room) return fail("That room doesn't exist anymore.");
    room.auto = { ...room.auto, phoneAnswers: on, said: null, talking: null };
    this.touch(room);
    return ok(null);
  }

  /** The host reveals an answer or gives a strike. If it settles a phone answer, the TV shows what was said. */
  private hostCall(code: string, action: { type: "reveal"; index: number } | { type: "strike" }): Result<null> {
    const room = this.rooms.get(code);
    if (!room) return fail("That room doesn't exist anymore.");
    const before = room.game;
    const said = this.getHostSaid(code);
    // The server stamps the time, so the steal huddle clock agrees on every screen.
    const result = this.updateGame(code, action.type === "strike" ? { type: "strike", at: this.now() } : action);
    if (result.ok && said) this.noteCall(room, before, said.name, said.text);
    return result;
  }

  /** A phone answer that's waiting for the host. It's gone as soon as anything else happens. */
  getHostSaid(code: string): HostSaid | null {
    const room = this.rooms.get(code);
    const said = room?.auto.said;
    if (!room || !said || room.auto.mode !== "off" || said.seq !== room.game.lastEvent.seq) return null;
    return { name: said.name, text: said.text, closest: said.closest };
  }

  /** Checks that a player's message is for what's happening right now. */
  private autoTurn(code: string, turn: number): Result<{ room: Room; pub: PublicGameState }> {
    const room = this.rooms.get(code);
    if (!room) return fail("That room doesn't exist anymore.");
    if (room.auto.mode === "off" && !room.auto.phoneAnswers) return fail("The host is running this game.");
    if (room.auto.mode === "paused") return fail("The game is paused.");
    if (turn !== room.game.lastEvent.seq) return fail("Too late, the game has moved on.");
    return ok({ room, pub: publicGame(room.game, room.players) });
  }

  /** The speaker started or stopped talking, so the clock can wait for them. Returns true if anything changed. */
  setTalking(code: string, playerId: string, turn: number, on: boolean): boolean {
    const found = this.autoTurn(code, turn);
    if (!found.ok) return false;
    const { room, pub } = found.data;
    if (!this.maySpeak(room, pub).includes(playerId)) return false;
    const old = room.auto.talking?.seq === turn ? room.auto.talking : null;
    if (!on) {
      if (!old?.on) return false;
      room.auto.talking = { ...old, on: false };
      return true;
    }
    const times = (old?.times ?? 0) + 1;
    if (times > MAX_TALKING_TIMES) return false;
    room.auto.talking = { seq: turn, on: true, since: this.now(), times };
    this.touch(room);
    return true;
  }

  /**
   * A player said something into their phone, so is it on the board? If a person
   * is hosting, the game only settles the certain ones, and never gives a strike.
   */
  answer(code: string, playerId: string, turn: number, rawHeard: string[]): Result<AnswerOutcome> {
    const found = this.autoTurn(code, turn);
    if (!found.ok) return found;
    const { room, pub } = found.data;
    if (!this.maySpeak(room, pub).includes(playerId)) return fail("It's not your turn to answer.");
    const heard = rawHeard
      .slice(0, MAX_GUESSES)
      .map((text) => text.trim().replace(/\s+/g, " ").slice(0, MAX_SAID_LENGTH))
      .filter(Boolean);
    if (!heard.length) return fail("I didn't catch that. Try again.");
    if (room.game.phase === "fastRound") return this.fastAnswer(room, heard);

    const before = room.game;
    const verdict = judge(before.question!, heard, before.revealed);
    const done = (outcome: AnswerOutcome) => {
      room.auto.talking = room.auto.talking && { ...room.auto.talking, on: false };
      return ok(outcome);
    };
    if (verdict?.certainty === "sure" && before.revealed[verdict.index]) return done("taken");
    if (room.auto.mode === "off" && verdict?.certainty !== "sure") {
      const closest = verdict && !before.revealed[verdict.index] ? verdict.index : null;
      room.auto.said = { seq: turn, name: this.nameOf(room, playerId), text: heard[0], closest };
      this.touch(room);
      return done("host");
    }
    if (verdict && before.revealed[verdict.index]) return done("taken");
    if (verdict?.certainty === "unsure" && room.auto.nudged !== turn) {
      // Nobody is hosting. Like a kind host, ask them once to be clearer.
      room.auto.nudged = turn;
      return done("closer");
    }
    // Different words with the same meaning count.
    const index = verdict && verdict.certainty !== "unsure" ? verdict.index : null;
    const result = this.updateGame(code, index === null ? { type: "strike", at: this.now() } : { type: "reveal", index });
    if (!result.ok) return result;
    this.noteCall(room, before, this.nameOf(room, playerId), heard[0]);
    return ok("judged");
  }

  private fastAnswer(room: Room, heard: string[]): Result<AnswerOutcome> {
    const f = room.game.fast!;
    const q = f.pending[0];
    if (isPass(heard) && f.pending.length > 1) {
      const passed = this.updateGame(room.code, { type: "fastPass" });
      return passed.ok ? ok("judged") : passed;
    }
    const said = f.turn === 1 ? f.answers[0][q] : null;
    // No time to ask in the Fast Round, so anything close counts.
    const index = judge(f.questions[q], heard, f.questions[q].answers.map((_, i) => i === said))?.index ?? null;
    const repeated = index !== null && index === said;
    const result = this.updateGame(room.code, repeated ? { type: "fastDuplicate" } : { type: "fastAnswer", index });
    if (!result.ok) return result;
    return ok(repeated ? "taken" : "judged");
  }

  /** Whose phones may answer now. With a person hosting, not in the Fast Round: the host keeps up better. */
  private maySpeak(room: Room, pub: PublicGameState): string[] {
    const { mode, phoneAnswers } = room.auto;
    if (mode === "paused" || (mode === "off" && (!phoneAnswers || pub.phase === "fastRound"))) return [];
    return speakers(pub, room.players);
  }

  private nameOf(room: Room, playerId: string): string {
    return room.players.find((p) => p.id === playerId)?.name ?? "Someone";
  }

  /** Remembers the last call: what was heard, and how to take it back. */
  private noteCall(room: Room, before: GameState, name: string, text: string | null): void {
    room.auto.heard = { seq: room.game.lastEvent.seq, name, text };
    room.auto.beforeCall = before;
  }

  /** The judge got it wrong: go back to just before the last answer, so the player can say it again. */
  private undoCall(code: string): Result<null> {
    const room = this.rooms.get(code);
    if (!room) return fail("That room doesn't exist anymore.");
    const { beforeCall } = room.auto;
    const at = beforeCall ? room.history.lastIndexOf(beforeCall) : -1;
    if (at < 0) return fail("There's no call to take back.");
    room.history.length = at + 1;
    return this.undo(code);
  }

  /** A player decides something on their phone: play or pass, or stepping up for the Fast Round. */
  choose(code: string, playerId: string, turn: number, choice: PlayerChoice): Result<null> {
    const found = this.autoTurn(code, turn);
    if (!found.ok) return found;
    const { room, pub } = found.data;
    if (room.auto.mode === "off") return fail("The host decides that.");
    const open = deciding(pub, room.players);
    const kind = choice === "play" || choice === "pass" ? "playOrPass" : choice;
    if (open?.kind !== kind || !open.playerIds.includes(playerId)) return fail("That's not up to you right now.");
    if (choice === "play" || choice === "pass") return this.updateGame(code, { type: "playOrPass", choice });
    if (choice === "fastPlayer") return this.updateGame(code, { type: "fastPickPlayer", name: this.nameOf(room, playerId) });
    return this.updateGame(code, { type: "fastStartClock", now: this.now(), extraSeconds: FAST_EXTRA_SECONDS });
  }

  /** Makes the automatic host's next move in every room where it's due. Returns their codes. */
  runAutoHosts(): string[] {
    const moved: string[] = [];
    for (const room of this.rooms.values()) {
      if (room.auto.mode !== "on") continue;
      try {
        if (this.runAutoHost(room)) moved.push(room.code);
      } catch (error) {
        // A bug here must never stop the server, which would end everyone's game.
        // Hand the game back to the person who set it up, right where it is.
        console.error(`Automatic host failed in room ${room.code}`, error);
        room.auto.mode = "off";
        moved.push(room.code);
      }
    }
    return moved;
  }

  private runAutoHost(room: Room): boolean {
    const { game, auto } = room;
    const pub = publicGame(game, room.players);
    const talking = auto.talking?.seq === game.lastEvent.seq ? auto.talking.since : null;
    const step = nextStep(game, pub, room.players, auto.turnAt, talking);
    if (!step || this.now() < step.at) return false;
    if (!this.updateGame(room.code, step.action).ok) return false;
    if (step.action.type === "strike") {
      const who = whoAnswers(game, room.players);
      this.noteCall(room, game, who ? this.nameOf(room, who.id) : "", null);
    }
    return true;
  }

  private publicAuto(room: Room, pub: PublicGameState): PublicAuto {
    const { mode, phoneAnswers, turnAt, talking, heard, beforeCall } = room.auto;
    const speakerIds = this.maySpeak(room, pub);
    const listening = talking?.seq === room.game.lastEvent.seq && talking.on;
    const base = { mode, phoneAnswers, heard, speakerIds, listening, canUndoCall: beforeCall !== null && room.history.includes(beforeCall) };
    if (mode !== "on") return { ...base, answerBy: null, deciding: null };
    return {
      ...base,
      answerBy: answerBy(room.game, turnAt),
      deciding: deciding(pub, room.players),
    };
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
    room.walkOn = null;
    room.auto.turnAt = this.now();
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
    // If their phone dropped out, a teammate can buzz for them.
    const here = room.players.some((p) => p.name === facingOff && p.connected);
    if (facingOff && facingOff !== player.name && here) return fail(`It's ${facingOff}'s turn to face off.`);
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

  /**
   * The current question with all its answers. Only the host should see this,
   * and nobody should while the game hosts itself: then the host plays too.
   */
  getHostQuestion(code: string): Question | null {
    const room = this.rooms.get(code);
    if (room?.auto.mode !== "off") return null;
    const { game } = room;
    return game.phase !== "fastRound" ? game.question : null;
  }

  /** The Fast Round with every answer. Only the host should see this. */
  getHostFast(code: string): HostFastView | null {
    const room = this.rooms.get(code);
    if (room?.auto.mode !== "off") return null;
    const { fast } = room.game;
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
    room.auto.turnAt = this.now();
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
    const game = publicGame(room.game, room.players, { A: room.teams.A.name, B: room.teams.B.name });
    // The automatic host keeps its own clock (auto.answerBy), which waits while someone is talking.
    if (room.auto.mode !== "off") game.faceoff.clockEndsAt = null;
    return {
      code: room.code,
      teams: structuredClone(room.teams),
      host: { id: HOST_ID, photo: room.photos.get(HOST_ID)?.version ?? null },
      hostConnected: room.hostConnected,
      voice: room.voice,
      welcomePlayedMs: room.welcomeStartedAt === null ? null : this.now() - room.welcomeStartedAt,
      welcomeSound: room.welcomeStartedAt === null ? null : room.welcomeSound,
      walkOns: room.walkOns,
      walkOn: this.publicWalkOn(room),
      tv: { boards: room.boards.size, soundOn: [...room.boards.values()].filter(Boolean).length },
      players: room.players.map(({ id, name, team, connected, nickname, entrance }) => ({
        id,
        name,
        team,
        connected,
        photo: room.photos.get(id)?.version ?? null,
        nickname,
        entrance,
      })),
      auto: this.publicAuto(room, game),
      game,
    };
  }

  private publicWalkOn(room: Room): WalkOn | null {
    if (!room.walkOn) return null;
    const { id, order, index, step, introduced, entrance, ms, startedAt } = room.walkOn;
    return {
      id,
      playerId: order[index],
      nextPlayerId: order[index + 1] ?? null,
      entrance,
      number: index + 1,
      total: order.length,
      introducing: step === "family",
      firstOfTeam: !introduced && this.isFirstOfTeam(room, order, index),
      ms,
      playedMs: this.now() - startedAt,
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

type RosterPlayer = Pick<PublicPlayer, "id" | "name" | "team">;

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
