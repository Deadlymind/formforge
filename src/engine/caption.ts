// The words beside a field on a page that has none: its name above a box, and
// what a button stands for next to it. They are printed texts that go wherever
// their field goes.
import { type Control, display, type Geometry, isTick, plain, type Rect, toPercent, toPoints } from "./model";
import { isRightToLeft, leading, type Measure, wrap } from "./text";

const size = 10;
/** Room between the words and their field, between two fields, and at the edge of the page. */
const gap = 3;
const apart = 8;
const edge = 14;

export function captions(controls: readonly Control[], pages: readonly Geometry[], measure: Measure): Control[] {
  const wanted = controls.filter((one) => one.caption);
  if (!wanted.length) return [];
  const boxes = new Map(controls.map((one) => [one.id, toPoints(one, pages[one.page])]));
  const boxOf = (one: Control) => boxes.get(one.id) as Rect;
  const made: Control[] = [];

  /** How far words may run in their own direction until the next field in the row. The fields they speak for are no obstacle. */
  const roomFrom = (of: readonly Control[], start: number, back: boolean): number => {
    const [first] = of;
    const box = boxOf(first);
    const { width } = display(pages[first.page]);
    const row = controls.filter((one) => !of.includes(one) && one.page === first.page && one.kind !== "Label").map(boxOf).filter((one) => one.y < box.y + box.h && one.y + one.h > box.y);
    const ends = back ? row.map((one) => one.x + one.w + apart).filter((end) => end <= start) : row.map((one) => one.x - apart).filter((end) => end >= start);
    return back ? start - Math.max(Math.min(edge, start), ...ends) : Math.min(Math.max(width - edge, start), ...ends) - start;
  };
  const print = (of: Control, text: string, bold: boolean, room: number, place: (w: number, h: number) => { x: number; y: number }) => {
    const width = (line: string) => measure(line, size, "Helvetica", bold);
    const w = Math.max(24, Math.min(room, width(text) + 1));
    const h = wrap(text, w + 0.5, width).length * leading * size;
    made.push({ ...plain, ...toPercent({ ...place(w, h), w, h }, pages[of.page]), id: of.id, page: of.page, kind: "Label", name: "", value: text, outline: false, font: size, bold, align: isRightToLeft(text) ? "right" : "left" });
  };
  const above = (of: readonly Control[], box: Rect, text: string) => {
    if (!text) return;
    const back = isRightToLeft(text);
    const start = back ? box.x + box.w : box.x;
    print(of[0], text, true, Math.max(box.w, roomFrom(of, start, back)), (w, h) => {
      const y = box.y - gap - h;
      return { x: back ? start - w : start, y: y < 2 ? box.y + box.h + gap : y };
    });
  };
  const beside = (of: Control, text: string) => {
    if (!text) return;
    const box = boxOf(of);
    const back = isRightToLeft(text);
    const start = back ? box.x - 2 * gap : box.x + box.w + 2 * gap;
    print(of, text, false, roomFrom([of], start, back), (w) => ({ x: back ? start - w : start, y: box.y + box.h / 2 - (leading * size) / 2 }));
  };

  const asked = new Set<string>();
  for (const one of wanted) {
    const name = one.name.trim();
    const title = one.required && name ? `${name} *` : name;
    if (!isTick(one)) above([one], boxOf(one), title);
    else if (one.kind === "Checkbox") beside(one, title);
    else {
      beside(one, one.choices.trim());
      const key = `${one.page} ${name}`;
      if (asked.has(key)) continue;
      asked.add(key);
      // The question stands over all of its answers.
      const group = wanted.filter((other) => other.kind === "Radio" && other.page === one.page && other.name.trim() === name).sort((a, b) => a.y - b.y);
      const all = group.map(boxOf);
      const x = Math.min(...all.map((box) => box.x));
      above(group, { ...all[0], x, w: Math.max(...all.map((box) => box.x + box.w)) - x }, title);
    }
  }
  return made;
}
