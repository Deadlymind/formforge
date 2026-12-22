// The sample of this site: a claim for a lost umbrella, with everything a form
// on paper can have. It exists as a drawing, and becomes a PDF or a scan.
import { type Drawing, mirrored, type Print } from "./drawing";
import type { Measure } from "./text";

export type ClaimWords = Record<"title" | "number" | "name" | "email" | "place" | "day" | "look" | "black" | "plain" | "broken" | "rain" | "yes" | "no" | "story" | "signature" | "date", string>;

export function claim(words: ClaimWords, measure: Measure, rtl = false): Drawing {
  const width = 595;
  const height = 420;
  const prints: Print[] = [];
  const bars: Drawing["bars"] = [];
  const boxes: Drawing["boxes"] = [];
  const rounds: Drawing["rounds"] = [];
  const left = 30;
  const right = width - 30;
  const say = (text: string, x: number, y: number, w: number, size: number, bold = false) => prints.push({ text, x, y, w, size, bold });
  /** Text in one line, made smaller if a language needs more room. */
  const fit = (text: string, x: number, y: number, w: number, size: number, bold = false) => say(text, x, y, w, Math.max(5, Math.min(size, Math.floor(((size * w) / Math.max(1, measure(text, size, "Helvetica", bold))) * 10) / 10)), bold);
  const across = (y: number, from = left, to = right, h = 0.9) => bars.push({ x: from, y: y - h / 2, w: to - from, h });
  const upright = (x: number, from: number, to: number, w = 0.9) => bars.push({ x: x - w / 2, y: from, w, h: to - from });

  // The frame, and the rows of cells with their captions inside.
  const rows = [30, 80, 118, 156, 196];
  for (const y of rows) across(y, left, right, y === rows[0] ? 1.8 : 0.9);
  upright(left, rows[0], 390, 1.8);
  upright(right, rows[0], 390, 1.8);
  across(390, left, right, 1.8);
  fit(words.title, left + 12, 42, 350, 23, true);
  upright(410, rows[0], rows[1]);
  fit(words.number, 416, 34, 140, 7.5);
  for (let at = 0; at < 6; at += 1) boxes.push({ x: 418 + at * 22, y: 50, w: 22, h: 22 });
  upright(310, rows[1], rows[2]);
  fit(words.name, left + 6, 84, 268, 7.5);
  fit(words.email, 316, 84, 242, 7.5);
  upright(410, rows[2], rows[3]);
  fit(words.place, left + 6, 122, 366, 7.5);
  fit(words.day, 416, 122, 142, 7.5);

  const middle = (rows[3] + rows[4]) / 2;
  upright(376, rows[3], rows[4]);
  const choice = (list: { x: number; y: number; w: number; h: number }[], texts: readonly string[], question: string, from: number, to: number) => {
    const size = 9.5;
    const room = to - from;
    const wish = measure(question, size, "Helvetica", true) + 14 + texts.reduce((sum, text) => sum + measure(text, size) + 33, 0) - 14;
    const scale = Math.min(1, room / wish);
    const letter = Math.floor(size * scale * 10) / 10;
    say(question, from, middle - letter * 0.62, measure(question, letter, "Helvetica", true) + 1, letter, true);
    let x = from + measure(question, letter, "Helvetica", true) + 14 * scale;
    for (const text of texts) {
      list.push({ x, y: middle - 5.5, w: 11, h: 11 });
      say(text, x + 11 + 5 * scale, middle - letter * 0.62, measure(text, letter) + 1, letter);
      x += 11 + measure(text, letter) + 19 * scale;
    }
  };
  choice(boxes, [words.black, words.plain, words.broken], words.look, left + 8, 368);
  choice(rounds, [words.yes, words.no], words.rain, 384, right - 6);

  fit(words.story, left + 8, 207, 500, 9.5, true);
  for (let at = 0; at < 4; at += 1) across(240 + at * 23, left + 8, right - 8, 0.7);
  across(368, left + 8, 330, 0.7);
  across(368, 360, right - 8, 0.7);
  fit(words.signature, left + 8, 372, 280, 7.5);
  fit(words.date, 360, 372, 190, 7.5);
  const drawing = { width, height, prints, bars, boxes, rounds };
  return rtl ? mirrored(drawing) : drawing;
}
