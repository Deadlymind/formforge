// Texts on a page: which letters the fonts built into every PDF reader have,
// how wide they are, and where a line has to break.
import type { Align, Typeface } from "./model";

const beyondLatin = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";
/** Whether the standard fonts of PDF can write all of this. Others are painted, see paint.ts. */
export const isWestern = (text: string): boolean =>
  [...text].every((letter) => {
    const code = letter.codePointAt(0) ?? 0;
    return (code >= 32 && code <= 126) || (code >= 160 && code <= 255 && code !== 173) || beyondLatin.includes(letter);
  });

export const isRightToLeft = (text: string): boolean => {
  const letter = text.match(/[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]|\p{L}/u)?.[0];
  return !!letter && /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/.test(letter);
};

/** Whether most of these texts are read from the right. If there are no words in them, `otherwise` decides. */
export const readsFromRight = (texts: readonly string[], otherwise = false): boolean => {
  const words = texts.filter((one) => /\p{L}/u.test(one));
  return words.length ? words.filter(isRightToLeft).length * 2 > words.length : otherwise;
};

// The widths of Helvetica, in thousandths of its size, for the letters from
// space to tilde. Arial and its twins on every system share them.
const regular = "278278355556556889667191333333389584278333278278556556556556556556556556556556278278584584584556 1015 667667722722667611778722278500667556833722778667778722667611722667944667667611278278278469556333556556500556556278556556222222500222833556556556556333500278556500722500500500334260334584".replace(/ /g, "");
const heavy = "278333474556556889722238333333389584278333278278556556556556556556556556556556333333584584584611975722722722722667611778722278556722611833722778667778722667611722667944667667611333278333584556333556611556611556333611611278278556278889611611611611389556333611556778556556500389280389584";
function table(digits: string): number[] {
  const widths: number[] = [];
  // Every width has three digits, except the at sign of the regular font.
  for (let at = 0; at < digits.length; ) {
    const step = widths.length === 32 && digits.startsWith("1015", at) ? 4 : 3;
    widths.push(Number(digits.slice(at, at + step)));
    at += step;
  }
  return widths;
}
const widths = { regular: table(regular), heavy: table(heavy) };

export type Measure = (text: string, size: number, typeface?: Typeface, bold?: boolean) => number;
/** Measures without a font or a canvas. Exact for Helvetica and Courier, close for the rest. */
export const measureText: Measure = (text, size, typeface = "Helvetica", bold = false) => {
  const list = bold ? widths.heavy : widths.regular;
  let sum = 0;
  for (const letter of text) {
    const code = letter.normalize("NFD").codePointAt(0) ?? 32;
    if (typeface === "Courier") sum += 600;
    else if (code >= 32 && code < 127) sum += list[code - 32] * (typeface === "Times" ? 0.9 : 1);
    else if (/[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uff60]/.test(letter)) sum += 1000;
    else sum += letter === "…" || letter === "—" ? 1000 : 556;
  }
  return (sum * size) / 1000;
};

const clusters = typeof Intl.Segmenter === "function" ? new Intl.Segmenter() : null;
/** Letters together with the marks that stand on them. */
const lettersOf = (text: string): string[] => (clusters ? Array.from(clusters.segment(text), (one) => one.segment) : [...text]);
/** Pieces a line may break between: words, and every letter of scripts without spaces. */
const pieces = (line: string): string[] => line.match(/[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef]|\s+|[^\s\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef]+/g) ?? [];

/** Breaks a text into lines no wider than `width`. Its own line breaks stay. */
export function wrap(text: string, width: number, measure: (text: string) => number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.replace(/\r\n?/g, "\n").split("\n")) {
    let line = "";
    for (const piece of pieces(paragraph)) {
      if (measure((line + piece).trimEnd()) <= width) {
        line += piece;
        continue;
      }
      if (line.trim()) lines.push(line.trimEnd());
      line = piece.trimStart();
      // A single word that is too long, such as an address, is cut.
      for (let letters = lettersOf(line); measure(line) > width && letters.length > 1; letters = lettersOf(line)) {
        let fits = 1;
        while (fits < letters.length && measure(letters.slice(0, fits + 1).join("")) <= width) fits += 1;
        lines.push(letters.slice(0, fits).join(""));
        line = letters.slice(fits).join("");
      }
    }
    lines.push(line.trimEnd());
  }
  return lines;
}

