// The fun looks players can put on their selfies. All original characters:
// no real superheroes' or bands' names, costumes or logos, because this site is public.
// The drawings for each one are in src/components/LookArt.tsx.

export const LOOK_IDS = [
  "none",
  "showhost",
  "hero",
  "giant",
  "bug",
  "wolf",
  "storm",
  "blizzard",
  "warrior",
  "star",
  "idol",
  "diva",
  "dancer",
  "superfan",
  "disco",
  "poet",
  "angel",
  "villain",
  "desert",
  "racer",
  "santa",
  "reindeer",
  "elf",
  "crown",
  "disguise",
] as const;
export type LookId = (typeof LOOK_IDS)[number];

export interface Look {
  /** On the picker button. */
  label: string;
  /** The character's name, announced on the TV when that player is up. */
  title: string | null;
}

export const LOOKS: Record<LookId, Look> = {
  none: { label: "Just me", title: null },
  showhost: { label: "Show host", title: "Slick Nick" },
  hero: { label: "Superhero", title: "Captain Cocoa" },
  giant: { label: "Green giant", title: "The Mighty Evergreen" },
  bug: { label: "Bug hero", title: "The Jitterbug" },
  wolf: { label: "Ice claws", title: "Frostclaw" },
  storm: { label: "Lightning", title: "The Thunder Mitten" },
  blizzard: { label: "Snow queen", title: "Lady Blizzard" },
  warrior: { label: "Warrior", title: "Noelle the Brave" },
  star: { label: "Star power", title: "Stella Sparkle" },
  idol: { label: "K-pop idol", title: "Violet Voltage" },
  diva: { label: "K-pop star", title: "Sugarplum Encore" },
  dancer: { label: "K-pop dancer", title: "Midnight Shuffle" },
  superfan: { label: "K-pop fan", title: "The Front-Row Superfan" },
  disco: { label: "Pastel disco", title: "Disco Sundae" },
  poet: { label: "Blue meadow", title: "The Moonlit Gardener" },
  angel: { label: "Dark angel", title: "The Velvet Raven" },
  villain: { label: "Supervillain", title: "Count Coal" },
  desert: { label: "Desert planet", title: "The Sandstorm Rider" },
  racer: { label: "Racer", title: "Turbo Sleigh" },
  santa: { label: "Santa hat", title: "Santa's Stand-In" },
  reindeer: { label: "Reindeer", title: "The Lead Reindeer" },
  elf: { label: "Elf", title: "The Head Elf" },
  crown: { label: "Royal", title: "Your Royal Highness" },
  disguise: { label: "Disguise", title: "Totally Not a Spy" },
};

/** Messages come from browsers, so anything we don't know counts as no look. */
export function parseLook(value: unknown): LookId {
  return LOOK_IDS.find((id) => id === value) ?? "none";
}
