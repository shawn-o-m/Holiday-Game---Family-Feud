// The "protocol": every message the screens and the server send each other
// over Socket.IO, with its exact shape. Both sides import these types, so
// TypeScript catches it if they ever disagree.

import type { PublicAwards } from "./awards";
import type { FamilyMode } from "./familyQuestions";
import type { PublicFastRound } from "./fastRound";
import type { GameAction, GameEventType, Phase } from "./game";
import type { LookId } from "./looks";
import type { MicSignal } from "./micSignal";
import type { Question } from "./questions";
import type { EntranceId } from "./walkOn";

export type TeamId = "A" | "B";

/** Reactions players can send from their phones; the TV shows them and plays a cheer. */
export const CHEERS = ["good", "clap", "ooh", "haha"] as const;
export type CheerKind = (typeof CHEERS)[number];
export interface Cheer {
  kind: CheerKind;
  name: string;
  team: TeamId | null;
}
export const TEAM_IDS: readonly TeamId[] = ["A", "B"];

/** A player as everyone in the room sees them (no secrets in here). */
export interface PublicPlayer {
  id: string;
  name: string;
  team: TeamId | null;
  connected: boolean;
  /**
   * Which selfie to show for them (goes up with each retake), or null for none.
   * The picture itself is sent once, in "room:photo", because it's far too big
   * to resend with every change to the room.
   */
  photo: number | null;
  /** How the TV announces them when they walk on, or null if they didn't pick one. */
  nickname: string | null;
  /** Their walk-on style, or null for "surprise me". */
  entrance: EntranceId | null;
}

/** The host's selfie is kept with the players' ones, under this id. (Player ids are long and random.) */
export const HOST_ID = "host";

/** A player's (or the host's) selfie: a small square JPEG, as a data URL, and the look they put on it. */
export interface PlayerPhoto {
  playerId: string;
  version: number;
  data: string;
  look: LookId;
}

/**
 * The game as everyone sees it. Answers that haven't been revealed are null,
 * so a curious player can't peek at them in their browser's developer tools.
 */
export interface PublicGameState {
  phase: Phase;
  round: number;
  multiplier: number;
  prompt: string | null;
  /** One slot per answer: the answer once revealed, otherwise null. */
  slots: ({ text: string; points: number } | null)[];
  bank: number;
  strikes: number;
  faceoffStrikes: number;
  scores: Record<TeamId, number>;
  controllingTeam: TeamId | null;
  buzz: { playerId: string; name: string; team: TeamId } | null;
  /** Face-off progress: whose turn it is and who won (null until decided). */
  faceoff: {
    turn: TeamId | null;
    winner: TeamId | null;
    clockEndsAt: number | null;
    /** How many pairs have both missed: then teammates answer in turn, without buzzers. */
    misses: number;
  };
  /** During a steal: when the stealing team's huddle time runs out (server time, ms). */
  stealEndsAt: number | null;
  /** Seconds to answer after buzzing in (0 = no clock). */
  faceoffSeconds: number;
  /** Who steps up for each team in this round's face-off (players take turns). */
  faceoffPlayers: Record<TeamId, string | null>;
  /** During play: the player whose turn it is to answer. */
  upNext: string | null;
  roundResult: { team: TeamId; points: number; stolen: boolean } | null;
  winningScore: number;
  /** True when the next "next round" will end the game. */
  decided: boolean;
  questionsLeft: number;
  /** The bonus game, once it starts. */
  fast: PublicFastRound | null;
  /** True during the sudden-death round (one face-off decides the game). */
  suddenDeath: boolean;
  /** Once the main game is over: the winning team, or null for a tie. */
  winner: TeamId | null;
  /** The awards ceremony, once the main game is over. */
  awards: PublicAwards | null;
  /** How many family-written questions are in this game, and how they're used. */
  family: { count: number; mode: FamilyMode };
  lastEvent: { seq: number; type: GameEventType; index?: number };
}

/** Who runs the game: a person ("off"), or the game itself ("on", or "paused" for a snack break). */
export const AUTO_MODES = ["off", "on", "paused"] as const;
export type AutoMode = (typeof AUTO_MODES)[number];

/** Things a player can decide on their phone when nobody is hosting. */
export const PLAYER_CHOICES = ["play", "pass", "fastPlayer", "fastStart"] as const;
export type PlayerChoice = (typeof PLAYER_CHOICES)[number];

/**
 * Answers from players' phones, as every screen sees it. With a person hosting
 * (`mode` "off") phones are an optional extra. Otherwise they run the game.
 */
