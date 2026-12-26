import { describe, expect, it } from "vitest";
import { createGame } from "./game";
import type { RoomState } from "./protocol";
import { publicGame } from "./rooms";
import { statusLine } from "./status";

function room(overrides: Partial<RoomState["game"]>): RoomState {
  return {
    code: "GQZK",
    host: { id: "host", photo: null },
    hostConnected: true,
    voice: true,
    welcomePlayedMs: null,
    welcomeSound: null,
    walkOns: true,
    walkOn: null,
    tv: { boards: 1, soundOn: 1 },
    auto: { mode: "off", phoneAnswers: true, speakerIds: [], answerBy: null, listening: false, heard: null, deciding: null, canUndoCall: false },
    players: [],
    teams: { A: { name: "Team Tinsel" }, B: { name: "Team Snowflake" } },
    game: { ...publicGame(createGame(), []), ...overrides },
  };
}

describe("statusLine", () => {
  it("describes each phase", () => {
    expect(statusLine(room({ phase: "lobby" }))).toMatch(/Waiting/);
    expect(
      statusLine(
        room({
          phase: "faceoff",
          buzz: { playerId: "1", name: "Bob", team: "B" },
          faceoff: { turn: "B", winner: null, clockEndsAt: null, misses: 0 },
        }),
      ),
    ).toBe("Bob buzzed in first!");
    expect(
      statusLine(room({ phase: "faceoff", faceoffPlayers: { A: "Ann", B: "Bob" }, faceoff: { turn: "A", winner: null, clockEndsAt: null, misses: 0 } })),
    ).toBe("Ann, your answer for Team Tinsel?");
    expect(statusLine(room({ phase: "faceoff", faceoffPlayers: { A: "Ann", B: "Bob" } }))).toBe(
      "Face-off: Ann vs Bob! Buzz in first.",
    );
    expect(statusLine(room({ phase: "faceoff", faceoff: { turn: null, winner: "B", clockEndsAt: null, misses: 0 } }))).toBe(
      "Team Snowflake won the face-off! Play or pass?",
    );
    expect(statusLine(room({ phase: "play", controllingTeam: "A" }))).toBe("Team Tinsel is playing.");
    expect(statusLine(room({ phase: "play", controllingTeam: "A", upNext: "Ann" }))).toBe(
      "Team Tinsel is playing. Ann, you're up!",
    );
    expect(statusLine(room({ phase: "steal", controllingTeam: "A" }))).toMatch(/^Team Snowflake can steal/);
    expect(
      statusLine(room({ phase: "roundOver", roundResult: { team: "B", points: 80, stolen: true } })),
    ).toBe("Team Snowflake steals 80 points!");
    expect(statusLine(room({ phase: "gameOver", scores: { A: 310, B: 120 }, winner: "A" }))).toMatch(/Team Tinsel wins/);
    expect(statusLine(room({ phase: "gameOver", scores: { A: 50, B: 50 } }))).toMatch(/tie/);
  });
});
