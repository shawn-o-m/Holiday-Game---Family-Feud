import { describe, expect, it } from "vitest";
import { noteToHz } from "./sound";

describe("noteToHz", () => {
  it("turns note numbers into the right pitches", () => {
    expect(noteToHz(69)).toBe(440); // A4
    expect(noteToHz(81)).toBe(880); // one octave up doubles the frequency
    expect(noteToHz(60)).toBeCloseTo(261.63, 2); // middle C
  });
});
