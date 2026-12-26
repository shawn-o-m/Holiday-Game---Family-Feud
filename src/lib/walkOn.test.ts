import { describe, expect, it } from "vitest";
import type { PublicPlayer, WalkOn } from "./protocol";
import { cleanNickname, ENTRANCE_IDS, MAX_NICKNAME_LENGTH, NICKNAME_IDEAS, parseEntrance, SHORTEST_WALK_ON_MS, suggestNickname, walkOnLine, walkOnMs } from "./walkOn";
import { TUNE_EIGHTHS, TUNES, tuneSeconds } from "./walkOnTunes";

describe("cleanNickname", () => {
  it("tidies spaces and allows none", () => {
    expect(cleanNickname("  The   Boss ")).toBe("The Boss");
    expect(cleanNickname("   ")).toBeNull();
    expect(cleanNickname("x".repeat(25))).toBeUndefined();
  });

  it("drops invisible characters that would scramble the TV, but keeps accents and emoji", () => {
    expect(cleanNickname("\u202eBoss\u0000")).toBe("Boss");
    expect(cleanNickname("\u200b\u200d")).toBeNull();
    expect(cleanNickname("Élodie 👨‍👩‍👧")).toBe("Élodie 👨‍👩‍👧");
  });
});

describe("nickname ideas", () => {
  it("all fit, and skip the ones already taken", () => {
    for (const idea of NICKNAME_IDEAS) expect(cleanNickname(idea), `${idea} (max ${MAX_NICKNAME_LENGTH})`).toBe(idea);
    expect(suggestNickname([NICKNAME_IDEAS[0], null], 0)).toBe(NICKNAME_IDEAS[1]);
    expect(suggestNickname([], 0.9999)).toBe(NICKNAME_IDEAS.at(-1));
    expect(suggestNickname(NICKNAME_IDEAS, 0)).toBe(NICKNAME_IDEAS[0]);
  });
});

describe("walk-on timing", () => {
  it("gives small families longer and big ones less, never too short for the tune", () => {
    expect(walkOnMs(2)).toBe(6500);
    expect(walkOnMs(12)).toBe(5000);
    expect(walkOnMs(16)).toBe(SHORTEST_WALK_ON_MS);
  });

  it.each(ENTRANCE_IDS)("the %s tune is two full bars and ends before the next player", (id) => {
    const tune = TUNES[id];
    expect(tune.melody.reduce((sum, [, beats]) => sum + beats, 0)).toBe(TUNE_EIGHTHS);
    expect(tune.chords).toHaveLength(TUNE_EIGHTHS / 4);
    for (const drum of [tune.kick, tune.snare, tune.hat]) expect(drum).toHaveLength(8);
    expect(tuneSeconds(tune) * 1000).toBeLessThan(SHORTEST_WALK_ON_MS - 500);
  });
});

describe("walkOnLine", () => {
  const ann: PublicPlayer = { id: "1", name: "Ann", team: "A", connected: true, photo: null, nickname: null, entrance: null };
  const teams = { A: { name: "Team Tinsel" }, B: { name: "Team Snowflake" } };
  const walkOn: WalkOn = { id: 1, playerId: "1", nextPlayerId: null, entrance: "star", number: 1, total: 1, introducing: false, firstOfTeam: false, ms: 6000, playedMs: 0 };

  it("calls the nickname, if there is one, and the family's name once", () => {
    expect(walkOnLine({ walkOn, players: [ann], teams })).toBe("Ann!");
    const named = { walkOn: { ...walkOn, firstOfTeam: true }, players: [{ ...ann, nickname: "The Gravy Boss" }], teams };
    expect(walkOnLine(named)).toBe("From Team Tinsel: The Gravy Boss, Ann!");
    const introducing = { ...walkOn, introducing: true, firstOfTeam: true };
    expect(walkOnLine({ walkOn: introducing, players: [ann], teams })).toBe("Ladies and gentlemen, please welcome Team Tinsel!");
    expect(walkOnLine({ walkOn: { ...introducing, number: 2 }, players: [ann], teams })).toMatch(/^And now.*Team Tinsel!$/);
    expect(walkOnLine({ walkOn: null, players: [ann], teams })).toBeNull();
  });
});

it("treats unknown entrances as a surprise", () => {
  expect(parseEntrance("rock")).toBe("rock");
  expect(parseEntrance("constructor")).toBeNull();
});
