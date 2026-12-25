// All of the game's sounds and music, made from scratch with the browser's
// built-in synthesizer (the Web Audio API), so there is nothing to license:
// every note here is original. The one audio file is the host's recorded
// welcome (public/audio/host-intro.mp3).
//
// How the "instruments" work, in short:
// - Brass: three slightly out-of-tune sawtooth waves through a filter that
//   opens quickly at the start of each note. That "blat" is what makes it
//   sound like a horn section instead of a video game beep.
// - Drums: a kick is a sine wave that drops fast in pitch; snares, hi-hats
//   and claps are short bursts of noise through different filters.
// - Bell: a few pure tones at bell-like ratios, fading slowly.
// - Crowd: applause is hundreds of tiny noise "claps"; the "ooh" is several
//   voices sliding down through vowel-shaped filters.
//
// Browsers only allow sound after the person taps or clicks the page, so
// nothing plays until enableSound() is called from a tap.

import { preferPlayback } from "./audioSession";
import { micGain } from "./micSignal";
import { unlockSpeech } from "./voice";
import type { EntranceId } from "./walkOn";
import { TUNE_EIGHTHS, TUNES, tuneSeconds } from "./walkOnTunes";

type Wave = OscillatorType;

const STORAGE_KEY = "hfo-sound";

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let introPlayer: HTMLAudioElement | null = null; // plan B for the host's welcome
let musicBus: GainNode | null = null; // all music goes through here, so it can step back for the host's voice
let output: AudioNode | null = null; // the final compressor, after the studio echo
let noise: AudioBuffer | null = null;
let enabled = false;
const listeners = new Set<() => void>();

/** MIDI note number → frequency in Hz (69 = A4 = 440 Hz). */
export const noteToHz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

// ---------- on/off state (React reads it with useSyncExternalStore) ----------

export function isSoundEnabled(): boolean {
  return enabled;
}

/**
 * Sound is switched on, but the browser has paused the audio engine anyway.
 * Browsers do this on their own: Safari "interrupts" audio when something
 * else takes over the speaker (a call, a notification, AirPlay changing),
 * and many browsers pause it when the tab goes into the background. Once
 * paused, only a tap can bring it back, so the board asks for one.
 */
export function isSoundBlocked(): boolean {
  return blocked;
}
let blocked = false;
let blockedTimer: ReturnType<typeof setTimeout> | undefined;

function onEngineStateChange() {
  clearTimeout(blockedTimer);
  if (!ctx || ctx.state === "running") {
    if (blocked) {
      blocked = false;
      listeners.forEach((l) => l());
    }
    return;
  }
  // Try to restart it ourselves first; only ask for a tap if that fails.
  void ctx.resume().catch(() => {});
  blockedTimer = setTimeout(() => {
    const stuck = enabled && ctx !== null && ctx.state !== "running";
    if (stuck !== blocked) {
      blocked = stuck;
      listeners.forEach((l) => l());
    }
  }, 1500);
}

export function subscribeSound(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Did this person turn sound on last time? (They still need to tap once.) */
export function soundWasEnabled(): boolean {
  return typeof localStorage !== "undefined" && localStorage.getItem(STORAGE_KEY) === "on";
}

/**
 * iPhones and iPads mute web sound when the ring/silent switch is on, unless
 * the page says it is playing media. Newer Safari has a setting for that
 * (navigator.audioSession). Older ones switch over once an <audio> element
 * plays, so we play a tiny silent one on a loop.
 */
function preferMediaPlayback() {
  if (preferPlayback()) return;
  const appleTouch = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent));
  if (!appleTouch) return;
  const silent = new Audio(silentWav());
  silent.loop = true;
  silent.setAttribute("playsinline", "");
  void silent.play().catch(() => {});
}

/** A tenth of a second of silence as a WAV file, built in memory. */
function silentWav(): string {
  const rate = 8000;
  const samples = rate / 10;
  const bytes = new Uint8Array(44 + samples).fill(128); // 8-bit silence is 128
  const view = new DataView(bytes.buffer);
  const text = (at: number, s: string) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF");
  view.setUint32(4, 36 + samples, true);
  text(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // plain PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, rate, true);
  view.setUint32(28, rate, true);
  view.setUint16(32, 1, true);
  view.setUint16(34, 8, true);
  text(36, "data");
  view.setUint32(40, samples, true);
  return `data:audio/wav;base64,${btoa(String.fromCharCode(...bytes))}`;
}

/** Call from a tap or click. Creates the audio engine if needed. */
export function enableSound(): void {
  if (!ctx) {
    preferMediaPlayback();
    ctx = new AudioContext();
    ctx.addEventListener("statechange", onEngineStateChange);
    // Coming back to the tab is a good moment to wake the engine up.
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && enabled) onEngineStateChange();
    });
    // A compressor at the end glues everything together and stops loud
    // moments (fanfare + applause + music) from distorting.
    const glue = ctx.createDynamicsCompressor();
    glue.threshold.value = -14;
    glue.ratio.value = 4;
    glue.connect(ctx.destination);
    output = glue;
    master = ctx.createGain();
    master.gain.value = 1;
    master.connect(glue);
    musicBus = ctx.createGain();
    musicBus.connect(master);
    // A touch of "studio" echo: everything also goes through a reverb, mixed
    // in quietly, so sounds feel like they're in a big TV studio, not a box.
    const reverb = ctx.createConvolver();
    reverb.buffer = makeRoom(ctx, 1.8);
    const wet = ctx.createGain();
    wet.gain.value = 0.22;
    master.connect(reverb).connect(wet).connect(glue);
    noise = makeNoise(ctx);
    prepareIntroPlayer();
  }
  void ctx.resume().catch(() => {});
  unlockSpeech(); // the announcer voice also needs a tap in some browsers
  enabled = true;
  localStorage.setItem(STORAGE_KEY, "on");
  listeners.forEach((l) => l());
}

