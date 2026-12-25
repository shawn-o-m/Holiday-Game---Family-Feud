// Turns a player's spoken answer into text, using the speech recognition built
// into their phone's browser (the Web Speech API). It's free, and this game's
// server never receives the sound, only the words. The browser may send the
// sound to its maker (Google for Chrome, Apple for Safari) to work them out.

/** The parts of the browser's speech recognition we use (TypeScript doesn't include them). */
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

export type ListenProblem =
  /** The microphone or speech recognition isn't allowed on this phone. */
  | "blocked"
  /** Nothing was heard. */
  | "silent";

export interface ListenEvents {
  /** The microphone is on: talk now. */
  onReady?: () => void;
  /** Words so far, while they're still talking. */
  onWords?: (text: string) => void;
  /** They finished. Best guess first. */
  onHeard: (guesses: string[]) => void;
  onProblem: (problem: ListenProblem) => void;
}

/** If nothing at all has happened by now, speech recognition is stuck. */
const GIVE_UP_MS = 9000;
/** The words stopped changing: they've finished talking, even if the browser hasn't noticed. */
const SETTLED_MS = 1600;

function recognitionClass(): (new () => Recognition) | undefined {
  if (typeof window === "undefined") return undefined;
  const w = window as unknown as Record<string, (new () => Recognition) | undefined>;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

export const canListen = () => recognitionClass() !== undefined;

/** iPhones and iPads (which say they're Macs, but have a touch screen). Every browser on them is Safari inside. */
const isApplePhone = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

/**
 * On iOS 27, speech recognition goes deaf after its first use, unless the
 * phone says something out loud right before each one, and nothing cuts it
 * short (https://bugs.webkit.org/show_bug.cgi?id=321436). So iPhones ask "What's your answer?".
 */
function askFirst(then: () => void) {
  let done = false;
  const go = () => {
    if (done) return;
    done = true;
    then();
  };
  if (!("speechSynthesis" in window)) return go();
  const cue = new SpeechSynthesisUtterance("OK, what's your answer?");
  cue.lang = "en-US";
  cue.onend = () => setTimeout(go, 400);
  cue.onerror = go;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(cue);
  setTimeout(go, 3000); // in case the phone never says it finished
}

/** The latest use of the microphone, and the setting to go back to after it. */
let borrowed: { before: string } | null = null;

/**
 * Game sound tells iPhones that this page only plays sound ("playback"), and
 * that may switch the microphone off. So go back to Safari's normal setting
 * ("auto") while listening. Not "play-and-record": people report in the bug
 * above that it makes speech recognition deaf. Returns a function that puts
 * the old setting back. Browsers without this setting ignore it.
 */
function makeRoomForMicrophone(): () => void {
  const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
  if (!session) return () => {};
  const set = (type: string) => {
    try {
      session.type = type;
    } catch {
      // Not allowed here. Listening may still work.
    }
  };
  const mine = { before: borrowed?.before ?? session.type };
  borrowed = mine;
  set("auto");
  return () => {
    if (borrowed !== mine) return; // done already, or a newer one is listening
    borrowed = null;
    set(mine.before);
  };
}

/** Listens for one answer. Call it from a tap: phones only allow the microphone then. Returns a function that ignores the rest. */
export function listen({ onReady, onWords, onHeard, onProblem }: ListenEvents): () => void {
  const Recognizer = recognitionClass();
  if (!Recognizer) {
    onProblem("blocked");
    return () => {};
  }
  const apple = isApplePhone();
  let finished = false;
  let guesses: string[] = [];
  let settled: ReturnType<typeof setTimeout> | undefined;
  let giveUp: ReturnType<typeof setTimeout> | undefined;
  let started = false;
  const recognizer = new Recognizer();
  const giveBackSound = makeRoomForMicrophone();

  const finish = (report: () => void) => {
    if (finished) return;
    finished = true;
    clearTimeout(settled);
    clearTimeout(giveUp);
    // Cutting a session short is what breaks the next one on iPhones, so there it ends by itself.
    if (!apple) recognizer.stop();
    // Once it's started, wait for it to really end: changing the setting earlier could cut it short too.
    if (!started) giveBackSound();
    report();
  };
  const heardOrSilent = () => finish(() => (guesses.length ? onHeard(guesses) : onProblem("silent")));

  recognizer.lang = navigator.language?.startsWith("en") ? navigator.language : "en-US";
  recognizer.continuous = false;
  recognizer.interimResults = true;
  recognizer.maxAlternatives = 5;
  recognizer.onresult = ({ results }) => {
    if (finished || !results.length) return;
    // What they said can arrive in several pieces. Use the other guesses for the last piece only.
    const pieces = Array.from(results);
    const start = pieces.slice(0, -1).map((piece) => piece[0].transcript);
    const last = pieces[pieces.length - 1];
    const next = Array.from(last)
      .map((guess) => [...start, guess.transcript].join(" ").replace(/\s+/g, " ").trim())
      .filter(Boolean);
    if (!next.length) return;
    guesses = next;
    onWords?.(guesses[0]);
    clearTimeout(settled);
    if (last.isFinal) heardOrSilent();
    else settled = setTimeout(heardOrSilent, SETTLED_MS);
  };
  recognizer.onerror = ({ error }) => {
    if (error === "not-allowed" || error === "service-not-allowed" || error === "audio-capture") {
      finish(() => onProblem("blocked"));
    } else heardOrSilent();
  };
  recognizer.onend = () => {
    giveBackSound();
    heardOrSilent();
  };

  const start = () => {
    if (finished) return;
    try {
      recognizer.start();
      started = true;
    } catch {
      return finish(() => onProblem("silent")); // an earlier session is still closing
    }
    onReady?.();
    giveUp = setTimeout(heardOrSilent, GIVE_UP_MS);
  };
  if (apple) askFirst(start);
  else start();
  return () => finish(() => {});
}
