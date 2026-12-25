// Builds src/data/similar-words.json: for each word in our answers, the words
// that mean the same ("nap": "snooze") or are a kind of it ("bear": "grizzly").
// They come from WordNet, a free dictionary of word meanings from Princeton.
//
// Run it again after adding questions (the game still works if you don't):
//   npm install --no-save wordnet-db@3
//   npx tsx scripts/build-similar-words.ts
import fs from "node:fs";
import path from "node:path";
import { ACCEPTED, stem, WEAK_WORDS, words } from "../src/lib/judgeWords";
import { QUESTION_BANK } from "../src/lib/questions";

const DICT = path.resolve(process.argv[2] ?? "node_modules/wordnet-db/dict");
/** Only a word's most common meanings count, or "bat" would also mean "blink". */
const MEANINGS = 2;
/** How specific to go: bear → brown bear → grizzly. */
const DEPTH = 3;
/** A word with more kinds than this ("person") is too general to be useful. */
const MAX_WORDS = 260;

interface Meaning {
  words: string[];
  kinds: string[];
}
const meanings = new Map<string, Meaning>();
const senses = new Map<string, string[]>();
const senseCount = new Map<string, number>();

for (const pos of ["noun", "verb", "adj"]) {
  const lines = (kind: string) =>
    fs.readFileSync(path.join(DICT, `${kind}.${pos}`), "utf8").split("\n").filter((line) => line && !line.startsWith(" "));
  for (const line of lines("data")) {
    const f = line.split(" | ")[0].split(" ");
    const count = parseInt(f[3], 16);
    const list = Array.from({ length: count }, (_, i) => f[4 + i * 2].toLowerCase().replace(/\(.*\)$/, ""));
    const pointers = f.slice(5 + count * 2);
    const kinds: string[] = [];
    for (let i = 0; i + 3 < pointers.length; i += 4) {
      if (pointers[i] === "~" && pos === "noun") kinds.push(`${pos}:${pointers[i + 1]}`);
    }
    meanings.set(`${pos}:${f[0]}`, { words: list, kinds });
  }
  for (const line of lines("index")) {
    const f = line.trim().split(/\s+/);
    const offsets = f.slice(-Number(f[2]));
    senses.set(`${pos}:${f[0]}`, offsets.map((o) => `${pos}:${o}`));
    senseCount.set(f[0], (senseCount.get(f[0]) ?? 0) + offsets.length);
  }
}

function similarTo(word: string): Set<string> {
  const found = new Set<string>();
  for (const pos of ["noun", "verb", "adj"]) {
    let level = (senses.get(`${pos}:${word}`) ?? []).slice(0, MEANINGS);
    for (let depth = 0; depth <= DEPTH && level.length; depth++) {
      const next: string[] = [];
      for (const id of level) {
        for (const other of meanings.get(id)!.words) {
          if (!/^[a-z]{3,14}$/.test(other)) continue;
          // It has to be a common meaning of the other word too.
          if (!(senses.get(`${pos}:${other}`) ?? []).slice(0, MEANINGS).includes(id)) continue;
          found.add(other);
        }
        next.push(...meanings.get(id)!.kinds);
      }
      level = next;
    }
  }
  return found;
}

const answerWords = new Set(
  [...QUESTION_BANK.flatMap((q) => q.answers.map((a) => a.text)), ...Object.values(ACCEPTED).flatMap((q) => Object.values(q).flat())].flatMap(words),
);
const result = new Map<string, Set<string>>();
for (const word of answerWords) {
  const key = stem(word);
  if (WEAK_WORDS.has(key)) continue;
  // "cookies" isn't in the dictionary, but "cookie" is.
  const forms = [word, word.replace(/s$/, ""), word.replace(/es$/, ""), word.replace(/ies$/, "y"), word.replace(/ing$/, ""), word.replace(/ing$/, "e"), key];
  const list = result.get(key) ?? new Set<string>();
  for (const form of new Set(forms)) {
    const similar = similarTo(form);
    if (similar.size <= MAX_WORDS) similar.forEach((w) => list.add(stem(w)));
  }
  list.delete(key);
  if (list.size) result.set(key, list);
}
const lines = [...result].sort(([a], [b]) => (a < b ? -1 : 1)).map(([word, list]) => `  ${JSON.stringify(word)}: ${JSON.stringify([...list].sort().join(" "))}`);
fs.writeFileSync("src/data/similar-words.json", `{\n${lines.join(",\n")}\n}\n`);
console.log(`${lines.length} words`);
