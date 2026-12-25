import { describe, expect, it } from "vitest";
import { ACCEPTED, isPass, judge, keyWords } from "./judge";
import { QUESTION_BANK, type Question } from "./questions";

const question = (answers: string[]): Question => ({
  id: "test",
  prompt: "Test",
  answers: answers.map((text, i) => ({ text, points: 30 - i })),
});
const said = (q: Question, ...heard: string[]) => {
  const index = judge(q, heard);
  return index === null ? null : q.answers[index].text;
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
    expect(judge(q, ["lights"], [true, false])).toBe(1);
    expect(judge(q, ["christmas lights"], [true, false])).toBe(0); // clearly the one already up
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
