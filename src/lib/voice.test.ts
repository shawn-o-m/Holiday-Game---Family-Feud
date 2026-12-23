import { describe, expect, it } from "vitest";
import { voiceLines } from "./voice";

describe("voiceLines", () => {
  it("reads the question like the show", () => {
    expect(voiceLines.question("Name a pet.", 6, false)).toBe(
      "We surveyed 100 people. The top 6 answers are on the board. Name a pet.",
    );
    expect(voiceLines.question("Name a pet.", 1, true)).toMatch(/^Sudden death!/);
  });

  it("calls the steal and the winner", () => {
    expect(voiceLines.steal("Team Tinsel")).toMatch(/^Team Tinsel, huddle up!/);
    expect(voiceLines.winner(null)).toMatch(/tie/);
  });
});
