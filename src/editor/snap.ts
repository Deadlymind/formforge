// Fields jump into line with their neighbours when they come close. Everything
// here is in points from the upper left corner of the page.
import { clamp, type Rect, smallest } from "../engine/model";

export type Size = { width: number; height: number };
/** Where a line is drawn to show what a field has lined up with. */
export type Guides = { x?: number; y?: number };
/** The edges that follow the pointer, such as "se" for the lower right corner. */
export type Handle = "n" | "ne" | "e" | "se" | "s" | "sw" | "w" | "nw";
export const handles: readonly Handle[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];

function nearest(edges: readonly number[], lines: readonly number[], reach: number): { shift: number; line: number } | undefined {
  let best: { shift: number; line: number } | undefined;
  for (const edge of edges) for (const line of lines) if (Math.abs(line - edge) <= reach && (!best || Math.abs(line - edge) < Math.abs(best.shift))) best = { shift: line - edge, line };
  return best;
}
const uprights = (others: readonly Rect[]) => others.flatMap((one) => [one.x, one.x + one.w]);
const levels = (others: readonly Rect[]) => others.flatMap((one) => [one.y, one.y + one.h]);

/** The smallest box around several others. */
export function around(rects: readonly Rect[]): Rect {
  const x = Math.min(...rects.map((one) => one.x));
  const y = Math.min(...rects.map((one) => one.y));
  return { x, y, w: Math.max(...rects.map((one) => one.x + one.w)) - x, h: Math.max(...rects.map((one) => one.y + one.h)) - y };
}

/** Moves a box, keeps it on the page and lines it up. `reach` is 0 while someone holds Alt. */
export function moved(box: Rect, dx: number, dy: number, page: Size, others: readonly Rect[], reach: number): { dx: number; dy: number; guides: Guides } {
  const x = nearest([box.x + dx, box.x + dx + box.w, box.x + dx + box.w / 2], [...uprights(others), ...others.map((one) => one.x + one.w / 2)], reach);
  const y = nearest([box.y + dy, box.y + dy + box.h], levels(others), reach);
  const wish = { x: dx + (x?.shift ?? 0), y: dy + (y?.shift ?? 0) };
  const real = { x: clamp(wish.x, -box.x, page.width - box.w - box.x), y: clamp(wish.y, -box.y, page.height - box.h - box.y) };
  return { dx: real.x, dy: real.y, guides: { x: x && real.x === wish.x ? x.line : undefined, y: y && real.y === wish.y ? y.line : undefined } };
}

/** Pulls some edges of a box. The others stay where they are. */
export function sized(box: Rect, handle: Handle, dx: number, dy: number, page: Size, others: readonly Rect[], reach: number, square = false): { rect: Rect; guides: Guides } {
  let left = box.x;
  let right = box.x + box.w;
  let top = box.y;
  let bottom = box.y + box.h;
  const guides: Guides = {};
  const pull = (edge: number, lines: readonly number[], axis: "x" | "y") => {
    const hit = nearest([edge], lines, reach);
    if (hit) guides[axis] = hit.line;
    return hit ? hit.line : edge;
  };
  if (handle.includes("w")) left = clamp(pull(left + dx, uprights(others), "x"), 0, right - smallest);
  if (handle.includes("e")) right = clamp(pull(right + dx, uprights(others), "x"), left + smallest, page.width);
  if (handle.includes("n")) top = clamp(pull(top + dy, levels(others), "y"), 0, bottom - smallest);
  if (handle.includes("s")) bottom = clamp(pull(bottom + dy, levels(others), "y"), top + smallest, page.height);
  if (square) {
    // Boxes and round buttons keep their sides alike, and stay on the page.
    const side = Math.min(Math.max(right - left, bottom - top), handle.includes("w") ? right : page.width - left, handle.includes("n") ? bottom : page.height - top);
    if (handle.includes("w")) left = right - side;
    else right = left + side;
    if (handle.includes("n")) top = bottom - side;
    else bottom = top + side;
    return { rect: { x: left, y: top, w: side, h: side }, guides: {} };
  }
  return { rect: { x: left, y: top, w: right - left, h: bottom - top }, guides };
}

/** The box between two corners, whichever way it was drawn. */
export const spanned = (a: { x: number; y: number }, b: { x: number; y: number }): Rect => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) });
