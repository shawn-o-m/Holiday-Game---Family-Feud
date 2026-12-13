import { describe, expect, it } from "vitest";
import { QUESTION_BANK, findQuestionProblems, type Question } from "./questions";

// These tests check the real question file. If you add a question with a
// mistake, CI fails and the message says exactly what to fix.
describe("the question bank", () => {
  it("has at least 200 questions, so games rarely repeat", () => {
    expect(QUESTION_BANK.length).toBeGreaterThanOrEqual(200);
  });

  it("only has valid questions", () => {
    const problems = QUESTION_BANK.flatMap(findQuestionProblems);
    expect(problems).toEqual([]);
  });

  it("has no duplicate ids or prompts", () => {
    const ids = QUESTION_BANK.map((q) => q.id);
    const prompts = QUESTION_BANK.map((q) => q.prompt.trim().toLowerCase());
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(prompts).size).toBe(prompts.length);
  });
});

describe("findQuestionProblems", () => {
  const good: Question = {
    id: "q-test",
    prompt: "Name a color",
    answers: [
      { text: "Red", points: 40 },
      { text: "Blue", points: 30 },
      { text: "Green", points: 20 },
    ],
  };

  it("accepts a valid question", () => {
    expect(findQuestionProblems(good)).toEqual([]);
  });

  it("catches too few answers, bad order, duplicates and too many points", () => {
    expect(findQuestionProblems({ ...good, answers: good.answers.slice(0, 2) })).toHaveLength(1);
    expect(findQuestionProblems({ ...good, answers: [...good.answers].reverse() })).not.toEqual([]);
    expect(
      findQuestionProblems({ ...good, answers: [...good.answers, { text: "red", points: 5 }] }),
    ).toEqual(['q-test: "red" appears twice']);
    expect(
      findQuestionProblems({ ...good, answers: [{ text: "Red", points: 90 }, ...good.answers.slice(1)] }),
    ).toEqual(["q-test: points add up to 140, but only 100 people were surveyed"]);
  });
});
