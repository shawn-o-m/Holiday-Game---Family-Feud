// Walk-on moments: before round 1, every player gets an entrance on the TV
// with a nickname, a spotlight and their own short tune. Players choose both
// on their phones, and both are optional. The tunes are in walkOnTunes.ts, and
// the pictures in src/components/WalkOn.tsx.
import type { RoomState, TeamId } from "./protocol";

export const ENTRANCE_IDS = ["star", "rock", "royal", "sleigh", "spy", "disco", "hero", "silly"] as const;
export type EntranceId = (typeof ENTRANCE_IDS)[number];

export const ENTRANCES: Record<EntranceId, { label: string; icon: string }> = {
  star: { label: "Superstar", icon: "🌟" },
  rock: { label: "Rock legend", icon: "🎸" },
  royal: { label: "Royalty", icon: "👑" },
  sleigh: { label: "Sleigh ride", icon: "🛷" },
  spy: { label: "Secret agent", icon: "🕵️" },
  disco: { label: "Dance floor", icon: "🪩" },
  hero: { label: "Action hero", icon: "💥" },
  silly: { label: "Total goofball", icon: "🤪" },
};

/** Messages come from browsers, so anything we don't know counts as "surprise me". */
export function parseEntrance(value: unknown): EntranceId | null {
  return ENTRANCE_IDS.find((id) => id === value) ?? null;
}

export const MAX_NICKNAME_LENGTH = 24;

/** Tidies a nickname. Returns null for none, or undefined if it's too long. */
export function cleanNickname(input: string): string | null | undefined {
  // Invisible characters could scramble the text on the TV. (U+200D stays: it joins emoji together.)
  const nickname = input.replace(/(?!\u200d)[\p{Cc}\p{Cf}]/gu, " ").trim().replace(/\s+/g, " ");
  if (nickname.length > MAX_NICKNAME_LENGTH) return undefined;
  return /[\p{L}\p{N}\p{S}\p{P}]/u.test(nickname) ? nickname : null;
}

/** For players who can't think of one. */
export const NICKNAME_IDEAS = [
  "The Gravy Boss",
  "Captain Leftovers",
  "The Cookie Bandit",
  "Queen of the Couch",
  "The Nap Champion",
  "Sir Snacks-a-Lot",
  "The Remote Keeper",
  "Turbo Turkey",
  "The Dessert Inspector",
  "Doctor Dance Moves",
  "The Pie Whisperer",
  "Early Bird Supreme",
  "The Human Playlist",
  "Lord of the Leftovers",
  "The Snowball Sniper",
  "Agent Eggnog",
  "The Hug Machine",
  "Thunder Slippers",
  "The Board Game Shark",
  "Mashed Potato Maestro",
];

/** A nickname idea that nobody in the room has, starting from a random one. */
export function suggestNickname(taken: (string | null)[], random = Math.random()): string {
  const start = Math.floor(random * NICKNAME_IDEAS.length);
  const ideas = [...NICKNAME_IDEAS.slice(start), ...NICKNAME_IDEAS.slice(0, start)];
  return ideas.find((idea) => !taken.includes(idea)) ?? ideas[0];
}

/** With a big family, everyone gets a bit less time, so it all fits in about a minute. */
const TOTAL_MS = 60_000;
const LONGEST_MS = 6500;
/** Long enough for the announcer and every tune. */
export const SHORTEST_WALK_ON_MS = 4500;

export function walkOnMs(players: number): number {
  return Math.round(Math.min(LONGEST_MS, Math.max(SHORTEST_WALK_ON_MS, TOTAL_MS / Math.max(1, players))));
}

/** How long the host's character introduces each family, before its players walk on. */
export const TEAM_INTRO_MS = 5000;

/** Everyone who gets an entrance: one family first, then the other. */
export function walkOnOrder(players: { id: string; team: TeamId | null }[]): string[] {
  return (["A", "B"] as const).flatMap((team) => players.filter((p) => p.team === team).map((p) => p.id));
}

/** What the announcer (or the person hosting) says for whoever is walking on, or the family being introduced. */
export function walkOnLine({ walkOn, players, teams }: Pick<RoomState, "walkOn" | "players" | "teams">): string | null {
  const player = players.find((p) => p.id === walkOn?.playerId);
  if (!walkOn || !player?.team) return null;
  if (walkOn.introducing) {
    const name = teams[player.team].name;
    return walkOn.number === 1 ? `Ladies and gentlemen, please welcome ${name}!` : `And now, here to take them on: ${name}!`;
  }
  const family = walkOn.firstOfTeam ? `From ${teams[player.team].name}: ` : "";
  return `${family}${player.nickname ? `${player.nickname}, ` : ""}${player.name}!`;
}