/** Distance from one line of text to the next, as a multiple of its size. */
export const leading = 1.25;

/** What a box has for text, in points and without its border. */
export type Room = { width: number; height: number; multiline?: boolean; /** One letter in each of so many boxes. */ cells?: number };
export type Fit = { size: number; lines: string[]; cells?: number; /** False when some of it would be cut off, however small it is written. */ whole: boolean };

/** Nobody can read smaller letters than these on paper. */
export const least = 4;
/** A box that leaves the size open gets letters up to this one, or lines of the usual size. */
const [largest, usual] = [24, 12];

/** The room for text inside a box with a border that is `border` points wide. */
export const roomIn = (width: number, height: number, border: number, more: Pick<Room, "multiline" | "cells"> = {}): Room => {
  const edge = border + (more.cells ? 0 : 2);
  return { width: Math.max(1, width - 2 * edge), height: Math.max(1, height - 2 * (more.multiline ? edge : border)), ...more };
};

/**
 * How a text goes into a box so that nothing of it is cut off: in letters of the
 * wanted size, or in the largest smaller ones that fit. A size of 0 leaves it to
 * the box. The page and the PDF both ask here, so that they always agree.
 */
export function settle(text: string, wanted: number, { width, height, multiline, cells: boxes }: Room, measure: (text: string, size: number) => number): Fit {
  const smallest = wanted ? Math.min(wanted, least) : least;
  if (multiline) {
    const clean = text.replace(/\t/g, " ");
    // If no line had any room left at its end, the text would fill the box at this size.
    const full = Math.sqrt((width * height) / Math.max(0.01, (measure(clean.replace(/\s+/g, " "), 100) / 100) * leading));
    let size = Math.max(smallest, Math.min(wanted || usual, Math.ceil(full * 4.4) / 4));
    for (;;) {
      const lines = wrap(clean, width, (line) => measure(line, size));
      const whole = lines.length * leading * size <= height + 0.06 * size;
      if (whole || size <= smallest) return { size, lines, whole };
      size = Math.max(smallest, size - 0.25);
    }
  }
  const line = text.replace(/\s*[\r\n]+\s*|\t/g, " ");
  const letters = [...line];
  // An answer with more letters than there are boxes is written across all of them.
  const cells = boxes && letters.length <= boxes ? boxes : undefined;
  const widest = (cells ? Math.max(0, ...letters.map((letter) => measure(letter, 100))) : measure(line, 100)) / 100;
  const space = cells ? Math.max(1, width / cells - 1) : width;
  // Letters with accents and tails stand around the middle of the box. Other scripts are taller.
  const tall = isWestern(line) ? 1.15 : 1.4;
  const open = Math.min(largest, height * 0.72, cells ? (width / cells) * 1.1 : largest);
  const size = Math.min(wanted || open, height / tall, widest ? space / widest : largest * 2);
  return { size: Math.max(smallest, size), lines: [line], cells, whole: size > smallest - 0.01 };
}

export type PaintJob = { lines: string[]; size: number; width: number; height: number; color: string; typeface: Typeface; bold?: boolean; slanted?: boolean; align: Align; /** One letter in each of so many boxes. */ cells?: number; middle?: boolean };
/** Draws text as a picture with transparent paper, exactly `width` by `height` points large. */
export type Painter = (job: PaintJob) => Promise<Uint8Array>;
/** What the engine needs from the outside to write letters that PDF readers have no font for. */
export type Pen = { measure: Measure; paint: Painter };

export const plainPen: Pen = {
  measure: measureText,
  paint: () => Promise.reject(new Error("These letters can only be painted in a browser.")),
};