export interface PublicAuto {
  mode: AutoMode;
  /** With a person hosting: may players send answers from their phones? The host can switch this off. */
  phoneAnswers: boolean;
  /** Whose phones may give the answer now (more than one only if the player's own phone dropped out). */
  speakerIds: string[];
  /** When they have to start answering by (server time, ms), or null when there's no clock. */
  answerBy: number | null;
  /** The speaker is talking (or typing) right now. */
  listening: boolean;
  /** The last answer and what the game heard (null: they ran out of time). `seq` is the event it caused. */
  heard: { seq: number; name: string; text: string | null } | null;
  /** Something players decide on their phones, and whose phones show it. */
  deciding: { kind: "playOrPass" | "fastPlayer" | "fastStart"; playerIds: string[] } | null;
  /** Can the last call be taken back? */
  canUndoCall: boolean;
}

/** What happened to a phone answer. */
export type AnswerOutcome =
  /** Decided: the board moves on. */
  | "judged"
  /** Already on the board: say another one. */
  | "taken"
  /** A person is hosting, and they decide this one. */
  | "host"
  /** Nobody is hosting and it was close: say it another way. */
  | "closer";

/** With a person hosting: an answer from a phone that needs their decision. Only the host gets this. */
export interface HostSaid {
  name: string;
  text: string;
  /** The board answer that comes closest, or null if none do. */
  closest: number | null;
}

/** One player's entrance on the TV. */
export interface WalkOn {
  /** Goes up with every entrance, so screens can tell them apart. */
  id: number;
  playerId: string;
  nextPlayerId: string | null;
  entrance: EntranceId;
  /** "3 of 8". */
  number: number;
  total: number;
  /**
   * Before a family's first player: the host's character is introducing the
   * whole family. `playerId` is who comes on after that.
   */
  introducing: boolean;
  /** The first of a family that wasn't introduced, so the announcer also says the family's name. */
  firstOfTeam: boolean;
  /** How long it lasts, and how much of it has gone by (ms). */
  ms: number;
  playedMs: number;
}

/** Everything a screen needs to draw itself. Sent whenever it changes. */
export interface RoomState {
  code: string;
  teams: Record<TeamId, { name: string }>;
  players: PublicPlayer[];
  /** The host's optional selfie, in the same form as a player's `photo`. */
  host: { id: typeof HOST_ID; photo: number | null };
  hostConnected: boolean;
  /** Does the TV's announcer voice read questions and call "Survey says!"? */
  voice: boolean;
  /**
   * While the host's recorded welcome plays (after "Start the game", before
   * round 1): how many milliseconds of it have played. Otherwise null.
   */
  welcomePlayedMs: number | null;
  /** Whether the TV managed to play the welcome (null: not known yet), so the host isn't left guessing. */
  welcomeSound: "playing" | "failed" | null;
  /** Does every player get a walk-on moment before round 1? The host can switch it off. */
  walkOns: boolean;
  /** Who is walking on right now, or null. */
  walkOn: WalkOn | null;
  /** TV boards watching this room, and how many have their sound on. */
  tv: { boards: number; soundOn: number };
  auto: PublicAuto;
  game: PublicGameState;
}

/** What the host can do. Buzzing is for players, so it's left out. */
export type HostAction =
  | Exclude<GameAction, { type: "buzz" } | { type: "fastStartClock" }>
  // The server adds the time when the clock starts, so every screen agrees.
  | { type: "fastStartClock" }
  | { type: "undo" }
  // The host buzzes in for a team (someone shouted, or their phone isn't working).
  | { type: "hostBuzz"; team: TeamId }
  | { type: "renameTeam"; team: TeamId; name: string }
  // Start the show: the host's recorded welcome plays, then round 1 starts by itself.
  | { type: "playWelcome" }
  // Go to the walk-ons, skipping the welcome (or the rest of it).
  | { type: "startWalkOns" }
  // Move on from this player's entrance (`id` from the room state, so a late tap can't skip someone else).
  | { type: "nextWalkOn"; id: number }
  // Walk-ons before round 1, or not.
  | { type: "setWalkOns"; on: boolean }
  // Take back a nickname that shouldn't be on the TV.
  | { type: "clearNickname"; playerId: string }
  // Stop the welcome or the walk-ons and go back to the lobby.
  | { type: "cancelWelcome" }
  // Turn the TV's announcer voice on or off.
  | { type: "setVoice"; on: boolean }
  // Let the game host itself, pause it, or take over.
  | { type: "setAuto"; mode: AutoMode }
  // While hosting: let players send answers from their phones, or not.
  | { type: "setPhoneAnswers"; on: boolean }
  // The automatic host got it wrong: go back to just before the last answer.
  | { type: "undoCall" };

/** Replies use this shape: either it worked, with data, or here's why not. */
export type Result<T> = { ok: true; data: T } | { ok: false; error: string };

