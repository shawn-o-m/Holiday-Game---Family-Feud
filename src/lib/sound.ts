// All of the game's sounds, made from scratch with the browser's built-in
// synthesizer (the Web Audio API). No audio files means nothing to download
// and nothing to license: every note here is original.
//
// Browsers only allow sound after the person taps or clicks the page, so
// nothing plays until enableSound() is called from a tap.

type Wave = OscillatorType;

const STORAGE_KEY = "hfo-sound";

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let enabled = false;
const listeners = new Set<() => void>();

/** MIDI note number → frequency in Hz (69 = A4 = 440 Hz). */
export const noteToHz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

// ---------- on/off state (React reads it with useSyncExternalStore) ----------

export function isSoundEnabled(): boolean {
  return enabled;
}

export function subscribeSound(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Did this person turn sound on last time? (They still need to tap once.) */
export function soundWasEnabled(): boolean {
  return typeof localStorage !== "undefined" && localStorage.getItem(STORAGE_KEY) === "on";
}

/** Call from a tap or click. Creates the audio engine if needed. */
export function enableSound(): void {
  if (!ctx) {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = 0.9;
    master.connect(ctx.destination);
  }
  void ctx.resume();
  enabled = true;
  localStorage.setItem(STORAGE_KEY, "on");
  listeners.forEach((l) => l());
}

export function disableSound(): void {
  stopTheme();
  enabled = false;
  localStorage.setItem(STORAGE_KEY, "off");
  void ctx?.suspend();
  listeners.forEach((l) => l());
}

// ---------- the basic building block: one note ----------

interface ToneOptions {
  freq: number;
  /** Seconds from now. */
  start?: number;
  duration: number;
  wave?: Wave;
  volume?: number;
  /** Slide to this frequency over the note (for sweeps). */
  slideTo?: number;
  output?: AudioNode;
}

function tone({ freq, start = 0, duration, wave = "triangle", volume = 0.3, slideTo, output }: ToneOptions) {
  if (!ctx || !master || !enabled) return null;
  const t0 = ctx.currentTime + start;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = wave;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + duration);
  // Quick fade in and a smooth fade out, so notes don't click.
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(volume, t0 + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  osc.connect(gain).connect(output ?? master);
  osc.start(t0);
  osc.stop(t0 + duration + 0.05);
  return osc;
}

const notes = (list: [number, number][], step: number, opts: Omit<ToneOptions, "freq" | "duration">) =>
  list.forEach(([midi, beats], i) => {
    const offset = list.slice(0, i).reduce((sum, [, b]) => sum + b, 0);
    tone({ ...opts, freq: noteToHz(midi), start: (opts.start ?? 0) + offset * step, duration: beats * step * 0.95 });
  });

// ---------- sound effects ----------

/** Answer revealed: a bright two-note bell. */
export function playDing() {
  tone({ freq: noteToHz(88), duration: 0.9, wave: "sine", volume: 0.35 }); // E6
  tone({ freq: noteToHz(95), start: 0.08, duration: 1.1, wave: "sine", volume: 0.3 }); // B6
  tone({ freq: noteToHz(100), start: 0.08, duration: 0.5, wave: "triangle", volume: 0.08 });
}

/** Wrong answer: a low, harsh, slightly out-of-tune buzzer. */
export function playStrike() {
  tone({ freq: 98, duration: 0.85, wave: "sawtooth", volume: 0.25 });
  tone({ freq: 104, duration: 0.85, wave: "square", volume: 0.18 });
  tone({ freq: 49, duration: 0.85, wave: "square", volume: 0.15 });
}

/** Someone buzzed in: a quick rising zap. */
export function playBuzzIn() {
  tone({ freq: 300, slideTo: 900, duration: 0.18, wave: "square", volume: 0.3 });
  tone({ freq: 900, start: 0.18, duration: 0.25, wave: "square", volume: 0.25 });
}

/** New round: a short rising sting. */
export function playRoundStart() {
  notes(
    [
      [67, 1],
      [72, 1],
      [76, 1],
      [79, 3],
    ],
    0.09,
    { wave: "square", volume: 0.2 },
  );
}

/** A team wins the round. */
export function playFanfare() {
  const step = 0.11;
  notes(
    [
      [72, 1],
      [76, 1],
      [79, 1],
      [84, 2],
      [79, 1],
      [84, 4],
    ],
    step,
    { wave: "square", volume: 0.13 },
  );
  notes(
    [
      [48, 6],
      [55, 4],
    ],
    step,
    { wave: "triangle", volume: 0.2 },
  );
}

/** The game is over: a longer, bigger fanfare. */
export function playGameOver() {
  playFanfare();
  const later = 1.3;
  notes(
    [
      [77, 1],
      [81, 1],
      [84, 1],
      [89, 2],
      [88, 1],
      [84, 6],
    ],
    0.12,
    { wave: "square", volume: 0.13, start: later },
  );
  notes([[53, 4], [48, 8]], 0.12, { wave: "triangle", volume: 0.2, start: later });
}

// ---------- theme music ----------
// An original, bouncy 8-bar tune in C major. Each entry is [MIDI note, eighth notes].
// 0 means a rest.

const MELODY: [number, number][] = [
  [72, 1], [76, 1], [79, 1], [76, 1], [77, 1], [81, 1], [84, 2],
  [83, 1], [79, 1], [76, 1], [79, 1], [74, 2], [67, 2],
  [72, 1], [76, 1], [79, 1], [84, 1], [83, 1], [81, 1], [79, 1], [77, 1],
  [76, 1], [79, 1], [74, 1], [77, 1], [72, 3], [0, 1],
];

const BASS: [number, number][] = [
  [48, 2], [55, 2], [53, 2], [57, 2],
  [52, 2], [55, 2], [55, 2], [50, 2],
  [48, 2], [52, 2], [53, 2], [50, 2],
  [55, 2], [55, 2], [48, 4],
];

const EIGHTH = 60 / 152 / 2; // 152 beats per minute
const LOOP_SECONDS = MELODY.reduce((sum, [, beats]) => sum + beats, 0) * EIGHTH;

let themeGain: GainNode | null = null;
let themeTimer: ReturnType<typeof setTimeout> | null = null;
/** When the next loop should start, on the audio clock (which never drifts). */
let nextLoopAt = 0;

function scheduleThemeLoop() {
  if (!ctx || !themeGain) return;
  const startIn = Math.max(0, nextLoopAt - ctx.currentTime);
  const play = (part: [number, number][], wave: Wave, volume: number) => {
    let offset = startIn;
    for (const [midi, beats] of part) {
      if (midi > 0) {
        tone({ freq: noteToHz(midi), start: offset, duration: beats * EIGHTH * 0.9, wave, volume, output: themeGain! });
      }
      offset += beats * EIGHTH;
    }
  };
  play(MELODY, "square", 0.14);
  play(BASS, "triangle", 0.22);
  // Queue the next loop shortly before this one ends. Timers in JavaScript
  // can run late, so the notes themselves are timed on the audio clock.
  nextLoopAt += LOOP_SECONDS;
  themeTimer = setTimeout(scheduleThemeLoop, (nextLoopAt - ctx.currentTime - 0.3) * 1000);
}

export function isThemePlaying(): boolean {
  return themeGain !== null;
}

export function playTheme() {
  if (!ctx || !master || !enabled || themeGain) return;
  themeGain = ctx.createGain();
  themeGain.gain.value = 0.6;
  themeGain.connect(master);
  nextLoopAt = ctx.currentTime + 0.05;
  scheduleThemeLoop();
}

export function stopTheme() {
  if (themeTimer) clearTimeout(themeTimer);
  themeTimer = null;
  if (themeGain && ctx) {
    // Fade out instead of cutting off mid-note.
    const g = themeGain;
    g.gain.setTargetAtTime(0, ctx.currentTime, 0.15);
    setTimeout(() => g.disconnect(), 1000);
  }
  themeGain = null;
}
