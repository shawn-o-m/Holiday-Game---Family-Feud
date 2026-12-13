// Survey questions: the type, the rules a question must follow, and the bank.
import bank from "../data/questions.json";

export interface Answer {
  text: string;
  /** How many of the 100 people surveyed gave this answer. */
  points: number;
}

export interface Question {
  id: string;
  prompt: string;
  /** Most popular first. */
  answers: Answer[];
}

export const MIN_ANSWERS = 3;
export const MAX_ANSWERS = 8;

/** Lists everything wrong with a question. An empty list means it's valid. */
export function findQuestionProblems(q: Question): string[] {
  const problems: string[] = [];
  const label = q.id || "(no id)";
  if (!/^[a-z0-9-]+$/.test(q.id)) problems.push(`${label}: id must be lowercase letters, numbers or dashes`);
  if (!q.prompt?.trim()) problems.push(`${label}: prompt is empty`);
  if (!Array.isArray(q.answers)) return [...problems, `${label}: answers must be a list`];
  if (q.answers.length < MIN_ANSWERS || q.answers.length > MAX_ANSWERS) {
    problems.push(`${label}: needs ${MIN_ANSWERS} to ${MAX_ANSWERS} answers, has ${q.answers.length}`);
  }
  const seen = new Set<string>();
  let total = 0;
  q.answers.forEach((a, i) => {
    if (!a.text?.trim()) problems.push(`${label}: answer ${i + 1} has no text`);
    if (!Number.isInteger(a.points) || a.points < 1) {
      problems.push(`${label}: "${a.text}" must have a whole number of points, 1 or more`);
    }
    const key = a.text?.trim().toLowerCase();
    if (seen.has(key)) problems.push(`${label}: "${a.text}" appears twice`);
    seen.add(key);
    if (i > 0 && a.points > q.answers[i - 1].points) {
      problems.push(`${label}: answers must be sorted from most to fewest points ("${a.text}" is out of order)`);
    }
    total += a.points;
  });
  if (total > 100) problems.push(`${label}: points add up to ${total}, but only 100 people were surveyed`);
  return problems;
}

export const QUESTION_BANK: Question[] = bank.questions;
