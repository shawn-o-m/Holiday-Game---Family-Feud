import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { listen } from "./listen";

// A pretend iPhone: speech recognition we can control, and Safari's sound setting.
class FakeRecognizer {
  static latest: FakeRecognizer;
  static settingAtStart: string;
  onresult: ((event: unknown) => void) | null = null;
  onend: (() => void) | null = null;
  constructor() {
    FakeRecognizer.latest = this;
  }
  start() {
    FakeRecognizer.settingAtStart = audioSession.type;
  }
  stop() {}
  hear(transcript: string) {
    this.onresult?.({ results: [Object.assign([{ transcript }], { isFinal: true })] });
  }
}
let audioSession: { type: string };

describe("listen on an iPhone with game sound on", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    audioSession = { type: "playback" };
    vi.stubGlobal("navigator", { userAgent: "iPhone", maxTouchPoints: 5, language: "en-CA", audioSession });
    vi.stubGlobal("window", { SpeechRecognition: FakeRecognizer });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("allows the microphone while listening, and goes back only once it has really ended", () => {
    const onHeard = vi.fn();
    listen({ onHeard, onProblem: vi.fn() });
    expect(FakeRecognizer.settingAtStart).toBe("auto");
    FakeRecognizer.latest.hear("pizza");
    expect(onHeard).toHaveBeenCalledWith(["pizza"]);
    expect(audioSession.type).toBe("auto");
    FakeRecognizer.latest.onend?.();
    expect(audioSession.type).toBe("playback");
  });

  it("isn't confused when an old session ends during a new one", () => {
    listen({ onHeard: vi.fn(), onProblem: vi.fn() });
    const old = FakeRecognizer.latest;
    listen({ onHeard: vi.fn(), onProblem: vi.fn() });
    old.onend?.();
    expect(audioSession.type).toBe("auto");
    FakeRecognizer.latest.onend?.();
    expect(audioSession.type).toBe("playback");
  });

  it("goes back right away if listening never started", () => {
    // The phone is still asking "What's your answer?" when the player leaves.
    vi.stubGlobal("SpeechSynthesisUtterance", class {});
    vi.stubGlobal("window", { SpeechRecognition: FakeRecognizer, speechSynthesis: { cancel() {}, speak() {} } });
    const stop = listen({ onHeard: vi.fn(), onProblem: vi.fn() });
    expect(audioSession.type).toBe("auto");
    stop();
    expect(audioSession.type).toBe("playback");
  });
});
