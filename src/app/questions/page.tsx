import type { Metadata } from "next";
import { QuestionEditorLoader } from "./QuestionEditorLoader";

export const metadata: Metadata = { title: "Family questions · Holiday Face-Off" };

export default function QuestionsPage() {
  return <QuestionEditorLoader />;
}
