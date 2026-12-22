import { expect, it } from "vitest";
import { inkFrame, inkIn, outline, signaturePath } from "./ink";

const line = (points: number, step: number, time: number) => Array.from({ length: points }, (_, at) => ({ x: 100 + at * step, y: 100, t: at * time }));
/** How high the outline is in the middle of a level stroke. */
const thickness = (path: string) => {
  const heights = [...path.matchAll(/Q[\d.-]+ ([\d.-]+)/g)].map((found) => Number(found[1]));
  return Math.max(...heights) - Math.min(...heights);
};

it("draws fast strokes thinner than slow ones", () => {
  expect(thickness(outline(line(40, 10, 40)))).toBeGreaterThan(thickness(outline(line(40, 10, 2))) * 1.3);
});

it("draws a dot for a touch, and nothing for nothing", () => {
  expect(outline([{ x: 10, y: 10, t: 0 }])).toMatch(/^M.*A.*Z$/);
  expect(signaturePath([])).toBe("");
});

it("puts the ink into a box, and not the empty pad around it", () => {
  const box = { x: 50, y: 20, w: 200, h: 60 };
  const long = outline(line(90, 9, 8));
  const { x, y, scale } = inkIn(box, long);
  const frame = inkFrame(long);
  expect(frame.w * scale).toBeCloseTo(188, 1);
  expect(frame.x * scale + x).toBeCloseTo(56, 1);
  expect(frame.y * scale + y).toBeGreaterThanOrEqual(20);
  expect((frame.y + frame.h) * scale + y).toBeLessThanOrEqual(80);
  // A dot stays a small mark.
  expect(inkIn(box, outline([{ x: 10, y: 10, t: 0 }])).scale).toBeLessThan(0.3);
});
