// What the search for fields works with: the lines, boxes and words of a page,
// in points from its upper left corner. They come from the drawing commands of
// a PDF (strokes.ts) or from the pixels of a scan (pixels.ts).

export type Box = { x: number; y: number; w: number; h: number };
/** A level or upright line. `at` is its height or its distance from the left. */
export type Line = { from: number; to: number; at: number; thick: number };
/** A piece of printed text. A scan without a text layer gives words with no text. */
export type Word = Box & { text: string };
export type Marks = {
  width: number;
  height: number;
  across: Line[];
  down: Line[];
  /** Small squares and circles that stand by themselves. */
  ticks: Box[];
  rounds: Box[];
  /** Boxes that are only a lighter patch, without a line around them. */
  patches: Box[];
};

export const noMarks = (width: number, height: number): Marks => ({ width, height, across: [], down: [], ticks: [], rounds: [], patches: [] });

export const inside = (inner: Box, outer: Box, slack = 0) => inner.x >= outer.x - slack && inner.y >= outer.y - slack && inner.x + inner.w <= outer.x + outer.w + slack && inner.y + inner.h <= outer.y + outer.h + slack;
/** The share of the smaller box that the two have in common. */
export function shared(a: Box, b: Box): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w <= 0 || h <= 0 ? 0 : (w * h) / Math.max(0.001, Math.min(a.w * a.h, b.w * b.h));
}
/** How much two stretches have in common, compared with the shorter one. */
export const along = (a0: number, a1: number, b0: number, b1: number) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0)) / Math.max(0.001, Math.min(a1 - a0, b1 - b0));

/** Joins pieces of the same line, such as dashes or the borders of neighbouring cells. */
export function joinLines(lines: readonly Line[], gap = 2.5, apart = 1.2): Line[] {
  const joined: Line[] = [];
  for (const line of [...lines].sort((a, b) => a.at - b.at || a.from - b.from)) {
    // They come in order, so only the last few can be part of the same line.
    let at = joined.length - 1;
    while (at >= 0 && line.at - joined[at].at <= apart && (line.from > joined[at].to + gap || line.to < joined[at].from - gap)) at -= 1;
    const known = at >= 0 && line.at - joined[at].at <= apart ? joined[at] : undefined;
    if (known) {
      known.from = Math.min(known.from, line.from);
      known.to = Math.max(known.to, line.to);
      known.thick = Math.max(known.thick, line.thick);
    } else joined.push({ ...line });
  }
  return joined;
}
