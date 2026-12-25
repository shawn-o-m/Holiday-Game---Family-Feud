// The automatic judge: decides whether what a player said matches an answer on
// the board. Only the server uses this, so phones never receive the answers.
//
// People don't say the exact words on the card: "um, my mom's cell phone" has
// to count for "Phone". So both sides are boiled down to their important words
// first, and each answer can list other wordings in accepted-answers.json.
import similarWords from "../data/similar-words.json";
import { ACCEPTED, keyWords, stem, WEAK_WORDS } from "./judgeWords";
import { QUESTION_BANK, type Question } from "./questions";

/** Longest answer we look at. Anything longer isn't an answer. */
export const MAX_SAID_LENGTH = 120;

/** Every word the question bank uses. If someone said one of these, it's that word and not a typo. */
let knownWords: Set<string> | undefined;
function isKnownWord(word: string): boolean {
  knownWords ??= new Set([
    ...QUESTION_BANK.flatMap((q) => [q.prompt, ...q.answers.map((a) => a.text)]).flatMap(keyWords),
    ...Object.values(ACCEPTED).flatMap((q) => Object.values(q).flat()).flatMap(keyWords),
  ]);
  return knownWords.has(word);
}

/** True if one added, missing, changed or swapped letter turns `a` into `b`. */
function oneTypoApart(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const restA = a.slice(i);
  const restB = b.slice(i);
  return (
    restA.slice(1) === restB.slice(1) ||
    restA.slice(1) === restB ||
    restA === restB.slice(1) ||
    (restA[0] === restB[1] && restA[1] === restB[0] && restA.slice(2) === restB.slice(2))
  );
}

function sameWord(said: string, answer: string): boolean {
  if (said === answer) return true;
  // Typing mistakes ("brocoli"): only in longer words that aren't real words themselves.
  return said.length >= 5 && answer.length >= 5 && said[0] === answer[0] && !isKnownWord(said) && oneTypoApart(said, answer);
}

/** How well `said` matches one wording: 0 (not at all) to 1 (the same). */
function score(said: string[], wording: string[]): number {
  if (!said.length || !wording.length) return 0;
  // "snowman" and "snow man" are the same thing.
  if (said.join("") === wording.join("")) return 1;
  const found = wording.filter((w) => said.some((s) => sameWord(s, w)));
  // They said the whole answer, maybe with more around it.
  if (found.length === wording.length) return 0.6 + 0.4 * (wording.length / Math.max(said.length, wording.length));
  // They said part of it and nothing else: "hat" for "Santa hat", "needing a nap" for
  // "I need a nap". It must include the last word, which is usually the thing itself:
  // "gift" isn't enough for "Gift card".
  const nothingElse = said.every((s) => wording.some((w) => sameWord(s, w)));
  const last = wording[wording.length - 1];
  if (nothingElse && found.includes(last) && found.length / wording.length >= 0.5) {
    return 0.5 * (found.length / wording.length);
  }
  return 0;
}

/** Words that mean the same, or a kind of it: "grizzly" for "bear". See scripts/build-similar-words.ts. */
const SIMILAR = new Map(Object.entries(similarWords as Record<string, string>).map(([word, list]) => [word, new Set(list.split(" "))]));

