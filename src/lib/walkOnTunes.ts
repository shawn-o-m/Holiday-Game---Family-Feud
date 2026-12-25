// The walk-on tunes, one for each entrance. All original, and all two bars
// long, so they finish before the next player walks on. sound.ts plays them.
import type { EntranceId } from "./walkOn";

export interface Tune {
  /** Beats per minute. */
  bpm: number;
  lead: "brass" | "guitar" | "bells" | "pluck" | "synth" | "tuba";
  /** [MIDI note, eighth notes]. 0 means a rest. */
  melody: [number, number][];
  /** One chord per half bar (4 eighth notes). Its lowest note is also the bass. */
  chords: number[][];
  /** One bar of drums, a character per eighth note: "x" is a hit. */
  kick: string;
  snare: string;
  hat: string;
}

/** Every tune is two bars of eight eighth notes. */
export const TUNE_EIGHTHS = 16;

export const TUNES: Record<EntranceId, Tune> = {
  star: {
    bpm: 138,
    lead: "brass",
    melody: [[67, 1], [72, 1], [76, 1], [79, 2], [77, 1], [76, 1], [74, 1], [76, 1], [79, 1], [81, 2], [83, 1], [84, 3]],
    chords: [[60, 64, 67], [60, 65, 69], [59, 62, 67], [60, 64, 67]],
    kick: "x...x...",
    snare: "..x...x.",
    hat: "xxxxxxxx",
  },
  rock: {
    bpm: 140,
    lead: "guitar",
    melody: [[52, 1], [52, 1], [55, 1], [52, 1], [59, 2], [57, 1], [55, 1], [52, 1], [52, 1], [50, 1], [52, 1], [57, 1], [59, 3]],
    chords: [[52, 59], [52, 59], [50, 57], [52, 59]],
    kick: "x..xx...",
    snare: "..x...x.",
    hat: "x.x.x.x.",
  },
  royal: {
    bpm: 132,
    lead: "brass",
    melody: [[67, 2], [67, 1], [67, 1], [72, 2], [67, 2], [72, 1], [74, 1], [76, 2], [79, 4]],
    chords: [[60, 64, 67], [60, 64, 67], [59, 62, 67], [60, 64, 67]],
    kick: "x.xxx...",
    snare: "....x.xx",
    hat: "........",
  },
  sleigh: {
    bpm: 160,
    lead: "bells",
    melody: [[84, 1], [88, 1], [86, 1], [84, 1], [81, 2], [79, 2], [81, 1], [84, 1], [86, 1], [88, 1], [91, 2], [96, 2]],
    chords: [[60, 64, 67], [57, 60, 65], [59, 62, 67], [60, 64, 67]],
    kick: "x...x...",
    snare: "........",
    hat: "xxxxxxxx",
  },
  spy: {
    bpm: 126,
    lead: "pluck",
    melody: [[57, 1], [0, 1], [60, 1], [64, 1], [0, 1], [62, 2], [0, 1], [59, 1], [0, 1], [56, 1], [64, 2], [69, 3]],
    chords: [[57, 60, 64], [50, 57, 62], [52, 56, 59], [57, 60, 64]],
    kick: "x.....x.",
    snare: "........",
    hat: "..x.x.xx",
  },
  disco: {
    bpm: 124,
    lead: "synth",
    melody: [[69, 1], [72, 1], [76, 1], [72, 1], [79, 1], [76, 2], [74, 1], [72, 1], [74, 1], [76, 1], [79, 1], [81, 1], [79, 1], [81, 2]],
    chords: [[57, 60, 64], [53, 57, 60], [55, 59, 62], [57, 60, 64]],
    kick: "x.x.x.x.",
    snare: "..x...x.",
    hat: ".x.x.x.x",
  },
  hero: {
    bpm: 132,
    lead: "brass",
    melody: [[62, 3], [69, 1], [74, 4], [72, 2], [77, 2], [81, 4]],
    chords: [[50, 57, 62], [50, 57, 65], [48, 55, 64], [53, 60, 69]],
    kick: "xx.xx.xx",
    snare: "....x...",
    hat: "........",
  },
  silly: {
    bpm: 132,
    lead: "tuba",
    melody: [[48, 1], [0, 1], [43, 1], [0, 1], [48, 1], [50, 1], [51, 1], [0, 1], [52, 1], [0, 1], [47, 1], [46, 1], [45, 2], [36, 2]],
    chords: [[60, 64, 67], [59, 62, 67], [60, 64, 67], [60, 64, 67]],
    kick: "x...x...",
    snare: "..x...x.",
    hat: "........",
  },
};

export const tuneSeconds = ({ bpm }: Tune) => (TUNE_EIGHTHS * 60) / bpm / 2;
