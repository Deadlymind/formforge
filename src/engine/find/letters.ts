// Reads the words of a page from PDF.js. Typed blanks such as "Name: ______" and
// typed boxes such as "☐ Yes" are marks to write on, so they are told apart here.
import { measureText } from "../text";
import type { Box, Line, Word } from "./marks";

export type TextPiece = { str: string; transform: readonly number[]; width: number };
export type Letters = { words: Word[]; blanks: Line[]; ticks: Box[]; rounds: Box[] };

const marks = /(_{3,}|\.{6,}|…{2,}|[☐□▢❏❐❑❒⬜◻\uf0a8\uf06f\uf071\uf072]|[○◯⚪]|\[\s{0,3}\]|\(\s{1,4}\))/u;

export function readLetters(pieces: readonly TextPiece[], view: { transform: readonly number[] }): Letters {
  const found: Letters = { words: [], blanks: [], ticks: [], rounds: [] };
  const t = view.transform;
  for (const { str, transform: own, width } of pieces) {
    if (!str.trim() || width <= 0) continue;
    const m = [t[0] * own[0] + t[2] * own[1], t[1] * own[0] + t[3] * own[1], t[0] * own[2] + t[2] * own[3], t[1] * own[2] + t[3] * own[3], t[0] * own[4] + t[2] * own[5] + t[4], t[1] * own[4] + t[3] * own[5] + t[5]];
    const size = Math.hypot(m[2], m[3]);
    // Text up the side of the page is not a label for anything on it.
    if (size < 2 || Math.abs(m[1]) > 0.1 * Math.abs(m[0]) || m[0] < 0) continue;
    const whole = measureText(str, 1) || 1;
    let x = m[4];
    for (const part of str.split(marks)) {
      if (!part) continue;
      const w = (measureText(part, 1) / whole) * width;
      const start = x;
      x += w;
      const base = m[5];
      if (/^(?:_{3}|\.{6}|…{2})/.test(part)) found.blanks.push({ from: start, to: start + w, at: base + size * 0.1, thick: 0.5 });
      else if (marks.test(part)) {
        const side = Math.min(size * 0.82, 20);
        const round = /[○◯⚪(]/.test(part);
        (round ? found.rounds : found.ticks).push({ x: start + (w - side) / 2, y: base - side * 0.92, w: side, h: side });
      } else if (part.trim()) {
        const lead = (measureText(part.match(/^\s*/)?.[0] ?? "", 1) / whole) * width;
        const tail = (measureText(part.match(/\s*$/)?.[0] ?? "", 1) / whole) * width;
        // From the top of a capital to the line it stands on.
        found.words.push({ text: part.trim(), x: start + lead, y: base - size * 0.72, w: w - lead - tail, h: size * 0.72 });
      }
    }
  }
  return found;
}