/** Everyday words the dictionary misses, or knows by another meaning. The answer's word first. */
const EVERYDAY: Record<string, string[]> = {
  flashlight: ["torch"], gas: ["petrol", "fuel"], electricity: ["hydro", "power"], power: ["hydro", "electricity"], toilet: ["loo", "john"],
  bathroom: ["loo", "john", "toilet"], shoe: ["sneaker", "trainer", "runner"], drink: ["booze", "beverage"], alcohol: ["booze", "drink"],
  music: ["tune", "song"], radio: ["tune", "music"], money: ["cash", "buck"], tv: ["telly", "netflix", "show"], phone: ["text", "scroll"],
  kid: ["child", "son", "daughter", "toddler", "teenager"], sick: ["ill"], tired: ["sleepy", "exhausted"], cold: ["freezing", "chilly", "frigid"],
  spouse: ["husband", "wife", "partner"], partner: ["husband", "wife", "spouse"], pop: ["coke", "pepsi", "sprite"], talk: ["chat", "conversation"],
  scream: ["yell", "shout", "shriek", "holler"], yell: ["scream", "shout", "holler"], cry: ["weep", "sob", "bawl"], swear: ["cuss", "curse"],
  bug: ["insect", "mosquito", "ant"], clean: ["tidy", "scrub", "wash"], weather: ["snow", "rain", "ice", "icy", "storm"], hot: ["warm"],
  noise: ["sound", "loud", "noisy"], hide: ["conceal"], car: ["truck", "van", "vehicle"], garbage: ["trash"], trash: ["litter", "junk"],
};
const everyday = new Map(Object.entries(EVERYDAY).map(([word, list]) => [stem(word), new Set(list.map(stem))]));

const alike = (said: string, answer: string) =>
  sameWord(said, answer) || Boolean(SIMILAR.get(answer)?.has(said)) || Boolean(everyday.get(answer)?.has(said));

/** Like `score`, but by meaning: how much of the wording's sense they covered, 0 to 1. */
function closeness(said: string[], wording: string[]): number {
  const strong = (list: string[]) => {
    const kept = list.filter((w) => !WEAK_WORDS.has(w));
    return kept.length ? kept : list;
  };
  const a = strong(said);
  const b = strong(wording);
  return b.filter((w) => a.some((s) => alike(s, w))).length / b.length;
}

/** Every wording that counts for an answer. "Hat / toque" is two of them. */
function wordings(question: Question, index: number): string[][] {
  const { text } = question.answers[index];
  return [text, ...text.split(/\s*\/\s*/), ...(ACCEPTED[question.id]?.[text] ?? [])].map(keyWords);
}

/**
 * How certain the judge is.
 * - "sure": it's that answer, just said another way.
 * - "likely": different words with the same meaning.
 * - "unsure": only part of it fits. A person should decide.
 */
export type Certainty = "sure" | "likely" | "unsure";
export interface Verdict {
  index: number;
  certainty: Certainty;
}

/** The answer with the highest score, if any is above zero. */
function bestAnswer(
  question: Question,
  heard: string[],
  taken: boolean[],
  rate: (said: string[], wording: string[]) => number,
): { index: number; score: number } | null {
  let best: { index: number; score: number } | null = null;
  heard.forEach((text, guess) => {
    const said = keyWords(text.slice(0, MAX_SAID_LENGTH));
    if (!said.length) return;
    question.answers.forEach((_, index) => {
      const raw = Math.max(...wordings(question, index).map((w) => rate(said, w)));
      if (raw === 0) return;
      const score = raw - guess * 0.02 - (taken[index] ? 0.01 : 0);
      if (!best || score > best.score) best = { index, score };
    });
  });
  return best;
}

/**
 * Finds the answer a player meant, or null if nothing on the board is close.
 * `heard` is what the phone thinks they said, best guess first. Speech
 * recognition often gets it right on the second guess, so all of them count.
 * `taken` answers (already on the board) only win if nothing else fits as well.
 */
export function judge(question: Question, heard: string[], taken: boolean[] = []): Verdict | null {
  const exact = bestAnswer(question, heard, taken, score);
  if (exact) return { index: exact.index, certainty: "sure" };
  // Only the best guess here: loose matching on bad guesses finds things nobody said.
  const close = bestAnswer(question, heard.slice(0, 1), taken, closeness);
  if (!close || close.score < 0.45) return null;
  return { index: close.index, certainty: close.score > 0.95 ? "likely" : "unsure" };
}

/** Did they pass instead of answering (in the Fast Round)? */
export const isPass = (heard: string[]) => /^(pass|skip|next|i pass|skip it|pass it)$/i.test((heard[0] ?? "").trim().replace(/[.!]$/, ""));
