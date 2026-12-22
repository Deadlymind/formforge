// A PDF form that is being filled in: what it asks for, and the answers so far.
import type { PDFDocumentProxy } from "pdfjs-dist";
import type { Answers, Signature } from "@/engine/fill";
import { display, type Geometry } from "@/engine/model";
import type { FormField } from "@/engine/read";
import { titleOf } from "@/engine/table";
import { openPages } from "@/lib/pdfjs";

export type Answering = { answers: Answers; signatures: Readonly<Record<string, Signature>> };
export const nothing: Answering = { answers: {}, signatures: {} };

/** The parts of a field that the page needs. The PDF objects behind it stay out of sight. */
export type Question = Omit<FormField, "dict" | "ref" | "places"> & { title: string; places: { page: number; rect: FormField["places"][number]["rect"]; state?: string }[] };
export type OpenForm = { bytes: Uint8Array; doc: PDFDocumentProxy; pages: { width: number; height: number }[]; questions: Question[]; /** Whether some boxes would be worked out by scripts, which do not run here. */ scripted: boolean };

const shapes = (pages: readonly Geometry[]) => pages.map(display);
export async function openForm(bytes: Uint8Array): Promise<OpenForm> {
  const { inspect, loadPdf } = await import("@/engine/read");
  const { pages, fields } = inspect(await loadPdf(bytes));
  const doc = await openPages(bytes);
  return { bytes, doc, pages: shapes(pages), questions: questionsOf(fields), scripted: fields.some((field) => field.scripted && field.kind === "Text") };
}

function questionsOf(fields: readonly FormField[]): Question[] {
  return fields
    .filter((field) => field.kind !== "Button")
    .map(({ dict: _dict, ref: _ref, places, ...field }) => ({ ...field, title: titleOf(field), places: places.filter((place) => !place.hidden).map(({ page, rect, state }) => ({ page, rect, state })) }))
    .filter((field) => field.places.length > 0);
}

export const answerTo = (question: Question, { answers }: Answering): readonly string[] => answers[question.name] ?? question.value;
export const isAnswered = (question: Question, answering: Answering): boolean => (question.kind === "Signature" ? !!answering.signatures[question.name] : answerTo(question, answering).some((one) => one.trim() !== ""));
/** Whether there is anything to do at a field. */
export const isOpen = (question: Question): boolean => !question.readOnly;
export const isMissing = (question: Question, answering: Answering): boolean => question.required && isOpen(question) && !isAnswered(question, answering);

/** The mark that finds a field on the page and in the list. "No. 1" and "No 1" may stand on the same form, so nothing is left out. */
export const idOf = (question: Question, place = 0): string => `field-${question.name.replace(/[^\p{L}\p{N}-]/gu, (letter) => `_${letter.codePointAt(0)?.toString(36)}_`)}-${place}`;
