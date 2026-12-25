// Boils what people say down to its important words, so that "um, my mom's
// cell phones" and "Phone" end up the same. Used by the judge (judge.ts).
import accepted from "../data/accepted-answers.json";

/** Other wordings that count, by question id and then by answer text. */
export const ACCEPTED = accepted as Record<string, Record<string, string[]>>;

/** Words that don't change what an answer means. */
const FILLER = new Set(
  ("a an the um uh er erm hmm oh ok okay well so like maybe probably gonna going i id im ill ive you youre we they theyre he she it its is are was be been am " +
    "my your his her their our us me them some any to of for on in at with and or that this these those would could say said think guess answer " +
    "do does did just really very because survey says final lets let have has had got get gets getting dont please").split(" "),
);

/** Everyday verbs that say little by themselves: "take a nap" is about the nap. */
export const WEAK_WORDS = new Set("take get make put go have give do find use grab start turn keep be on off up out in down back too much not no one all more someone somebody else".split(" "));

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

export function stem(word: string): string {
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
    if (/([^aeiouls])\1$/.test(base)) w = base.slice(0, -1); // "hugging" → "hug"
    else if (/^[^aeiou][aeiou][^aeiouwxy]$/.test(base)) w = `${base}e`; // "baking" → "bake"
    else w = base;
    break;
  }
  // "dance", "dancing" and "danced" should all end up the same. Short words keep
  // their "e", or "wine" would become "win" and "hate" would become "hat".
  if (w.length > 4 && w.endsWith("e")) w = w.slice(0, -1);
  return IRREGULAR[w] ?? w;
}

/** Splits text into plain lowercase words. */
export function words(text: string): string[] {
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
  const all = words(text);
  const kept = all.filter((w) => !FILLER.has(w));
  // "It's me!" is all filler: then keep everything rather than nothing.
  return (kept.length ? kept : all).map(stem);
}
