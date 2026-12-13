import { describe, expect, it } from "vitest";
import { exportFamilyFile, nextFamilyId, parseFamilyQuestions } from "./familyQuestions";
import type { Question } from "./questions";

const q = (id: string, prompt = "Name a pie"): Question => ({
  id,
  prompt,
  answers: [
    { text: "Apple", points: 40 },
    { text: "Pumpkin", points: 30 },
    { text: "Pecan", points: 10 },
  ],
});

describe("family questions", () => {
  it("numbers new questions after the existing ones", () => {
    expect(nextFamilyId([])).toBe("fam-001");
    expect(nextFamilyId([q("fam-001"), q("fam-003")])).toBe("fam-002");
  });

  it("round-trips through an export file", () => {
    const file = exportFamilyFile([q("fam-001")]);
    expect(parseFamilyQuestions(JSON.parse(file))).toEqual({ ok: true, data: [q("fam-001")] });
  });

  it("gives bank-style ids a family prefix and drops unknown fields", () => {
    const result = parseFamilyQuestions([{ ...q("q900"), extra: "x" }]);
    expect(result).toEqual({ ok: true, data: [q("fam-001")] });
    const mixed = parseFamilyQuestions([q("q1", "Name a cake"), q("fam-001")]);
    expect(mixed.ok && mixed.data.map((x) => x.id)).toEqual(["fam-002", "fam-001"]);
  });

  it("rejects broken or oversized input with a readable reason", () => {
    expect(parseFamilyQuestions("nope")).toMatchObject({ ok: false });
    expect(parseFamilyQuestions([{ ...q("fam-001"), answers: [] }])).toMatchObject({ ok: false });
    expect(parseFamilyQuestions([q("fam-001", "x".repeat(200))])).toMatchObject({ ok: false });
    expect(parseFamilyQuestions(Array.from({ length: 101 }, (_, i) => q(`fam-${i}`)))).toMatchObject({ ok: false });
  });
});
