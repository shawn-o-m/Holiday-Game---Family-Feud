// The "protocol": every message the screens and the server send each other
// over Socket.IO, with its exact shape. Both sides import these types, so
// TypeScript catches it if they ever disagree.

export type TeamId = "A" | "B";
export const TEAM_IDS: readonly TeamId[] = ["A", "B"];

/** A player as everyone in the room sees them (no secrets in here). */
export interface PublicPlayer {
  id: string;
  name: string;
  team: TeamId | null;
  connected: boolean;
}

/** Everything a screen needs to draw the lobby. Sent whenever it changes. */
export interface RoomState {
  code: string;
  teams: Record<TeamId, { name: string }>;
  players: PublicPlayer[];
  hostConnected: boolean;
}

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
  "board:watch": (args: { code: string }, reply: (result: Result<null>) => void) => void;
  /** A phone joins a room. Send the playerToken from an earlier join to rejoin as the same player. */
  "player:join": (
    args: { code: string; name: string; playerToken?: string },
    reply: (result: Result<{ playerId: string; playerToken: string }>) => void,
  ) => void;
  /** A player picks (or switches) team. */
  "player:pickTeam": (args: { team: TeamId }, reply: (result: Result<null>) => void) => void;
}

export interface ServerToClientEvents {
  "room:state": (state: RoomState) => void;
  /** The room no longer exists (for example, it expired). */
  "room:closed": () => void;
}
