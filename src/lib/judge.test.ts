import { describe, expect, it } from "vitest";
import { isPass, judge } from "./judge";
import { ACCEPTED, keyWords } from "./judgeWords";
import { QUESTION_BANK, type Question } from "./questions";

const question = (answers: string[]): Question => ({
  id: "test",
  prompt: "Test",
  answers: answers.map((text, i) => ({ text, points: 30 - i })),
});
const said = (q: Question, ...heard: string[]) => {
  const verdict = judge(q, heard);
  return verdict?.certainty === "sure" ? q.answers[verdict.index].text : null;
};
/** The answer it came closest to, and how certain it is. */
const verdict = (q: Question, heard: string) => {
  const v = judge(q, [heard]);
  return v && [q.answers[v.index].text, v.certainty];
};
const bank = (id: string) => QUESTION_BANK.find((q) => q.id === id)!;

describe("judge", () => {
  it("ignores filler words, plurals and word endings", () => {
    const q = question(["Lose weight", "Read more", "Cookies"]);
    expect(said(q, "Um, I'd say losing weight")).toBe("Lose weight");
    expect(said(q, "a cookie!")).toBe("Cookies");
  });

  it("accepts other wordings for the same thing", () => {
    expect(said(bank("q019"), "my mobile phone")).toBe("Phone");
    expect(said(bank("q012"), "a parka")).toBe("Jacket / coat");
    expect(said(bank("q004"), "I slept in")).toBe("Overslept");
  });

  it("tries the phone's other guesses when the first one is wrong", () => {
    expect(said(bank("q018"), "hides", "heights")).toBe("Heights");
  });

  it("forgives typing mistakes, but not other real words", () => {
    expect(said(bank("q084"), "brocoli")).toBe("Broccoli");
    const q = question(["Horse", "Candle"]);
    expect(said(q, "house")).toBeNull();
    expect(said(q, "candy")).toBeNull();
  });

  it("needs the important half of a two-word answer", () => {
    const q = question(["Santa hat", "Gift card"]);
    expect(said(q, "hat")).toBe("Santa hat");
    expect(said(q, "gift")).toBeNull();
  });

  it("gives a strike for things that aren't on the board", () => {
    expect(said(bank("q001"), "a pineapple")).toBeNull();
    expect(said(bank("q243"), "tired")).toBeNull();
    expect(said(bank("q001"), "")).toBeNull();
  });

  it("prefers an answer that's still hidden when both fit", () => {
    const q = question(["Christmas lights", "Traffic lights"]);
    expect(judge(q, ["lights"], [true, false])?.index).toBe(1);
    expect(judge(q, ["christmas lights"], [true, false])?.index).toBe(0); // clearly the one already up
  });

  it("isn't certain about different words that mean the same, but knows they fit", () => {
    expect(verdict(bank("q330"), "my billfold")).toEqual(["Wallet", "likely"]);
    expect(verdict(bank("q297"), "a grizzly")).toEqual(["Bear", "likely"]);
    expect(verdict(bank("q176"), "resign")).toEqual(["Quit job", "likely"]);
  });

  it("is unsure when only part of it fits", () => {
    expect(verdict(bank("q244"), "my car is broken")).toEqual(["Shovel's broken", "unsure"]);
  });

  it("doesn't mix up short words that only look alike", () => {
    expect(keyWords("wine")).not.toEqual(keyWords("winning"));
    expect(keyWords("I hate it")).not.toEqual(keyWords("a hat"));
    expect(keyWords("baking")).toEqual(keyWords("bake"));
  });

  it("keeps clearly wrong answers off the board", () => {
    const wrong: [string, string[]][] = [
      ["q008", ["basketball", "swimming", "tennis"]],
      ["q016", ["poker", "hide and seek", "video games"]],
      ["q065", ["chocolate", "peach", "steak"]],
      ["q181", ["cow", "dog", "goldfish"]],
      ["q271", ["I was hungry", "it was raining"]],
      ["q354", ["laugh", "call mom"]],
    ];
    for (const [id, answers] of wrong) for (const answer of answers) expect(verdict(bank(id), answer), answer).toBeNull();
  });

  it("knows a pass", () => {
    expect(isPass(["Pass."])).toBe(true);
    expect(isPass(["passport"])).toBe(false);
  });
});

describe("accepted answers", () => {
  it("only lists questions and answers that exist", () => {
    for (const [id, answers] of Object.entries(ACCEPTED)) {
      const q = QUESTION_BANK.find((x) => x.id === id);
      expect(q, id).toBeDefined();
      for (const text of Object.keys(answers)) expect(q!.answers.map((a) => a.text), id).toContain(text);
    }
  });

  it("matches every answer, and every other wording, to the right answer", () => {
    const wrong: string[] = [];
    for (const q of QUESTION_BANK) {
      q.answers.forEach(({ text }) => {
        for (const wording of [text, ...(ACCEPTED[q.id]?.[text] ?? [])]) {
          if (said(q, wording) !== text) wrong.push(`${q.id}: "${wording}" should be "${text}", got "${said(q, wording)}"`);
        }
      });
    }
    expect(wrong).toEqual([]);
  });

  it("never boils an answer down to nothing", () => {
    for (const q of QUESTION_BANK) for (const a of q.answers) expect(keyWords(a.text), a.text).not.toEqual([]);
  });
});
