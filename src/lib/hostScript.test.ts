import { describe, expect, it } from "vitest";
import { createGame } from "./game";
import { hostLine } from "./hostScript";
import type { RoomState } from "./protocol";
import { publicGame } from "./rooms";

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
    teams: { A: { name: "Tinsel" }, B: { name: "Snowflake" } },
    game: { ...publicGame(createGame(), []), ...overrides },
  };
}

describe("hostLine", () => {
  it("reads the question with how many answers are on the board", () => {
    const line = hostLine(
      room({ phase: "faceoff", prompt: "Name a pet", slots: [null, null, null], faceoffPlayers: { A: "Ann", B: "Bob" } }),
    );
    expect(line).toBe("Ann and Bob, hands on your buzzers. We asked 100 people. The top 3 answers are on the board. Name a pet");
  });

  it("warns on two strikes and builds the steal", () => {
    expect(hostLine(room({ phase: "play", controllingTeam: "A", strikes: 2, upNext: "Ann" }))).toMatch(
      /^Careful, Tinsel! One more strike and Snowflake can steal/,
    );
    expect(hostLine(room({ phase: "steal", controllingTeam: "A", bank: 50, multiplier: 2 }))).toMatch(
      /^Snowflake, huddle up! One answer, for 100 points/,
    );
  });

  it("calls sudden death and the winner", () => {
    expect(hostLine(room({ phase: "faceoff", suddenDeath: true, prompt: "Name a pet" }))).toMatch(/sudden death/);
    expect(hostLine(room({ phase: "gameOver", winner: "B" }))).toBe(
      "Congratulations, Snowflake! Now, who's ready for the Fast Round?",
    );
  });
});
