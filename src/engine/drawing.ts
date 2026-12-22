// A page before it is a PDF: printed texts, rules, boxes and circles, in points
// from the upper left corner. The samples of this site are drawn from these.
import { type Control, type Geometry, plain, type Rect, toPercent, type Typeface } from "./model";
import { leading, type Measure, wrap } from "./text";

export type Area = { x: number; y: number; w: number; h: number };
export type Print = { text: string; x: number; y: number; w: number; size: number; bold?: boolean; align?: Control["align"]; typeface?: Typeface };
export type Drawing = {
  width: number;
  height: number;
  /** `y` is the upper edge of the first line. */
  prints: Print[];
  /** Filled bars: thick for the frame of a form, thin between its parts. */
  bars: (Area & { faint?: boolean })[];
  boxes: Area[];
  rounds: Area[];
};

export const shapeOf = ({ width, height }: { width: number; height: number }): Geometry => ({ left: 0, bottom: 0, width, height, rotation: 0 });
/** How tall a text is when it is broken to a width. */
export const heightOf = (print: Omit<Print, "x" | "y">, measure: Measure): number => wrap(print.text, print.w + 0.5, (line) => measure(line, print.size, print.typeface, print.bold)).length * print.size * leading;

/** Printed texts as labels, which stay editable in the editor. */
export function labelsOf(prints: readonly Print[], page: { width: number; height: number }, measure: Measure, first = 1): Control[] {
  return prints
    .filter((print) => print.text.trim())
    .map((print, at) => ({
      ...plain,
      ...(toPercent({ x: print.x, y: print.y, w: print.w, h: Math.max(6, heightOf(print, measure)) }, shapeOf(page)) satisfies Rect),
      id: first + at,
      page: 0,
      kind: "Label" as const,
      name: "",
      value: print.text,
      outline: false,
      font: print.size,
      bold: print.bold,
      align: print.align ?? "left",
      typeface: print.typeface ?? "Helvetica",
    }));
}

/** Turns a page around for languages that are read from right to left. */
export function mirrored(drawing: Drawing): Drawing {
  const flip = <T extends { x: number; w: number }>(one: T): T => ({ ...one, x: drawing.width - one.x - one.w });
  const turn = { left: "right", right: "left", center: "center" } as const;
  return { ...drawing, prints: drawing.prints.map((one) => ({ ...flip(one), align: turn[one.align ?? "left"] })), bars: drawing.bars.map(flip), boxes: drawing.boxes.map(flip), rounds: drawing.rounds.map(flip) };
}
