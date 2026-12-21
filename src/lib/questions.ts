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
  /** Set when the points are real survey results. Leave it out for estimates. See docs/QUESTIONS.md. */
  source?: "protoqa";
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

/** Extra standards for the built-in bank. Family questions only need the basic rules above. */
export const BANK_MIN_ANSWERS = 5;
export const BANK_MAX_TOP_POINTS = 60;
export const BANK_MIN_TOTAL = 85;
/** Real surveys have more one-off answers that don't make the board, so they total less. */
export const SURVEY_MIN_TOTAL = 70;

/** Lists the ways a valid question would still be dull to play. An empty list means it's good to go. */
export function findQualityProblems(q: Question): string[] {
  const problems: string[] = [];
  if (q.answers.length < BANK_MIN_ANSWERS) {
    problems.push(`${q.id}: the bank needs at least ${BANK_MIN_ANSWERS} answers, has ${q.answers.length}`);
  }
  const top = q.answers[0]?.points ?? 0;
  if (top > BANK_MAX_TOP_POINTS) {
    problems.push(`${q.id}: the top answer has ${top} points, so it's too obvious (${BANK_MAX_TOP_POINTS} at most)`);
  }
  const total = q.answers.reduce((sum, a) => sum + a.points, 0);
  const minTotal = q.source ? SURVEY_MIN_TOTAL : BANK_MIN_TOTAL;
  if (total < minTotal) {
    problems.push(`${q.id}: points add up to ${total}, so good answers are missing (${minTotal} at least)`);
  }
  return problems;
}

export const QUESTION_BANK = bank.questions as Question[];