export interface ClientToServerEvents {
  /** Host makes a new room. The hostToken lets the host get back in after a reload. */
  "host:create": (reply: (result: Result<{ code: string; hostToken: string }>) => void) => void;
  /** Host reconnects to a room they created. */
  "host:resume": (
    args: { code: string; hostToken: string },
    reply: (result: Result<null>) => void,
  ) => void;
  /** The TV board watches a room (read-only). */
  "board:watch": (args: { code: string; soundOn?: boolean }, reply: (result: Result<null>) => void) => void;
  /** A TV board says whether its sound is on, so the host can be warned if it isn't. */
  "board:sound": (args: { on: boolean }) => void;
  /** A TV board says whether the host's recorded welcome is really playing. */
  "board:welcome": (args: { playing: boolean }) => void;
  /** A phone joins a room. Send the playerToken from an earlier join to rejoin as the same player. */
  "player:join": (
    args: { code: string; name: string; playerToken?: string },
    reply: (result: Result<{ playerId: string; playerToken: string }>) => void,
  ) => void;
  /** The host runs the game: reveal, strike, give control, next round... */
  "host:action": (action: HostAction, reply: (result: Result<null>) => void) => void;
  /** A player hits their buzzer during the face-off. */
  "player:buzz": (reply: (result: Result<null>) => void) => void;
  /**
   * The player whose turn it is started (or stopped) talking.
   * `turn` is the event number their screen shows, so late messages are ignored.
   */
  "player:listening": (args: { turn: number; on: boolean }) => void;
  /**
   * What the player said into their phone, as text, best guess first.
   */
  "player:answer": (
    args: { turn: number; heard: string[] },
    reply: (result: Result<AnswerOutcome>) => void,
  ) => void;
  /** Automatic host: play or pass, or stepping up for the Fast Round. */
  "player:choose": (args: { turn: number; choice: PlayerChoice }, reply: (result: Result<null>) => void) => void;
  /**
   * The host adds, retakes or (with null) removes their optional selfie. It
   * carries the hostToken because phones often drop the connection while the
   * camera is open, and then this can arrive before "host:resume".
   */
  "host:setPhoto": (
    args: { code: string; hostToken: string; photo: string | null; look?: LookId },
    reply: (result: Result<null>) => void,
  ) => void;
  /** The host asks every TV board in the room to play a test sound. */
  "host:soundCheck": () => void;
  /** Connecting the host's microphone to a TV: from the host to one TV (`to`) or to all of them (null), and back. */
  "mic:signal": (args: { to: string | null; signal: MicSignal }) => void;
  /** A player cheers ("Good answer!", a clap...). Limited to one a second per player. */
  "player:cheer": (args: { kind: CheerKind }) => void;
  /** A player picks (or switches) team. */
  "player:pickTeam": (args: { team: TeamId }, reply: (result: Result<null>) => void) => void;
  /** A player sets up their walk-on. Both parts are optional. */
  "player:setWalkOn": (
    args: { nickname: string; entrance: EntranceId | null },
    reply: (result: Result<null>) => void,
  ) => void;
  /** A player adds, retakes or (with null) removes their optional selfie. */
  "player:setPhoto": (args: { photo: string | null; look?: LookId }, reply: (result: Result<null>) => void) => void;
}

export interface ServerToClientEvents {
  "room:state": (state: RoomState) => void;
  /** Sent on connect, so pages can tell if they're older than the server. */
  "server:version": (version: string) => void;
  /** Only sent to the host: the current question with every answer. */
  "host:question": (question: Question | null) => void;
  /** Only sent to the host during the Fast Round: every question and answer given so far. */
  "host:fast": (fast: HostFastView | null) => void;
  /** Only sent to the host: a phone answer waiting for their decision, or null. */
  "host:said": (said: HostSaid | null) => void;
  /** The host asked the TV to play a test sound. */
  "room:soundCheck": () => void;
  /** Connecting the host's microphone. Only sent between the host and the TV boards. */
  "mic:signal": (args: { from: string; signal: MicSignal }) => void;
  /** A selfie. Only sent to the TV boards and to the device of the player (or host) it belongs to. */
  "room:photo": (photo: PlayerPhoto) => void;
  /** Someone cheered. Not part of the room state: it's a moment, not something to remember. */
  "room:cheer": (cheer: Cheer) => void;
  /** The room no longer exists (for example, it expired). */
  "room:closed": () => void;
}

/** What the host sees in the Fast Round: every answer, so they can match what players say. */
export interface HostFastView {
  questions: Question[];
  /** answers[player][question]: the survey answer index, or null for no match. */
  answers: [(number | null)[], (number | null)[]];
}
