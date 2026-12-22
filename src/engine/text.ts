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
      while (measure(line) > width && [...line].length > 1) {
        const letters = [...line];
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

export type PaintJob = { lines: string[]; size: number; width: number; height: number; color: string; typeface: Typeface; bold?: boolean; align: Align; /** One letter in each of so many boxes. */ cells?: number; middle?: boolean };
/** Draws text as a picture with transparent paper, exactly `width` by `height` points large. */
export type Painter = (job: PaintJob) => Promise<Uint8Array>;
/** What the engine needs from the outside to write letters that PDF readers have no font for. */
export type Pen = { measure: Measure; paint: Painter };

export const plainPen: Pen = {
  measure: measureText,
  paint: () => Promise.reject(new Error("These letters can only be painted in a browser.")),
};
