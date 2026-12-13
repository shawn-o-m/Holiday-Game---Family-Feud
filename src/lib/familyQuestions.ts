// Questions the family writes themselves. They're saved in the host's
// browser, can be exported to a file (the same shape as
// src/data/questions.json, so a favourite set can be added to the repo with a
// PR), and are sent to the server when the host picks them in the lobby.
import { findQuestionProblems, MAX_ANSWERS, type Question } from "./questions";
import type { Result } from "./protocol";

export const MAX_FAMILY_QUESTIONS = 100;
export const MAX_PROMPT_LENGTH = 120;
export const MAX_ANSWER_LENGTH = 40;
export const FAMILY_ID_PREFIX = "fam-";

export type FamilyMode = "off" | "first" | "only";
export const FAMILY_MODES: readonly FamilyMode[] = ["off", "first", "only"];

/** The next free id, like "fam-007". */
export function nextFamilyId(existing: Question[]): string {
  const used = new Set(existing.map((q) => q.id));
  for (let n = 1; ; n++) {
    const id = `${FAMILY_ID_PREFIX}${String(n).padStart(3, "0")}`;
    if (!used.has(id)) return id;
  }
}

/** Everything wrong with one family question (the bank's rules, plus length limits). */
export function findFamilyProblems(q: Question): string[] {
  const problems = findQuestionProblems(q);
  if (q.prompt?.length > MAX_PROMPT_LENGTH) problems.push(`The question is longer than ${MAX_PROMPT_LENGTH} letters`);
  if (Array.isArray(q.answers) && q.answers.some((a) => a.text?.length > MAX_ANSWER_LENGTH)) {
    problems.push(`Answers must be ${MAX_ANSWER_LENGTH} letters or fewer`);
  }
  return problems;
}

/**
 * Checks a list of questions from outside (an imported file, or a browser
 * sending them to the server) and rebuilds each one from known fields only.
 */
export function parseFamilyQuestions(input: unknown): Result<Question[]> {
  const list = Array.isArray(input)
    ? input
    : input && typeof input === "object" && Array.isArray((input as { questions?: unknown }).questions)
      ? (input as { questions: unknown[] }).questions
      : null;
  if (!list) return { ok: false, error: "That isn't a questions file." };
  if (list.length > MAX_FAMILY_QUESTIONS) return { ok: false, error: `At most ${MAX_FAMILY_QUESTIONS} family questions.` };

  const questions: Question[] = [];
  for (const raw of list) {
    if (!raw || typeof raw !== "object") return { ok: false, error: "One of the questions is broken." };
    const r = raw as Record<string, unknown>;
    const answers = Array.isArray(r.answers) ? r.answers.slice(0, MAX_ANSWERS + 1) : [];
    const q: Question = {
      id: typeof r.id === "string" ? r.id : "",
      prompt: typeof r.prompt === "string" ? r.prompt.trim() : "",
      answers: answers.map((a) => {
        const ans = (a ?? {}) as Record<string, unknown>;
        return { text: typeof ans.text === "string" ? ans.text.trim() : "", points: Number(ans.points) };
      }),
    };
    const problems = findFamilyProblems(q);
    if (problems.length) return { ok: false, error: problems[0] };
    questions.push(q);
  }
  // Family ids get a prefix so they never clash with the main bank.
  const taken = questions.filter((q) => q.id.startsWith(FAMILY_ID_PREFIX));
  const renamed: Question[] = [];
  for (const q of questions) {
    renamed.push(q.id.startsWith(FAMILY_ID_PREFIX) ? q : { ...q, id: nextFamilyId([...taken, ...renamed]) });
  }
  if (new Set(renamed.map((q) => q.id)).size !== renamed.length) return { ok: false, error: "Two questions share an id." };
  return { ok: true, data: renamed };
}

/** The export file: the same shape as src/data/questions.json. */
export function exportFamilyFile(questions: Question[]): string {
  return JSON.stringify({ questions }, null, 2) + "\n";
}
