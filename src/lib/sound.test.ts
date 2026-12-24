import { describe, expect, it } from "vitest";
import { FIRST_QUESTION_MS } from "./opening";
import { INTRO_MUSIC_SECONDS, noteToHz, VICTORY_CHORDS, VICTORY_MELODY } from "./sound";

describe("noteToHz", () => {
  it("turns note numbers into the right pitches", () => {
    expect(noteToHz(69)).toBe(440); // A4
    expect(noteToHz(81)).toBe(880); // one octave up doubles the frequency
    expect(noteToHz(60)).toBeCloseTo(261.63, 2); // middle C
  });
});

describe("round 1's opening", () => {
  it("finishes the music just before the first question is read", () => {
    const quietMs = FIRST_QUESTION_MS - INTRO_MUSIC_SECONDS * 1000;
    expect(quietMs).toBeGreaterThan(200);
    expect(quietMs).toBeLessThan(1000);
  });
});

describe("the victory song", () => {
  it("has a chord for every half bar of its 16-bar melody", () => {
    const eighths = VICTORY_MELODY.reduce((sum, [, beats]) => sum + beats, 0);
    expect(eighths).toBe(16 * 8);
    expect(VICTORY_CHORDS).toHaveLength(eighths / 4);
  });
});
