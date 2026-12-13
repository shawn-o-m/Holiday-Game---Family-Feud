import { describe, expect, it } from "vitest";
import { createGame } from "./game";
import type { RoomState } from "./protocol";
import { publicGame } from "./rooms";
import { statusLine } from "./status";

function room(overrides: Partial<RoomState["game"]>): RoomState {
  return {
    code: "GQZK",
    hostConnected: true,
    players: [],
    teams: { A: { name: "Team Tinsel" }, B: { name: "Team Snowflake" } },
    game: { ...publicGame(createGame(), []), ...overrides },
  };
}

describe("statusLine", () => {
  it("describes each phase", () => {
    expect(statusLine(room({ phase: "lobby" }))).toMatch(/Waiting/);
    expect(statusLine(room({ phase: "faceoff", buzz: { playerId: "1", name: "Bob", team: "B" } }))).toBe(
      "Bob buzzed in first!",
    );
    expect(statusLine(room({ phase: "play", controllingTeam: "A" }))).toBe("Team Tinsel is playing.");
    expect(statusLine(room({ phase: "steal", controllingTeam: "A" }))).toMatch(/^Team Snowflake can steal/);
    expect(
      statusLine(room({ phase: "roundOver", roundResult: { team: "B", points: 80, stolen: true } })),
    ).toBe("Team Snowflake steals 80 points!");
    expect(statusLine(room({ phase: "gameOver", scores: { A: 310, B: 120 } }))).toMatch(/Team Tinsel wins/);
    expect(statusLine(room({ phase: "gameOver", scores: { A: 50, B: 50 } }))).toMatch(/tie/);
  });
});
