// The automatic judge: decides whether what a player said matches an answer on
// the board. Only the server uses this, so phones never receive the answers.
//
// People don't say the exact words on the card: "um, my mom's cell phone" has
// to count for "Phone". So both sides are boiled down to their important words
// first, and each answer can list other wordings in accepted-answers.json.
import accepted from "../data/accepted-answers.json";
import { QUESTION_BANK, type Question } from "./questions";

/** Other wordings that count, by question id and then by answer text. */
export const ACCEPTED = accepted as Record<string, Record<string, string[]>>;

/** Longest answer we look at. Anything longer isn't an answer. */
export const MAX_SAID_LENGTH = 120;

/** Words that don't change what an answer means. */
const FILLER = new Set(
  ("a an the um uh er erm hmm oh ok okay well so like maybe probably gonna going i id im ill ive you youre we they theyre he she it its is are was be been am " +
    "my your his her their our us me them some any to of for on in at with and or that this these those would could say said think guess answer " +
    "do does did just really very because survey says final lets let have has had got get gets getting dont please").split(" "),
);

/** Word forms that simple ending rules can't fix. */
const IRREGULAR: Record<string, string> = {
  ate: "eat", eaten: "eat", drank: "drink", slept: "sleep", asleep: "sleep", overslept: "sleep", oversleeping: "sleep",
  ran: "run", sang: "sing", sung: "sing", bought: "buy", forgot: "forget", forgotten: "forget", lost: "lose", broke: "break", broken: "break",
  fell: "fall", fallen: "fall", went: "go", gone: "go", told: "tell", took: "take", taken: "take", gave: "give", threw: "throw", thrown: "throw",
  hid: "hide", hidden: "hide", wore: "wear", drove: "drive", driven: "drive", stole: "steal", stolen: "steal", spent: "spend", paid: "pay",
  mice: "mouse", feet: "foot", teeth: "tooth", children: "kid", child: "kid", people: "person", men: "man", women: "woman", knives: "knife",
  leaves: "leaf", dying: "die", lying: "lie", tying: "tie", tired: "tired", colour: "color", grey: "gray", humour: "humor",
  mum: "mom", mommy: "mom", mother: "mom", father: "dad", daddy: "dad", television: "tv", telly: "tv", telephone: "phone", cellphone: "phone",
  smartphone: "phone", iphone: "phone", mobile: "phone", cell: "phone", sofa: "couch", automobile: "car", grandmother: "grandma", granny: "grandma",
  grandfather: "grandpa", photograph: "photo", picture: "photo", pic: "photo", washroom: "bathroom", restroom: "bathroom", garbage: "trash",
  rubbish: "trash", soda: "pop", present: "gift", puppy: "dog", doggy: "dog", kitty: "cat", kitten: "cat", bike: "bicycle", bbq: "barbecue",
  barbeque: "barbecue", veggy: "vegetable", veggie: "vegetable", tummy: "stomach", belly: "stomach", neighbour: "neighbor",
};

const NUMBERS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

function stem(word: string): string {
  if (IRREGULAR[word]) return IRREGULAR[word];
  let w = word;
  if (w.length > 4 && /ies?$/.test(w)) w = w.replace(/ies?$/, "y"); // "cookies", "cookie" and "candies"
  else if (w.length > 4 && /(ch|sh|ss|x|zz)es$/.test(w)) w = w.slice(0, -2);
  else if (w.length > 3 && w.endsWith("s") && !/(ss|us|is)$/.test(w)) w = w.slice(0, -1);
  if (IRREGULAR[w]) return IRREGULAR[w];
  for (const ending of ["ing", "ed"]) {
    const base = w.slice(0, -ending.length);
    // The rest must still look like a word: "singing" → "sing", but "ring" and "red" stay.
    if (!w.endsWith(ending) || base.length < 3 || !/[aeiouy]/.test(base)) continue;
    w = /([^aeiouls])\1$/.test(base) ? base.slice(0, -1) : base; // "hugging" → "hug"
    break;
  }
  // "bake", "baking" and "baked" should all end up the same.
  if (w.length > 3 && w.endsWith("e")) w = w.slice(0, -1);
  return IRREGULAR[w] ?? w;
}

function plainWords(text: string): string[] {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // accents
    .replace(/['’]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean)
    .map((w) => NUMBERS[Number(w)] ?? w);
}

/** The important words of a phrase, in a standard form. */
export function keyWords(text: string): string[] {
  const words = plainWords(text);
  const kept = words.filter((w) => !FILLER.has(w));
  // "It's me!" is all filler: then keep everything rather than nothing.
  return (kept.length ? kept : words).map(stem);
}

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

/** Every wording that counts for an answer. "Hat / toque" is two of them. */
function wordings(question: Question, index: number): string[][] {
  const { text } = question.answers[index];
  return [text, ...text.split(/\s*\/\s*/), ...(ACCEPTED[question.id]?.[text] ?? [])].map(keyWords);
}

/**
 * Finds the answer a player meant, or null if it's not on the board.
 * `heard` is what the phone thinks they said, best guess first. Speech
 * recognition often gets it right on the second guess, so all of them count.
 * `taken` answers (already on the board) only win if nothing else fits as well.
 */
export function judge(question: Question, heard: string[], taken: boolean[] = []): number | null {
  let best: { index: number; score: number } | null = null;
  heard.forEach((text, guess) => {
    const said = keyWords(text.slice(0, MAX_SAID_LENGTH));
    question.answers.forEach((_, index) => {
      let s = Math.max(...wordings(question, index).map((w) => score(said, w)));
      if (s === 0) return;
      s -= guess * 0.02 + (taken[index] ? 0.01 : 0);
      if (!best || s > best.score) best = { index, score: s };
    });
  });
  return (best as { index: number } | null)?.index ?? null;
}

/** Did they pass instead of answering (in the Fast Round)? */
export const isPass = (heard: string[]) => /^(pass|skip|next|i pass|skip it|pass it)$/i.test((heard[0] ?? "").trim().replace(/[.!]$/, ""));
