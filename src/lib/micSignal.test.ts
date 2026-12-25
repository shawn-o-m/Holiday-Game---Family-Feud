import { describe, expect, it } from "vitest";
import { MIC_VOLUME, micGain, parseMicSignal } from "./micSignal";

describe("parseMicSignal", () => {
  it("keeps only the fields it knows", () => {
    expect(parseMicSignal({ kind: "hello", extra: 1 })).toEqual({ kind: "hello" });
    expect(parseMicSignal({ kind: "heard" })).toEqual({ kind: "heard" });
    expect(parseMicSignal({ kind: "offer", sdp: "v=0", extra: 1 })).toEqual({ kind: "offer", sdp: "v=0" });
    expect(parseMicSignal({ kind: "ice", candidate: "c", mid: "0", line: 0 })).toEqual({ kind: "ice", candidate: "c", mid: "0", line: 0 });
    expect(parseMicSignal({ kind: "ice", candidate: "c", mid: 5, line: "x" })).toEqual({ kind: "ice", candidate: "c", mid: null, line: null });
  });

  it("refuses anything else", () => {
    for (const bad of [null, "hello", {}, { kind: "nope" }, { kind: "offer" }, { kind: "offer", sdp: "x".repeat(20_001) }]) {
      expect(parseMicSignal(bad)).toBeNull();
    }
  });

  it("keeps the volume within the slider's range, so nobody can blast the TV", () => {
    expect(parseMicSignal({ kind: "volume", level: 5 })).toEqual({ kind: "volume", level: 5 });
    for (const level of [0, 6, 1000, NaN, Infinity, "5"]) expect(parseMicSignal({ kind: "volume", level })).toBeNull();
  });
});

describe("micGain", () => {
  it("gets louder with every step", () => {
    expect(micGain(MIC_VOLUME.min)).toBe(1);
    expect(micGain(MIC_VOLUME.start)).toBeGreaterThan(micGain(MIC_VOLUME.min));
    expect(micGain(MIC_VOLUME.max)).toBeGreaterThan(micGain(MIC_VOLUME.start));
  });
});
