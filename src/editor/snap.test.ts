import { describe, expect, it } from "vitest";
import { around, moved, sized, spanned } from "./snap";

const page = { width: 600, height: 800 };
const box = { x: 100, y: 100, w: 200, h: 26 };
const other = { x: 90, y: 300, w: 150, h: 26 };

describe("moving fields", () => {
  it("lines them up with their neighbours when they come close", () => {
    const near = moved(box, -7, 50, page, [other], 5);
    expect(near.dx).toBe(-10);
    expect(near.guides.x).toBe(90);
    expect(near.dy).toBe(50);
    expect(near.guides.y).toBeUndefined();
    // Holding Alt means no reach at all.
    expect(moved(box, -7, 50, page, [other], 0)).toMatchObject({ dx: -7, dy: 50, guides: {} });
  });
  it("never lets go of the page", () => {
    const far = moved(box, 5000, -5000, page, [], 5);
    expect(box.x + far.dx + box.w).toBe(600);
    expect(box.y + far.dy).toBe(0);
    // A neighbour beyond the edge pulls nothing off the page either.
    expect(moved({ x: 390, y: 0, w: 200, h: 20 }, 9, 0, page, [{ x: 602, y: 50, w: 10, h: 10 }], 5)).toMatchObject({ dx: 10, guides: { x: undefined } });
  });
});

describe("pulling at an edge", () => {
  it("moves only the edges that were taken", () => {
    expect(sized(box, "e", 30, 99, page, [], 5).rect).toEqual({ ...box, w: 230 });
    expect(sized(box, "nw", -10, -20, page, [], 5).rect).toEqual({ x: 90, y: 80, w: 210, h: 46 });
    expect(sized(box, "e", -58, 0, page, [other], 5)).toEqual({ rect: { ...box, w: 140 }, guides: { x: 240 } });
  });
  it("stops at the smallest size and at the edge of the page", () => {
    expect(sized(box, "w", 900, 0, page, [], 5).rect).toEqual({ x: 294, y: 100, w: 6, h: 26 });
    expect(sized(box, "se", 900, 9000, page, [], 5).rect).toEqual({ x: 100, y: 100, w: 500, h: 700 });
  });
  it("keeps boxes to tick square", () => {
    const tick = { x: 580, y: 100, w: 12, h: 12 };
    expect(sized(tick, "se", 50, 0, page, [], 5, true).rect).toEqual({ x: 580, y: 100, w: 20, h: 20 });
    expect(sized(tick, "nw", -8, -2, page, [], 5, true).rect).toEqual({ x: 572, y: 92, w: 20, h: 20 });
  });
});

it("measures boxes that were drawn backwards, and several at once", () => {
  expect(spanned({ x: 50, y: 60 }, { x: 10, y: 20 })).toEqual({ x: 10, y: 20, w: 40, h: 40 });
  expect(around([box, other])).toEqual({ x: 90, y: 100, w: 210, h: 226 });
});
