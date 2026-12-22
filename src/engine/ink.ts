// Turns the movement of a pen, a finger or a mouse into ink: a filled outline
// that is thin where the hand was fast and thick where it was slow.

/** Points on a sheet that is 1000 wide. Time in milliseconds, pressure from 0 to 1. */
export type InkPoint = { x: number; y: number; t: number; p?: number };
export type Stroke = readonly InkPoint[];

const near = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
const short = (value: number) => String(Math.round(value * 10) / 10);

/** Takes the tremble out of a line, and spreads its points evenly. */
function smooth(stroke: Stroke): (InkPoint & { speed: number })[] {
  const calm: (InkPoint & { speed: number })[] = [];
  for (const point of stroke) {
    const last = calm.at(-1);
    if (!last) {
      calm.push({ ...point, speed: 0 });
      continue;
    }
    const next = { ...point, x: last.x + (point.x - last.x) * 0.62, y: last.y + (point.y - last.y) * 0.62 };
    const way = near(last, next);
    if (way < 3) continue;
    const speed = way / Math.max(1, point.t - last.t);
    calm.push({ ...next, speed: last.speed * 0.7 + speed * 0.3 });
  }
  // The line ends where the pen was lifted, not where the smoothing got to.
  const end = stroke.at(-1);
  const last = calm.at(-1);
  if (end && last && near(end, last) > 1) calm.push({ ...end, speed: last.speed });
  return calm;
}

const dot = (x: number, y: number, r: number) => `M${short(x - r)} ${short(y)}A${short(r)} ${short(r)} 0 1 1 ${short(x + r)} ${short(y)}A${short(r)} ${short(r)} 0 1 1 ${short(x - r)} ${short(y)}Z`;

/** The outline of one stroke. A touch without a movement is a dot. */
export function outline(stroke: Stroke, thick = 11): string {
  const points = smooth(stroke);
  const [first] = points;
  if (!first) return "";
  if (points.length < 3) {
    const { x, y } = points.at(-1) ?? first;
    if (near(first, { x, y }) < thick) return dot(first.x, first.y, thick * 0.62);
  }
  const half = points.map((point, at) => {
    const press = point.p === undefined ? 1.12 - Math.min(0.62, point.speed * 0.16) : 0.45 + point.p;
    const edge = Math.min(at, points.length - 1 - at);
    return (thick / 2) * press * (edge < 4 ? 0.55 + 0.45 * (edge / 4) : 1);
  });
  const left: { x: number; y: number }[] = [];
  const right: { x: number; y: number }[] = [];
  points.forEach((point, at) => {
    const before = points[Math.max(0, at - 1)];
    const after = points[Math.min(points.length - 1, at + 1)];
    const way = near(before, after) || 1;
    const dx = ((after.y - before.y) / way) * half[at];
    const dy = ((after.x - before.x) / way) * half[at];
    left.push({ x: point.x + dx, y: point.y - dy });
    right.push({ x: point.x - dx, y: point.y + dy });
  });
  // Curves through the middles of the sides leave no corners.
  const run = (side: readonly { x: number; y: number }[]) =>
    side
      .slice(1)
      .map((point, at) => `Q${short(side[at].x)} ${short(side[at].y)} ${short((side[at].x + point.x) / 2)} ${short((side[at].y + point.y) / 2)}`)
      .join("");
  const back = right.toReversed();
  const end = points[points.length - 1];
  const last = half[half.length - 1];
  return `M${short(left[0].x)} ${short(left[0].y)}${run(left)}L${short(left[left.length - 1].x)} ${short(left[left.length - 1].y)}L${short(back[0].x)} ${short(back[0].y)}${run(back)}L${short(back[back.length - 1].x)} ${short(back[back.length - 1].y)}Z${dot(first.x, first.y, half[0])}${dot(end.x, end.y, last)}`;
}

/** A whole signature as one path. */
export const signaturePath = (strokes: readonly Stroke[], thick?: number): string => strokes.map((stroke) => outline(stroke, thick)).join("");
