// Reads the lines and boxes of a page from the drawing commands of its PDF.
// PDF.js gives them as a list of numbered operations with their arguments.
import { type Box, inside, joinLines, type Line, type Marks } from "./marks";

type Matrix = readonly number[];
export type Commands = { fnArray: readonly number[]; argsArray: readonly unknown[] };
/** The numbers of the operations, from PDF.js. */
export type Codes = Readonly<Record<"save" | "restore" | "transform" | "setLineWidth" | "constructPath" | "setFillRGBColor" | "paintFormXObjectBegin" | "paintFormXObjectEnd" | "paintImageXObject" | "stroke" | "closeStroke" | "fill" | "eoFill" | "fillStroke" | "eoFillStroke" | "closeFillStroke" | "closeEOFillStroke", number>>;

const times = (a: Matrix, b: Matrix): Matrix => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
const lightness = (color: unknown): number => {
  if (typeof color !== "string" || !/^#[0-9a-f]{6}$/i.test(color)) return 0;
  const [r, g, b] = [1, 3, 5].map((at) => Number.parseInt(color.slice(at, at + 2), 16) / 255);
  return 0.3 * r + 0.59 * g + 0.11 * b;
};

type Point = { x: number; y: number };
type Trace = { points: Point[]; curves: number; closed: boolean };
/** Splits a path into its separate lines. The numbers mark the kind of each step. */
function tracesOf(data: ArrayLike<number>, m: Matrix): Trace[] {
  const traces: Trace[] = [];
  const point = (at: number): Point => ({ x: m[0] * data[at] + m[2] * data[at + 1] + m[4], y: m[1] * data[at] + m[3] * data[at + 1] + m[5] });
  let trace: Trace | undefined;
  for (let at = 0; at < data.length; ) {
    const step = data[at];
    if (step === 0) {
      trace = { points: [point(at + 1)], curves: 0, closed: false };
      traces.push(trace);
      at += 3;
    } else if (step === 1) {
      trace?.points.push(point(at + 1));
      at += 3;
    } else if (step === 2) {
      trace?.points.push(point(at + 5));
      if (trace) trace.curves += 1;
      at += 7;
    } else if (step === 3) {
      trace?.points.push(point(at + 3));
      if (trace) trace.curves += 1;
      at += 5;
    } else {
      if (trace) trace.closed = true;
      at += 1;
    }
  }
  return traces;
}

/** The coast of a map has more points than a function takes arguments. */
function hull(points: readonly Point[]): Box {
  let left = Number.POSITIVE_INFINITY;
  let top = Number.POSITIVE_INFINITY;
  let right = Number.NEGATIVE_INFINITY;
  let bottom = Number.NEGATIVE_INFINITY;
  for (const { x, y } of points) {
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }
  return { x: left, y: top, w: right - left, h: bottom - top };
}
/** Whether every corner of a path lies on a corner of its own hull. */
const isBox = (trace: Trace, box: Box) =>
  !trace.curves && trace.points.length >= 4 && trace.points.length <= 6 && trace.points.every((one) => Math.min(Math.abs(one.x - box.x), Math.abs(one.x - box.x - box.w)) < 0.8 && Math.min(Math.abs(one.y - box.y), Math.abs(one.y - box.y - box.h)) < 0.8);
export const isTickSize = (box: Box) => Math.min(box.w, box.h) >= 5.5 && Math.max(box.w, box.h) <= 24 && Math.abs(box.w - box.h) <= 0.3 * Math.max(box.w, box.h);

export type Drawing = { marks: Marks; /** How much of the page is covered by pictures, from 0 to 1. */ pictured: number };
export function readStrokes(commands: Commands, codes: Codes, view: { width: number; height: number; transform: Matrix }): Drawing {
  const { width, height } = view;
  const strokes = new Set([codes.stroke, codes.closeStroke, codes.fillStroke, codes.eoFillStroke, codes.closeFillStroke, codes.closeEOFillStroke]);
  const fills = new Set([codes.fill, codes.eoFill, codes.fillStroke, codes.eoFillStroke, codes.closeFillStroke, codes.closeEOFillStroke]);
  const across: Line[] = [];
  const down: Line[] = [];
  const ticks: Box[] = [];
  const rounds: Box[] = [];
  const patches: Box[] = [];
  const tints: Box[] = [];
  let pictured = 0;
  type State = { m: Matrix; thick: number; ground: number };
  let state: State = { m: view.transform, thick: 1, ground: 0 };
  const stack: State[] = [];

  const line = (a: Point, b: Point, thick: number) => {
    const flat = Math.abs(a.y - b.y);
    const wide = Math.abs(a.x - b.x);
    if (flat < 0.8 && wide > 4) across.push({ from: Math.min(a.x, b.x), to: Math.max(a.x, b.x), at: (a.y + b.y) / 2, thick });
    else if (wide < 0.8 && flat > 4) down.push({ from: Math.min(a.y, b.y), to: Math.max(a.y, b.y), at: (a.x + b.x) / 2, thick });
  };
  const frame = (box: Box, thick: number) => {
    const { x, y, w, h } = box;
    for (const at of [y, y + h]) across.push({ from: x, to: x + w, at, thick });
    for (const at of [x, x + w]) down.push({ from: y, to: y + h, at, thick });
  };

  commands.fnArray.forEach((code, index) => {
    const args = commands.argsArray[index] as readonly unknown[] | null;
    if (code === codes.save) stack.push(state);
    else if (code === codes.restore || code === codes.paintFormXObjectEnd) state = stack.pop() ?? state;
    else if (code === codes.paintFormXObjectBegin) {
      stack.push(state);
      const matrix = args?.[0];
      if (matrix) state = { ...state, m: times(state.m, Array.from(matrix as ArrayLike<number>)) };
    } else if (code === codes.transform && args) state = { ...state, m: times(state.m, args as Matrix) };
    else if (code === codes.setLineWidth && args) state = { ...state, thick: Number(args[0]) };
    else if (code === codes.setFillRGBColor && args) state = { ...state, ground: lightness(args[0]) };
    else if (code === codes.paintImageXObject) {
      const corner = (x: number, y: number) => ({ x: state.m[0] * x + state.m[2] * y + state.m[4], y: state.m[1] * x + state.m[3] * y + state.m[5] });
      const box = hull([corner(0, 0), corner(1, 1), corner(0, 1), corner(1, 0)]);
      pictured += (box.w * box.h) / (width * height);
    } else if (code === codes.constructPath && args) {
      const how = Number(args[0]);
      const data = (args[1] as readonly (ArrayLike<number> | null)[] | null)?.[0];
      if (!data || !(strokes.has(how) || fills.has(how))) return;
      const thick = Math.max(0.2, state.thick * Math.sqrt(Math.abs(state.m[0] * state.m[3] - state.m[1] * state.m[2])));
      for (const trace of tracesOf(data, state.m)) {
        const box = hull(trace.points);
        const page = box.w > width * 0.97 && box.h > height * 0.97;
        if (page || box.x > width || box.y > height || box.x + box.w < 0 || box.y + box.h < 0) continue;
        if (trace.curves) {
          // Four curves and nothing else: a circle. With straight parts: a box with round corners.
          if (isTickSize(box)) (trace.points.length <= trace.curves + 2 ? rounds : ticks).push(box);
          else if (trace.curves <= 8 && trace.points.length > trace.curves + 2 && box.w > 24 && box.h > 9) frame(box, thick);
          continue;
        }
        const rect = isBox(trace, box);
        if (strokes.has(how)) {
          if (rect && isTickSize(box)) ticks.push(box);
          else {
            const { points } = trace;
            points.slice(1).forEach((one, at) => line(points[at], one, thick));
            if ((trace.closed || how === codes.closeStroke) && points.length > 2) line(points[points.length - 1], points[0], thick);
          }
        } else if (rect) {
          // Many programs draw their lines as very thin boxes.
          if (box.h <= 2.6 && box.w > 4) across.push({ from: box.x, to: box.x + box.w, at: box.y + box.h / 2, thick: box.h });
          else if (box.w <= 2.6 && box.h > 4) down.push({ from: box.y, to: box.y + box.h, at: box.x + box.w / 2, thick: box.w });
          else {
            // White on white is only a cleared background. A field shows because its ground differs.
            const tinted = state.ground < 0.985;
            const visible = tinted || tints.some((one) => inside(box, one, 1));
            if (tinted && state.ground > 0.4) tints.push(box);
            if (state.ground < 0.78 || !visible) continue;
            if (isTickSize(box)) ticks.push(box);
            else if (box.w > 24 && box.h > 9 && box.h < height * 0.4) patches.push(box);
          }
        }
      }
    }
  });
  return { marks: { width, height, across: joinLines(across), down: joinLines(down), ticks, rounds, patches }, pictured: Math.min(1, pictured) };
}