export function disableSound(): void {
  stopMusic();
  enabled = false;
  localStorage.setItem(STORAGE_KEY, "off");
  void ctx?.suspend();
  listeners.forEach((l) => l());
}

/** A made-up room echo: stereo noise that fades away over `seconds`. */
function makeRoom(c: AudioContext, seconds: number): AudioBuffer {
  const length = Math.floor(c.sampleRate * seconds);
  const buffer = c.createBuffer(2, length, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3;
  }
  return buffer;
}

function makeNoise(c: AudioContext): AudioBuffer {
  const buffer = c.createBuffer(1, c.sampleRate, c.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

function ready(): AudioContext | null {
  if (!ctx || !master || !enabled) return null;
  // If the browser paused the engine, ask it to start again before playing.
  if (ctx.state !== "running") onEngineStateChange();
  return ctx;
}

// ---------- instruments ----------

interface NoteOptions {
  /** Seconds from now. */
  start?: number;
  duration: number;
  volume?: number;
  output?: AudioNode;
}

/** A plain tone. Used for beeps and buzzers. */
function tone({ freq, wave = "triangle", slideTo, start = 0, duration, volume = 0.3, output }: NoteOptions & { freq: number; wave?: Wave; slideTo?: number }) {
  const c = ready();
  if (!c) return;
  const t0 = c.currentTime + start;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = wave;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + duration);
  // Quick fade in and a smooth fade out, so notes don't click.
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(volume, t0 + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  osc.connect(gain).connect(output ?? master!);
  osc.start(t0);
  osc.stop(t0 + duration + 0.05);
}

/** One brass note: detuned saws through a filter that "blats" open. */
function brass(midi: number, { start = 0, duration, volume = 0.12, output }: NoteOptions) {
  const c = ready();
  if (!c) return;
  const t0 = c.currentTime + start;
  const freq = noteToHz(midi);
  const filter = c.createBiquadFilter();
  filter.type = "lowpass";
  filter.Q.value = 2;
  filter.frequency.setValueAtTime(freq * 1.2, t0);
  filter.frequency.exponentialRampToValueAtTime(Math.min(freq * 7, 12000), t0 + 0.05);
  filter.frequency.exponentialRampToValueAtTime(Math.min(freq * 3.5, 9000), t0 + 0.25);
  const gain = c.createGain();
  const end = t0 + Math.max(duration, 0.08);
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(volume, t0 + 0.025);
  gain.gain.setValueAtTime(volume * 0.85, Math.max(t0 + 0.03, end - 0.06));
  gain.gain.exponentialRampToValueAtTime(0.0001, end + 0.08);
  filter.connect(gain).connect(output ?? master!);
  for (const cents of [-9, 0, 9]) {
    const osc = c.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.value = freq;
    osc.detune.value = cents;
    osc.connect(filter);
    osc.start(t0);
    osc.stop(end + 0.1);
  }
}

/** A short chord of brass notes. */
const stab = (chord: number[], opts: NoteOptions) => chord.forEach((m) => brass(m, { ...opts, volume: (opts.volume ?? 0.1) / 1.6 }));

/** Bass: a round sawtooth through a low filter. */
function bass(midi: number, { start = 0, duration, volume = 0.25, output }: NoteOptions) {
  const c = ready();
  if (!c) return;
  const t0 = c.currentTime + start;
  const filter = c.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 600;
  const gain = c.createGain();
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(volume, t0 + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  const osc = c.createOscillator();
  osc.type = "sawtooth";
  osc.frequency.value = noteToHz(midi);
  osc.connect(filter).connect(gain).connect(output ?? master!);
  osc.start(t0);
  osc.stop(t0 + duration + 0.05);
}

/** A burst of filtered noise: the raw material for drums, claps and the crowd. */
function noiseHit({ start = 0, duration, volume = 0.3, output, type = "highpass", freq = 5000, q = 1, pan = 0 }: NoteOptions & { type?: BiquadFilterType; freq?: number; q?: number; pan?: number }) {
  const c = ready();
  if (!c || !noise) return;
  const t0 = c.currentTime + start;
  const src = c.createBufferSource();
  src.buffer = noise;
  const filter = c.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = freq;
  filter.Q.value = q;
  const gain = c.createGain();
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(volume, t0 + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  let out: AudioNode = gain;
  if (pan !== 0) {
    // Spread sounds left and right (e.g. a crowd clapping all around you).
    const panner = c.createStereoPanner();
    panner.pan.value = pan;
    out = gain.connect(panner);
  }
  src.connect(filter).connect(gain);
  out.connect(output ?? master!);
  // Start at a random spot in the noise so repeated hits don't sound identical.
  src.start(t0, Math.random() * 0.5);
  src.stop(t0 + duration + 0.02);
}

function kick(start: number, volume = 0.5, output?: AudioNode) {
  tone({ freq: 140, slideTo: 45, start, duration: 0.22, wave: "sine", volume, output });
}
function snare(start: number, volume = 0.22, output?: AudioNode) {
  noiseHit({ start, duration: 0.16, volume, output, type: "bandpass", freq: 2200, q: 0.7 });
  tone({ freq: 190, slideTo: 150, start, duration: 0.08, wave: "triangle", volume: volume * 0.7, output });
}
function hat(start: number, volume = 0.06, output?: AudioNode, open = false) {
  noiseHit({ start, duration: open ? 0.25 : 0.05, volume, output, type: "highpass", freq: 7500 });
}
function crash(start: number, volume = 0.12, output?: AudioNode) {
  noiseHit({ start, duration: 1.6, volume, output, type: "highpass", freq: 4500, q: 0.5 });
}

/** A bell: a few pure tones at bell-like ratios. */
/**
 * The answer-reveal chime: an "FM" bell. One tone wobbles the pitch of
 * another very fast, which makes the bright, metallic ring of a game-show
 * board. The wobble fades, so the ring settles into a clean tone.
 */
function chime(midi: number, start = 0, volume = 0.3) {
  const c = ready();
  if (!c) return;
  const t0 = c.currentTime + start;
  const f = noteToHz(midi);
  const carrier = c.createOscillator();
  const modulator = c.createOscillator();
  const depth = c.createGain();
  const gain = c.createGain();
  carrier.frequency.value = f;
  modulator.frequency.value = f * 3.5;
  depth.gain.setValueAtTime(f * 2.5, t0);
  depth.gain.exponentialRampToValueAtTime(f * 0.05, t0 + 0.6);
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(volume, t0 + 0.005);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.6);
  modulator.connect(depth).connect(carrier.frequency);
  carrier.connect(gain).connect(master!);
  for (const osc of [carrier, modulator]) {
    osc.start(t0);
    osc.stop(t0 + 1.7);
  }
}

function bell(midi: number, start = 0, volume = 0.3) {
  const f = noteToHz(midi);
  tone({ freq: f, start, duration: 1.4, wave: "sine", volume });
  tone({ freq: f * 2, start, duration: 0.9, wave: "sine", volume: volume * 0.35 });
  tone({ freq: f * 2.76, start, duration: 0.5, wave: "sine", volume: volume * 0.12 });
  tone({ freq: f * 4.07, start, duration: 0.25, wave: "sine", volume: volume * 0.06 });
}

// ---------- crowd ----------

/** Applause: many tiny claps, thick at first and then thinning out. */
export function playApplause(seconds = 2.5, intensity = 1, { start = 0, output }: { start?: number; output?: AudioNode } = {}) {
  const c = ready();
  if (!c) return;
  const claps = Math.round(90 * seconds * intensity);
  for (let i = 0; i < claps; i++) {
    // Squaring a random number bunches the claps toward the start.
    const at = seconds * Math.random() ** 1.6;
    const fade = 1 - at / seconds;
    noiseHit({
      start: start + at,
      output,
      duration: 0.02 + Math.random() * 0.03,
      volume: (0.09 + Math.random() * 0.12) * fade * intensity,
      type: "bandpass",
      freq: 900 + Math.random() * 1800,
      q: 1.2,
      pan: Math.random() * 1.6 - 0.8,
    });
  }
  // A soft "room" wash underneath.
  noiseHit({ start, output, duration: seconds, volume: 0.06 * intensity, type: "bandpass", freq: 1400, q: 0.4 });
}

/** The crowd's "ooooh" when things go wrong. */
export function playOoh() {
  const c = ready();
  if (!c || !master) return;
  const t0 = c.currentTime;
  const duration = 1.4;
  const out = c.createGain();
  out.gain.setValueAtTime(0.0001, t0);
  out.gain.exponentialRampToValueAtTime(0.5, t0 + 0.2);
  out.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  out.connect(master);
  // An "oo" vowel is mostly two resonances, around 350 Hz and 850 Hz.
  for (const [freq, gain] of [
    [350, 1],
    [850, 0.4],
  ]) {
    const f = c.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = freq;
    f.Q.value = 6;
    const g = c.createGain();
    g.gain.value = gain;
    f.connect(g).connect(out);
    for (let v = 0; v < 6; v++) {
      const pitch = 150 + v * 22 + Math.random() * 15;
      const osc = c.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(pitch * 1.06, t0);
      osc.frequency.exponentialRampToValueAtTime(pitch * 0.82, t0 + duration);
      osc.connect(f);
      osc.start(t0 + Math.random() * 0.06);
      osc.stop(t0 + duration + 0.05);
    }
  }
}

// ---------- sound effects ----------

/** Answer revealed: a bright game-show chime, with applause (unless `applause` is false). */
export function playDing(applause = true) {
  chime(84, 0, 0.32); // C6
  bell(91, 0.1, 0.18); // G6 on top
  if (applause) playApplause(1.8, 0.75);
}

/** The #1 answer: the bell plus a short brass hit and bigger applause. */
export function playTopAnswer() {
  chime(84, 0, 0.32);
  bell(91, 0.1, 0.18);
  stab([72, 76, 79, 84], { start: 0.2, duration: 0.14, volume: 0.16 });
  stab([74, 77, 81, 86], { start: 0.38, duration: 0.5, volume: 0.16 });
  crash(0.38, 0.08);
  playApplause(2.6, 1);
}

/** The host's sound check: the reveal chime, then the buzzer, so both kinds of sound are heard. */
export function playSoundCheck() {
  playDing();
  setTimeout(playStrike, 900);
}

/** Wrong answer: a low, harsh, slightly out-of-tune buzzer. */
export function playStrike() {
  tone({ freq: 110, duration: 1.1, wave: "sawtooth", volume: 0.26 });
  tone({ freq: 116.5, duration: 1.1, wave: "square", volume: 0.2 });
  tone({ freq: 55, duration: 1.1, wave: "square", volume: 0.18 });
}

/** Fast Round: an answer someone already gave. Two quick beeps. */
export function playDuplicate() {
  tone({ freq: 1046, duration: 0.13, wave: "square", volume: 0.12 });
  tone({ freq: 1046, start: 0.2, duration: 0.13, wave: "square", volume: 0.12 });
}

/** Someone buzzed in: a quick rising zap. */
export function playBuzzIn() {
  tone({ freq: 300, slideTo: 900, duration: 0.18, wave: "square", volume: 0.25 });
  tone({ freq: 900, start: 0.18, duration: 0.25, wave: "square", volume: 0.2 });
}

/** Between rounds: a drum fill into two big brass hits. */
export function playRoundStart() {
  const s = 0.075;
  for (let i = 0; i < 6; i++) snare(i * s, 0.08 + i * 0.03);
  kick(6 * s);
  stab([67, 71, 74, 79], { start: 6 * s, duration: 0.16, volume: 0.18 });
  kick(8 * s);
  crash(8 * s);
  stab([72, 76, 79, 84], { start: 8 * s, duration: 0.9, volume: 0.2 });
  bass(36, { start: 8 * s, duration: 0.9 });
}

/** A team wins the round: brass fanfare, drums and applause. */
export function playFanfare() {
  const step = 0.11;
  const line: [number, number][] = [
    [72, 1],
    [76, 1],
    [79, 1],
    [84, 2],
    [79, 1],
    [84, 4],
  ];
  let at = 0;
  for (const [midi, beats] of line) {
    brass(midi, { start: at, duration: beats * step * 0.9, volume: 0.14 });
    brass(midi - 12, { start: at, duration: beats * step * 0.9, volume: 0.07 });
    at += beats * step;
  }
  stab([60, 64, 67], { start: 5 * step, duration: 5 * step, volume: 0.14 });
  bass(36, { start: 0, duration: 5 * step });
  bass(43, { start: 5 * step, duration: 5 * step });
  kick(0);
  kick(5 * step);
  crash(5 * step);
  playApplause(3.2, 1);
}

/** The game is over: a longer, bigger fanfare. */
export function playGameOver() {
  playFanfare();
  const later = 1.3;
  const step = 0.12;
  const line: [number, number][] = [
    [77, 1],
    [81, 1],
    [84, 1],
    [89, 2],
    [88, 1],
    [84, 6],
  ];
  let at = later;
  for (const [midi, beats] of line) {
    brass(midi, { start: at, duration: beats * step * 0.9, volume: 0.14 });
    at += beats * step;
  }
  stab([65, 69, 72], { start: later, duration: 5 * step, volume: 0.12 });
  stab([60, 64, 67, 72], { start: later + 6 * step, duration: 6 * step, volume: 0.14 });
  kick(later + 6 * step);
  crash(later + 6 * step);
  playApplause(4, 1.2);
}

// ---------- music ----------
// Music plays on its own volume control, one piece at a time. Starting a new
// piece fades out the old one.

const MUSIC_VOLUME = 1.2;

export type MusicKind = "theme" | "intro" | "winner" | "clock";

let music: { kind: MusicKind | OneOff; gain: GainNode; timer?: ReturnType<typeof setTimeout>; stop?: () => void } | null = null;

/** Pieces that play once: the host's recorded welcome and the walk-on tunes. */
type OneOff = "hostIntro" | "walkOn";

export function currentMusic(): MusicKind | OneOff | null {
  return music?.kind ?? null;
}

export function stopMusic() {
  introRequest += 1; // also cancels a welcome that is still downloading
  if (!music) return;
  clearTimeout(music.timer);
  music.stop?.();
  if (ctx) {
    // Fade out instead of cutting off mid-note.
    const g = music.gain;
    g.gain.setTargetAtTime(0, ctx.currentTime, 0.2);
    setTimeout(() => g.disconnect(), 1500);
  }
  music = null;
}

/** Turns the music down for a few seconds, so the announcer can be heard over it. */
export function duckMusic(seconds: number) {
  if (!ctx || !music) return;
  const { gain } = music.gain;
  gain.setTargetAtTime(MUSIC_VOLUME * 0.3, ctx.currentTime, 0.1);
  gain.setTargetAtTime(MUSIC_VOLUME, ctx.currentTime + seconds, 0.4);
}

/** Starts a piece of music. Does nothing if that piece is already playing. */
export function playMusic(kind: MusicKind, options: { endsAt?: number } = {}) {
  const c = ready();
  if (!c || !musicBus || music?.kind === kind) return;
  stopMusic();
  const gain = c.createGain();
  gain.gain.value = MUSIC_VOLUME;
  gain.connect(musicBus);
  music = { kind, gain };
  const me = music;
  const startAt = c.currentTime + 0.08;
  if (kind === "clock") {
    scheduleClock(gain, startAt, options.endsAt ?? Date.now() + 20000);
    return;
  }
  // Loop the tune: queue each loop shortly before the last one ends.
  // Timers in JavaScript can run late, so the notes themselves are timed on
  // the audio clock, which never drifts.
  let nextLoopAt = startAt;
  let loops = 0;
  const loop = () => {
    if (music !== me) return;
    // The intro starts halfway through the tune and then plays it once in
    // full, so it ends on the tune's last note just before the first question.
    const from = kind === "intro" && loops === 0 ? HALF_TUNE : 0;
    if (kind === "winner") {
      scheduleVictoryLoop(gain, nextLoopAt - c.currentTime);
      nextLoopAt += VICTORY_LOOP_SECONDS;
    } else {
      scheduleThemeLoop(gain, nextLoopAt - c.currentTime, loops === 0, from);
      nextLoopAt += THEME_LOOP_SECONDS - from * EIGHTH;
    }
    loops += 1;
    if (kind === "intro" && loops >= 2) {
      me.timer = setTimeout(() => music === me && stopMusic(), (nextLoopAt - c.currentTime - 0.2) * 1000);
      return;
    }
    me.timer = setTimeout(loop, (nextLoopAt - c.currentTime - 0.4) * 1000);
  };
  loop();
}

// ---------- the host's live microphone ----------

export interface HostVoice {
  /** The host's volume (see MIC_VOLUME), or 0 for silence. */
  setLevel(level: number): void;
  /** Is sound really coming through right now? (Being connected doesn't prove it.) */
  isAudible(): boolean;
  stop(): void;
}

/** How loud the music is while the host talks. */
const MUSIC_UNDER_VOICE = 0.25;
/** Louder than the hiss of a quiet room, quieter than talking. */
const AUDIBLE = 0.03;

/** Plays the host's voice, with the music turned down under it. Null if the sound isn't on. */
export function playHostVoice(stream: MediaStream): HostVoice | null {
  const c = ready();
  if (!c || !output || !musicBus) return null;
  const bus = musicBus.gain;
  // Chrome only passes on sound from another device while an <audio> element
  // also has it. That one is muted, so it isn't heard twice.
  const keepAlive = new Audio();
  keepAlive.muted = true;
  keepAlive.srcObject = stream;
  void keepAlive.play().catch(() => {});

  const source = c.createMediaStreamSource(stream);
  // Takes out rumble and handling noise, which would use up the TV's volume.
  const rumble = c.createBiquadFilter();
  rumble.type = "highpass";
  rumble.frequency.value = 110;
  const volume = c.createGain();
  volume.gain.value = 0;
  // A ceiling, so shouting (or the start of a squeal) can't get painfully loud.
  const ceiling = c.createDynamicsCompressor();
  ceiling.threshold.value = -12;
  ceiling.ratio.value = 20;
  ceiling.attack.value = 0.002;
  ceiling.release.value = 0.15;
  // Straight to the output: studio echo would make the words harder to follow.
  source.connect(rumble).connect(volume).connect(ceiling).connect(output);

  const meter = c.createAnalyser();
  volume.connect(meter);
  const samples = new Float32Array(meter.fftSize);

  return {
    isAudible() {
      if (c.state !== "running") return false;
      meter.getFloatTimeDomainData(samples);
      return samples.some((sample) => Math.abs(sample) > AUDIBLE);
    },
    setLevel(level) {
      volume.gain.setTargetAtTime(level === 0 ? 0 : micGain(level), c.currentTime, 0.03);
      bus.setTargetAtTime(level === 0 ? 1 : MUSIC_UNDER_VOICE, c.currentTime, 0.15);
    },
    stop() {
      source.disconnect();
      ceiling.disconnect();
      keepAlive.srcObject = null;
      bus.setTargetAtTime(1, c.currentTime, 0.4);
    },
  };
}

// ---------- the host's recorded welcome ----------

const HOST_INTRO_URL = "/audio/host-intro.mp3";
let introAudio: Promise<ArrayBuffer> | null = null;
let introRequest = 0;

/** Downloads the welcome ahead of time, so it starts the moment the host asks. */
export function loadHostIntro(): Promise<ArrayBuffer> {
  introAudio ??= fetch(HOST_INTRO_URL)
    .then((response) => {
      if (!response.ok) throw new Error(`Host intro: HTTP ${response.status}`);
      return response.arrayBuffer();
    })
    .catch((error) => {
      introAudio = null; // so the next try downloads it again
      throw error;
    });
  return introAudio;
}

/**
 * Plan B: a normal <audio> player, in case the audio engine can't read the
 * recording. Browsers only let it play later if it first played during a tap,
 * so this starts it muted and pauses it again right away.
 */
function prepareIntroPlayer() {
  const player = new Audio(HOST_INTRO_URL);
  player.preload = "auto";
  player.muted = true;
  introPlayer = player;
  player
    .play()
    .then(() => {
      // Unless the welcome has already started for real.
      if (player.muted) player.pause();
    })
    .catch(() => {});
}

/**
 * Plays the welcome instead of the lobby theme. `playedMs` is how much of it
 * has already gone by, for a TV that was reloaded halfway through.
 * Returns whether it's playing, or null if it was skipped while loading.
 */
export async function playHostIntro(playedMs = 0): Promise<boolean | null> {
  const c = ready();
  if (!c || !output) return false;
  if (music?.kind === "hostIntro") return true;
  const request = ++introRequest;
  const askedAt = performance.now();
  let audio: AudioBuffer | null = null;
  try {
    // Decoding uses up the data it's given, so hand it a copy.
    audio = await c.decodeAudioData((await loadHostIntro()).slice(0));
  } catch (error) {
    console.error("The audio engine couldn't load the host's welcome", error);
  }
  // While it loaded, the host may have skipped it, or turned the sound off.
  if (request !== introRequest || !ready()) return null;
  // Being a moment late is fine: start from the top so no words are lost.
  const late = (playedMs + performance.now() - askedAt) / 1000;
  const from = late > 2 ? late : 0;
  if (!audio) return playIntroPlayer(c, from);
  stopMusic();
  const gain = c.createGain();
  // Straight to the output: studio echo would make the words harder to follow.
  gain.connect(output);
  const source = c.createBufferSource();
  source.buffer = audio;
  source.connect(gain);
  music = { kind: "hostIntro", gain };
  source.start(c.currentTime + 0.15, from);
  return true;
}

async function playIntroPlayer(c: AudioContext, from: number): Promise<boolean | null> {
  const player = introPlayer;
  if (!player) return false;
  const request = introRequest;
  try {
    player.muted = false;
    player.currentTime = from;
    await player.play();
  } catch (error) {
    console.error("The backup player couldn't play the host's welcome", error);
    return false; // the lobby theme just keeps playing
  }
  if (request !== introRequest) {
    player.pause();
    return null;
  }
  stopMusic();
  music = { kind: "hostIntro", gain: c.createGain(), stop: () => player.pause() };
  return true;
}

// The theme: an original, bouncy tune in C major, 4 bars long.
// Each entry is [MIDI note, eighth notes]. 0 means a rest.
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

/** One chord per half bar, played as off-beat brass stabs. */
const CHORDS: number[][] = [
  [64, 67, 72], [65, 69, 72], [64, 67, 72], [62, 67, 71],
  [64, 67, 72], [65, 69, 72], [62, 67, 71], [64, 67, 72],
];

const EIGHTH = 60 / 152 / 2; // 152 beats per minute
export const THEME_LOOP_SECONDS = MELODY.reduce((sum, [, beats]) => sum + beats, 0) * EIGHTH;

/** Two of the theme's four bars, in eighth notes. */
const HALF_TUNE = 16;
/** How long the intro music plays: half the tune, then all of it. */
export const INTRO_MUSIC_SECONDS = THEME_LOOP_SECONDS + HALF_TUNE * EIGHTH;

/** Queues the theme once. `from` skips that many eighth notes at the start. */
function scheduleThemeLoop(out: GainNode, startIn: number, first: boolean, from = 0) {
  const at = (eighths: number) => startIn + (eighths - from) * EIGHTH;
  let offset = 0;
  for (const [midi, beats] of MELODY) {
    if (midi > 0 && offset >= from) {
      brass(midi, { start: at(offset), duration: beats * EIGHTH * 0.85, volume: 0.17, output: out });
      brass(midi - 12, { start: at(offset), duration: beats * EIGHTH * 0.85, volume: 0.08, output: out });
    }
    offset += beats;
  }
  offset = 0;
  for (const [midi, beats] of BASS) {
    if (offset >= from) bass(midi, { start: at(offset), duration: beats * EIGHTH * 0.9, volume: 0.28, output: out });
    offset += beats;
  }
  CHORDS.forEach((chord, half) => {
    if (half * 4 < from) return;
    const notes = chord.map((m) => m - 12);
    stab(notes, { start: at(half * 4 + 1), duration: EIGHTH * 0.5, volume: 0.09, output: out });
    stab(notes, { start: at(half * 4 + 3), duration: EIGHTH * 0.5, volume: 0.09, output: out });
  });
  for (let e = from; e < 32; e++) {
    if (e % 4 === 0) kick(at(e), 0.45, out);
    if (e % 4 === 2) snare(at(e), 0.16, out);
    hat(at(e), e % 2 ? 0.035 : 0.055, out);
  }
  if (first) crash(at(from), 0.1, out);
}

/** A crunchy electric guitar: a power chord, pushed until it distorts. */
function guitar(midi: number, { start = 0, duration, volume = 0.1, output }: NoteOptions) {
  const c = ready();
  if (!c) return;
  const t0 = c.currentTime + start;
  const crunch = c.createWaveShaper();
  // Squashes the tops of the wave, like an amplifier turned up too far.
  crunch.curve = Float32Array.from({ length: 257 }, (_, i) => Math.tanh((i / 128 - 1) * 6));
  const cabinet = c.createBiquadFilter();
  cabinet.type = "lowpass";
  cabinet.frequency.value = 3200;
  const gain = c.createGain();
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(volume, t0 + 0.008);
  gain.gain.setTargetAtTime(0.0001, t0 + duration * 0.7, 0.05);
  crunch.connect(cabinet).connect(gain).connect(output ?? master!);
  for (const [note, level] of [[midi, 0.4], [midi + 7, 0.3], [midi + 12, 0.25]]) {
    const osc = c.createOscillator();
    const amount = c.createGain();
    osc.type = "sawtooth";
    osc.frequency.value = noteToHz(note);
    amount.gain.value = level;
    osc.connect(amount).connect(crunch);
    osc.start(t0);
    osc.stop(t0 + duration + 0.4);
  }
}

/**
 * A player's walk-on tune, with the crowd clapping them in and out. It stops
 * whatever music was playing. `seconds` is how long they're on.
 */
export function playWalkOn(entrance: EntranceId, seconds = 4.5) {
  const c = ready();
  if (!c || !musicBus) return;
  stopMusic();
  const out = c.createGain();
  out.gain.value = MUSIC_VOLUME;
  out.connect(musicBus);
  const me = { kind: "walkOn" as const, gain: out, timer: setTimeout(() => music === me && stopMusic(), seconds * 1000 + 500) };
  music = me;

  const tune = TUNES[entrance];
  const eighth = tuneSeconds(tune) / TUNE_EIGHTHS;
  const at = (eighths: number) => 0.05 + eighths * eighth;
  let offset = 0;
  for (const [midi, beats] of tune.melody) {
    const start = at(offset);
    const duration = beats * eighth * 0.88;
    offset += beats;
    if (midi === 0) continue;
    const note = { start, duration, output: out };
    switch (tune.lead) {
      case "brass":
        brass(midi, { ...note, volume: 0.17 });
        brass(midi - 12, { ...note, volume: 0.08 });
        break;
      case "guitar":
        guitar(midi, { ...note, volume: 0.15 });
        break;
      case "bells":
        tone({ freq: noteToHz(midi), wave: "sine", ...note, duration: 0.6, volume: 0.22 });
        tone({ freq: noteToHz(midi) * 2.76, wave: "sine", ...note, duration: 0.2, volume: 0.05 });
        break;
      case "pluck":
        tone({ freq: noteToHz(midi), wave: "triangle", ...note, duration: 0.35, volume: 0.32 });
        tone({ freq: noteToHz(midi + 12), wave: "sine", ...note, duration: 0.2, volume: 0.12 });
        break;
      case "synth":
        tone({ freq: noteToHz(midi), wave: "sawtooth", ...note, volume: 0.17 });
        tone({ freq: noteToHz(midi) * 1.006, wave: "square", ...note, volume: 0.1 });
        break;
      case "tuba":
        brass(midi, { ...note, volume: 0.17 });
        break;
    }
  }
  tune.chords.forEach((chord, half) => {
    // Bass on the beat, the chord right after it. The guitar's own low notes are enough.
    if (tune.lead !== "tuba") bass(chord[0] - 12, { start: at(half * 4), duration: eighth * 3, volume: 0.28, output: out });
    if (tune.lead === "guitar") return;
    for (const beat of [1, 3]) stab(chord, { start: at(half * 4 + beat), duration: eighth * 0.5, volume: 0.07, output: out });
  });
  for (let e = 0; e < TUNE_EIGHTHS; e++) {
    if (tune.kick[e % 8] === "x") kick(at(e), 0.45, out);
    if (tune.snare[e % 8] === "x") snare(at(e), 0.17, out);
    if (tune.hat[e % 8] === "x") hat(at(e), 0.055, out);
  }
  if (entrance === "silly") {
    // A slide whistle up, and a "boing" down at the end.
    tone({ freq: 500, slideTo: 1500, wave: "sine", start: at(6), duration: eighth * 2, volume: 0.12, output: out });
    tone({ freq: 420, slideTo: 90, wave: "triangle", start: at(14), duration: eighth * 2, volume: 0.15, output: out });
  }
  crash(at(0), 0.08, out);
  playApplause(1.2, 0.5, { output: out });
  playApplause(1.4, 1.3, { start: seconds - 1.5, output: out });
}

// The victory song: "Deck the Halls", played as a fast brass-band party tune.
// The melody is a traditional Welsh one from the 1500s, so anyone may use it.
// Each entry is [MIDI note, eighth notes], like the theme.
const HALLS_VERSE: [number, number][] = [
  [79, 3], [77, 1], [76, 2], [74, 2], [72, 2], [74, 2], [76, 2], [72, 2],
  [74, 1], [76, 1], [77, 1], [74, 1], [76, 3], [74, 1], [72, 2], [71, 2], [72, 4],
];
export const VICTORY_MELODY: [number, number][] = [
  ...HALLS_VERSE,
  ...HALLS_VERSE,
  [74, 3], [76, 1], [77, 2], [74, 2], [76, 3], [77, 1], [79, 2], [74, 2],
  [76, 1], [78, 1], [79, 2], [81, 1], [83, 1], [84, 2], [83, 2], [81, 2], [79, 4],
  [79, 3], [77, 1], [76, 2], [74, 2], [72, 2], [74, 2], [76, 2], [72, 2],
  [81, 1], [81, 1], [81, 1], [81, 1], [79, 3], [77, 1], [76, 2], [74, 2], [72, 4],
];

const C_CHORD = [60, 64, 67];
const F_CHORD = [60, 65, 69];
const G_CHORD = [59, 62, 67];
const E_MINOR = [59, 64, 67];
const A_MINOR = [60, 64, 69];
const HALLS_CHORDS = [C_CHORD, C_CHORD, C_CHORD, C_CHORD, G_CHORD, C_CHORD, G_CHORD, C_CHORD];
/** One chord per half bar (4 eighth notes), with its bass note. */
export const VICTORY_CHORDS: number[][] = [
  ...HALLS_CHORDS,
  ...HALLS_CHORDS,
  G_CHORD, G_CHORD, C_CHORD, G_CHORD, E_MINOR, A_MINOR, G_CHORD, G_CHORD,
  C_CHORD, C_CHORD, C_CHORD, C_CHORD, F_CHORD, C_CHORD, G_CHORD, C_CHORD,
];
const BASS_NOTES = new Map([[C_CHORD, 48], [F_CHORD, 53], [G_CHORD, 43], [E_MINOR, 40], [A_MINOR, 45]]);

const VICTORY_EIGHTH = 60 / 176 / 2; // 176 beats per minute
const VICTORY_LOOP_SECONDS = VICTORY_MELODY.reduce((sum, [, beats]) => sum + beats, 0) * VICTORY_EIGHTH;

/** Queues the victory song once (about 22 seconds). */
function scheduleVictoryLoop(out: GainNode, startIn: number) {
  const at = (eighths: number) => startIn + eighths * VICTORY_EIGHTH;
  let offset = 0;
  for (const [midi, beats] of VICTORY_MELODY) {
    const duration = beats * VICTORY_EIGHTH * 0.88;
    brass(midi, { start: at(offset), duration, volume: 0.15, output: out });
    brass(midi - 12, { start: at(offset), duration, volume: 0.08, output: out });
    offset += beats;
  }
  VICTORY_CHORDS.forEach((chord, half) => {
    // Oom-pah: the bass on the beat, the chord right after it.
    const root = BASS_NOTES.get(chord)!;
    bass(root, { start: at(half * 4), duration: VICTORY_EIGHTH * 1.8, volume: 0.28, output: out });
    bass(root + 7, { start: at(half * 4 + 2), duration: VICTORY_EIGHTH * 1.8, volume: 0.24, output: out });
    stab(chord, { start: at(half * 4 + 1), duration: VICTORY_EIGHTH * 0.6, volume: 0.09, output: out });
    stab(chord, { start: at(half * 4 + 3), duration: VICTORY_EIGHTH * 0.6, volume: 0.09, output: out });
  });
  for (let e = 0; e < offset; e++) {
    if (e % 4 === 0) kick(at(e), 0.45, out);
    if (e % 4 === 2) snare(at(e), 0.16, out);
    hat(at(e), e % 2 ? 0.05 : 0.035, out); // off-beat hats jingle like sleigh bells
  }
  // A cymbal at the start of each of the song's four lines.
  for (let line = 0; line < 4; line++) crash(at(line * 32), 0.1, out);
}

/**
 * Fast Round clock music: a tense pulse with a ticking clock that runs until
 * `endsAt` (a Date.now() time), and ticks twice as fast in the last 5 seconds.
 */
function scheduleClock(out: GainNode, startAt: number, endsAt: number) {
  const c = ctx!;
  const total = Math.max(0, (endsAt - Date.now()) / 1000);
  const startIn = startAt - c.currentTime;
  const beat = 60 / 120;
  const pulse = [36, 36, 39, 36, 41, 36, 39, 38];
  let t = 0;
  let i = 0;
  while (t < total - 0.05) {
    const left = total - t;
    const hurry = left <= 5;
    const step = hurry ? beat / 4 : beat / 2;
    // Tick-tock: a woodblock-like click, high then low.
    tone({ freq: i % 2 ? 1500 : 2000, start: startIn + t, duration: 0.05, wave: "square", volume: hurry ? 0.07 : 0.05, output: out });
    if (i % 2 === 0) {
      const b = Math.floor(i / 2);
      if (!hurry && b % 2 === 0) bass(pulse[(b / 2) % pulse.length], { start: startIn + t, duration: beat * 0.9, volume: 0.22, output: out });
      if (hurry && b % 2 === 0) kick(startIn + t, 0.35, out);
    }
    t += step;
    i += 1;
  }
}
