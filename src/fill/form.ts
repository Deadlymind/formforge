// A PDF form that is being filled in: what it asks for, and the answers so far.
import type { PDFDocumentProxy } from "pdfjs-dist";
import type { Answers, Signature } from "@/engine/fill";
import { display, type Geometry, type Rect } from "@/engine/model";
import { browserPen } from "@/engine/paint";
import type { FormField } from "@/engine/read";
import { titleOf } from "@/engine/table";
import { type Fit, roomIn, settle } from "@/engine/text";
import { openPages } from "@/lib/pdfjs";

export type Answering = { answers: Answers; signatures: Readonly<Record<string, Signature>> };
export const nothing: Answering = { answers: {}, signatures: {} };

/** One of the places of a field, with its size and its border in points. */
export type Spot = { page: number; rect: Rect; state?: string; width: number; height: number; border: number };
/** The parts of a field that the page needs. The PDF objects behind it stay out of sight. */
export type Question = Omit<FormField, "dict" | "ref" | "places" | "unlisted"> & { title: string; places: Spot[] };
export type OpenForm = { bytes: Uint8Array; doc: PDFDocumentProxy; pages: { width: number; height: number }[]; questions: Question[]; /** Whether some boxes would be worked out by scripts, which do not run here. */ scripted: boolean };

export async function openForm(bytes: Uint8Array): Promise<OpenForm> {
  const { inspect, loadPdf } = await import("@/engine/read");
  const { pages, fields } = inspect(await loadPdf(bytes));
  const doc = await openPages(bytes);
  return { bytes, doc, pages: pages.map(display), questions: questionsOf(fields, pages), scripted: fields.some((field) => field.scripted && field.kind === "Text") };
}

function questionsOf(fields: readonly FormField[], pages: readonly Geometry[]): Question[] {
  return fields
    .filter((field) => field.kind !== "Button")
    .map(({ dict: _dict, ref: _ref, unlisted: _unlisted, places, ...field }) => ({
      ...field,
      title: titleOf(field),
      places: places
        .filter((place) => !place.hidden)
        .map(({ page, rect, state, border }): Spot => {
          const { width, height } = display(pages[page]);
          return { page, rect, state, border, width: (rect.w * width) / 100, height: (rect.h * height) / 100 };
        }),
    }))
    .filter((field) => field.places.length > 0);
}

export const answerTo = (question: Question, { answers }: Answering): readonly string[] => answers[question.key] ?? question.value;
export const isAnswered = (question: Question, answering: Answering): boolean => (question.kind === "Signature" ? !!answering.signatures[question.key] : answerTo(question, answering).some((one) => one.trim() !== ""));
/** The answer in the words that will stand on the page. A list may hold codes behind its words. */
export const wordsIn = (question: Question, answering: Answering): string => {
  const [value = ""] = answerTo(question, answering);
  return question.options.find((one) => one.value === value)?.label ?? value;
};
const fits = new WeakMap<Spot, { text: string; fit: Fit }>();
/** How large an answer is written into its box. The saved PDF does the same, so both look alike. */
export function fitOf(question: Question, place: number, answering: Answering): Fit | undefined {
  const { kind, size, typeface, comb, limit, secret } = question;
  if (kind !== "Text" && kind !== "Paragraph" && kind !== "Dropdown") return undefined;
  const spot = question.places[place];
  const words = wordsIn(question, answering).normalize("NFC");
  const text = secret ? "*".repeat(words.length) : words;
  const before = fits.get(spot);
  if (before?.text === text) return before.fit;
  const room = roomIn(spot.width, spot.height, spot.border, { multiline: kind === "Paragraph", cells: comb ? limit : undefined });
  const fit = settle(text, size, room, (part, points) => browserPen.measure(part, points, typeface));
  fits.set(spot, { text, fit });
  return fit;
}
/** Whether the end of an answer would be missing on paper, however small it is written. */
export const isCut = (question: Question, answering: Answering): boolean => isOpen(question) && question.places.some((_, at) => fitOf(question, at, answering)?.whole === false);

/** Whether there is anything to do at a field. */
export const isOpen = (question: Question): boolean => !question.readOnly;
export const isMissing = (question: Question, answering: Answering): boolean => question.required && isOpen(question) && !isAnswered(question, answering);

/** The mark that finds a field on the page and in the list. "No. 1" and "No 1" may stand on the same form, so nothing is left out. */
export const idOf = (question: Question, place = 0): string => `field-${question.key.replace(/[^\p{L}\p{N}-]/gu, (letter) => `_${letter.codePointAt(0)?.toString(36)}_`)}-${place}`;
