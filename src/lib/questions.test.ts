import { describe, expect, it } from "vitest";
import { QUESTION_BANK, findQualityProblems, findQuestionProblems, type Question } from "./questions";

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

  it("only has questions that are fun to play", () => {
    const problems = QUESTION_BANK.flatMap(findQualityProblems);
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

describe("findQualityProblems", () => {
  const question = (points: number[], source?: Question["source"]): Question => ({
    id: "q-test",
    prompt: "Name a color",
    answers: points.map((p, i) => ({ text: `Answer ${i + 1}`, points: p })),
    source,
  });

  it("accepts a well-spread question", () => {
    expect(findQualityProblems(question([35, 25, 15, 10, 5]))).toEqual([]);
  });

  it("catches too few answers, a runaway top answer and missing points", () => {
    expect(findQualityProblems(question([40, 30, 20]))).toEqual(["q-test: the bank needs at least 5 answers, has 3"]);
    expect(findQualityProblems(question([70, 10, 5, 3, 2]))).toEqual([
      "q-test: the top answer has 70 points, so it's too obvious (60 at most)",
    ]);
    expect(findQualityProblems(question([30, 20, 15, 8, 2]))).toEqual([
      "q-test: points add up to 75, so good answers are missing (85 at least)",
    ]);
  });

  it("lets real survey results total less", () => {
    expect(findQualityProblems(question([30, 20, 15, 8, 2], "protoqa"))).toEqual([]);
  });
});
