import { describe, expect, it } from "vitest";
import { createGame } from "./game";
import type { PublicGameState } from "./protocol";
import { revealBeat } from "./revealBeat";
import { publicGame } from "./rooms";

const base = (o: Partial<PublicGameState> = {}): PublicGameState => ({
  ...publicGame(createGame(), []),
  phase: "play",
  round: 1,
  prompt: "Name a winter sport",
  slots: [null, null, null],
  lastEvent: { seq: 5, type: "control" },
  ...o,
});
const answer = { text: "Skiing", points: 40 };

describe("revealBeat", () => {
  it("pauses before a new answer flips", () => {
    const next = base({ slots: [null, answer, null], lastEvent: { seq: 6, type: "reveal", index: 1 } });
    expect(revealBeat(base(), next)).toEqual({ seq: 6, kind: "reveal", index: 1 });
  });

  it("also pauses for the answer that wins the round", () => {
    const next = base({ phase: "roundOver", slots: [null, answer, null], lastEvent: { seq: 6, type: "award" } });
    expect(revealBeat(base(), next)).toEqual({ seq: 6, kind: "reveal", index: 1 });
  });

  it("pauses before a strike", () => {
    expect(revealBeat(base(), base({ strikes: 1, lastEvent: { seq: 6, type: "strike" } }))).toEqual({
      seq: 6,
      kind: "strike",
    });
  });

  it("doesn't pause for leftover answers after the round, a new question, or nothing new", () => {
    const over = base({ phase: "roundOver" });
    const shown = base({ phase: "roundOver", slots: [answer, null, null], lastEvent: { seq: 6, type: "reveal" } });
    expect(revealBeat(over, shown)).toBeNull();
    expect(revealBeat(base(), base({ round: 2, phase: "faceoff", lastEvent: { seq: 6, type: "start" } }))).toBeNull();
    expect(revealBeat(base(), base())).toBeNull();
    expect(revealBeat(null, base())).toBeNull();
  });
});
