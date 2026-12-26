import { describe, expect, it } from "vitest";
import { createGame } from "./game";
import type { PublicGameState, RoomState } from "./protocol";
import { publicGame } from "./rooms";
import { turnPhoto } from "./turnPhoto";

const room = (game: Partial<PublicGameState>): RoomState => ({
  code: "GQZK",
  teams: { A: { name: "Tinsel" }, B: { name: "Snowflake" } },
  players: [
    { id: "1", name: "Ann", team: "A", connected: true, photo: 1, nickname: null, entrance: null },
    { id: "2", name: "Bob", team: "B", connected: true, photo: null, nickname: null, entrance: null },
  ],
  host: { id: "host", photo: null },
  hostConnected: true,
  voice: true,
  welcomePlayedMs: null,
  welcomeSound: null,
  walkOns: true,
  walkOn: null,
  tv: { boards: 1, soundOn: 1 },
    auto: { mode: "off", phoneAnswers: true, speakerIds: [], answerBy: null, listening: false, heard: null, deciding: null, canUndoCall: false },
  game: { ...publicGame(createGame(), []), faceoffPlayers: { A: "Ann", B: "Bob" }, ...game },
});
const faceoff = (turn: "A" | "B" | null) => ({ turn, winner: null, clockEndsAt: null, misses: 0 });
const nameFor = (game: Partial<PublicGameState>) => turnPhoto(room(game))?.player.name;

describe("turnPhoto", () => {
  it("shows whoever buzzed in, then the other side when it's their turn", () => {
    expect(nameFor({ phase: "faceoff", faceoff: faceoff("A"), lastEvent: { seq: 2, type: "buzz" } })).toBe("Ann");
    expect(nameFor({ phase: "faceoff", faceoff: faceoff("B"), lastEvent: { seq: 3, type: "strike" } })).toBe("Bob");
  });

  it("shows the next player during play, after the last answer has been seen", () => {
    const play = { phase: "play", controllingTeam: "A", upNext: "Ann" } as const;
    const first = turnPhoto(room({ ...play, lastEvent: { seq: 4, type: "control" } }))!;
    const next = turnPhoto(room({ ...play, lastEvent: { seq: 5, type: "reveal", index: 0 } }))!;
    expect(first.player.name).toBe("Ann");
    expect(next.delayMs).toBeGreaterThan(first.delayMs);
  });

  it("stays quiet when nobody's turn just started", () => {
    const play = { phase: "play", controllingTeam: "A", upNext: "Ann" } as const;
    expect(nameFor({ ...play, lastEvent: { seq: 5, type: "score" } })).toBeUndefined();
    expect(nameFor({ ...play, lastEvent: { seq: 5, type: "undo" } })).toBeUndefined();
    expect(nameFor({ phase: "faceoff", faceoff: faceoff(null), lastEvent: { seq: 1, type: "start" } })).toBeUndefined();
    expect(nameFor({ phase: "steal", lastEvent: { seq: 6, type: "strike" } })).toBeUndefined();
  });
});
