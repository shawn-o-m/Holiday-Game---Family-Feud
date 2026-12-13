"use client";

// Family questions saved in this browser (localStorage), shared by the
// question editor and the host's lobby.
import { useMemo, useSyncExternalStore } from "react";
import { parseFamilyQuestions } from "./familyQuestions";
import type { Question } from "./questions";

const KEY = "hfo-family-questions";
const CHANGED = "hfo-family-changed";

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange); // another tab changed them
  window.addEventListener(CHANGED, onChange); // this tab changed them
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGED, onChange);
  };
}

export function saveFamilyQuestions(questions: Question[]) {
  localStorage.setItem(KEY, JSON.stringify(questions));
  window.dispatchEvent(new Event(CHANGED));
}

/** The saved questions. Anything unreadable is ignored rather than crashing the page. */
export function useFamilyQuestions(): Question[] {
  const raw = useSyncExternalStore(subscribe, () => localStorage.getItem(KEY) ?? "[]", () => "[]");
  return useMemo(() => {
    try {
      const parsed = parseFamilyQuestions(JSON.parse(raw));
      return parsed.ok ? parsed.data : [];
    } catch {
      return [];
    }
  }, [raw]);
}
