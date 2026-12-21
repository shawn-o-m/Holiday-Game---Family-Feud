"use client";

// Write your own survey questions. They're saved in this browser, and can be
// exported to a file (to back them up, move them to another device, or add
// them to the game for good with a pull request).
import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import {
  exportFamilyFile,
  findFamilyProblems,
  MAX_ANSWER_LENGTH,
  MAX_FAMILY_QUESTIONS,
  MAX_PROMPT_LENGTH,
  nextFamilyId,
  parseFamilyQuestions,
} from "@/lib/familyQuestions";
import { saveFamilyQuestions, useFamilyQuestions } from "@/lib/familyStore";
import { MAX_ANSWERS, MIN_ANSWERS, type Question } from "@/lib/questions";

interface Draft {
  id: string | null;
  prompt: string;
  answers: { text: string; points: string }[];
}

const emptyDraft = (): Draft => ({
  id: null,
  prompt: "Name ",
  answers: Array.from({ length: 5 }, () => ({ text: "", points: "" })),
});

export function QuestionEditor() {
  const questions = useFamilyQuestions();
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [problems, setProblems] = useState<string[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const setAnswer = (i: number, field: "text" | "points", value: string) =>
    setDraft((d) => ({ ...d, answers: d.answers.map((a, j) => (j === i ? { ...a, [field]: value } : a)) }));

  const save = (e: FormEvent) => {
    e.preventDefault();
    const id = draft.id ?? nextFamilyId(questions);
    const question: Question = {
      id,
      prompt: draft.prompt.trim(),
      // Blank rows are skipped, and answers are sorted for you, most points first.
      answers: draft.answers
        .filter((a) => a.text.trim() || a.points.trim())
        .map((a) => ({ text: a.text.trim(), points: Number(a.points) }))
        .sort((a, b) => b.points - a.points),
    };
    const found = findFamilyProblems(question).map((p) => p.replace(`${id}: `, ""));
    if (questions.some((q) => q.id !== id && q.prompt.toLowerCase() === question.prompt.toLowerCase())) {
      found.push("You already have this question.");
    }
    setProblems(found);
    if (found.length) return;
    if (!draft.id && questions.length >= MAX_FAMILY_QUESTIONS) {
      return setProblems([`You can keep up to ${MAX_FAMILY_QUESTIONS} questions.`]);
    }
    saveFamilyQuestions(draft.id ? questions.map((q) => (q.id === id ? question : q)) : [...questions, question]);
    setDraft(emptyDraft());
    setMessage(`Saved "${question.prompt}".`);
  };

  const edit = (q: Question) => {
    setDraft({
      id: q.id,
      prompt: q.prompt,
      answers: q.answers.map((a) => ({ text: a.text, points: String(a.points) })),
    });
    setProblems([]);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const remove = (q: Question) => {
    if (!window.confirm(`Delete "${q.prompt}"?`)) return;
    saveFamilyQuestions(questions.filter((x) => x.id !== q.id));
  };

  const exportFile = () => {
    const url = URL.createObjectURL(new Blob([exportFamilyFile(questions)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "holiday-face-off-family-questions.json";
    link.click();
    URL.revokeObjectURL(url);
  };

  const importFile = async (file: File) => {
    try {
      const parsed = parseFamilyQuestions(JSON.parse(await file.text()));
      if (!parsed.ok) return setMessage(`Couldn't import: ${parsed.error}`);
      // Skip questions we already have, and give the rest fresh ids.
      const known = new Set(questions.map((q) => q.prompt.toLowerCase()));
      const merged = [...questions];
      for (const q of parsed.data) {
        if (known.has(q.prompt.toLowerCase()) || merged.length >= MAX_FAMILY_QUESTIONS) continue;
        merged.push({ ...q, id: nextFamilyId(merged) });
      }
      saveFamilyQuestions(merged);
      setMessage(`Imported ${merged.length - questions.length} question(s).`);
    } catch {
      setMessage("Couldn't import: that file isn't valid JSON.");
    }
  };

  const total = draft.answers.reduce((sum, a) => sum + (Number(a.points) || 0), 0);

  return (
    <main className="screen editor">
      <p className="eyebrow">Holiday Face-Off</p>
      <h1>Family questions</h1>
      <p className="hint">
        Write your own surveys! They&apos;re saved on <strong>this device</strong>. When you host from here, pick
        &quot;Family questions&quot; in the lobby.
      </p>

      <form className="editor-form" onSubmit={save}>
        <label>
          Question
          <input
            value={draft.prompt}
            maxLength={MAX_PROMPT_LENGTH}
            onChange={(e) => setDraft((d) => ({ ...d, prompt: e.target.value }))}
            placeholder="Name something Grandpa always says"
          />
        </label>
        <p className="hint">
          Answers ({MIN_ANSWERS} to {MAX_ANSWERS}). Points are how many of 100 people gave that answer, so they add up
          to 100 or less. ({total} so far)
        </p>
        <ol className="editor-answers">
          {draft.answers.map((a, i) => (
            <li key={i}>
              <input
                aria-label={`Answer ${i + 1}`}
                value={a.text}
                maxLength={MAX_ANSWER_LENGTH}
                placeholder={`Answer ${i + 1}`}
                onChange={(e) => setAnswer(i, "text", e.target.value)}
              />
              <input
                aria-label={`Points for answer ${i + 1}`}
                value={a.points}
                inputMode="numeric"
                placeholder="pts"
                onChange={(e) => setAnswer(i, "points", e.target.value.replace(/\D/g, ""))}
              />
            </li>
          ))}
        </ol>
        {draft.answers.length < MAX_ANSWERS && (
          <button
            type="button"
            className="button button-secondary small"
            onClick={() => setDraft((d) => ({ ...d, answers: [...d.answers, { text: "", points: "" }] }))}
          >
            + Add an answer
          </button>
        )}
        {problems.length > 0 && (
          <ul className="error editor-problems">
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        )}
        <div className="editor-actions">
          <button className="button" type="submit">
            {draft.id ? "Save changes" : "Save question"}
          </button>
          {draft.id && (
            <button type="button" className="button button-secondary" onClick={() => setDraft(emptyDraft())}>
              Cancel
            </button>
          )}
        </div>
        {message && <p className="hint">{message}</p>}
      </form>

      <section className="editor-list">
        <h2>
          Your questions ({questions.length}/{MAX_FAMILY_QUESTIONS})
        </h2>
        {questions.length === 0 && <p className="hint">None yet. Write your first one above!</p>}
        <ol>
          {questions.map((q) => (
            <li key={q.id}>
              <span>
                <strong>{q.prompt}</strong>
                <span className="hint"> · {q.answers.map((a) => a.text).join(", ")}</span>
              </span>
              <span className="editor-row-actions">
                <button className="button button-secondary small" onClick={() => edit(q)}>
                  Edit
                </button>
                <button className="button button-secondary small" onClick={() => remove(q)}>
                  Delete
                </button>
              </span>
            </li>
          ))}
        </ol>
        <div className="editor-actions">
          <button className="button button-secondary" onClick={exportFile} disabled={questions.length === 0}>
            ⬇ Export to a file
          </button>
          <button className="button button-secondary" onClick={() => fileInput.current?.click()}>
            ⬆ Import a file
          </button>
          <input
            ref={fileInput}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) importFile(file);
              e.target.value = "";
            }}
          />
        </div>
        <p className="hint">
          Tip: export to move questions to another device. To make favourites part of the game for everyone, add them to{" "}
          <code>src/data/questions.json</code> with a pull request (see <code>docs/QUESTIONS.md</code>).
        </p>
      </section>

      <p className="hint">
        <Link href="/host">Host a game →</Link>
      </p>
      <p className="hint">
        A few of the game&apos;s built-in questions use real survey results from{" "}
        <a href="https://github.com/iesl/protoqa-data">ProtoQA</a> (
        <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>), edited for the game.
      </p>
    </main>
  );
}
