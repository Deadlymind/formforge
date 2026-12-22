import { describe, expect, it } from "vitest";
import { captions } from "./caption";
import { type Control, type Geometry, newControl, overlaps, toPercent, toPoints } from "./model";
import { measureText } from "./text";

const page: Geometry = { left: 0, bottom: 0, width: 600, height: 800, rotation: 0 };
type Given = Partial<Control> & Pick<Control, "kind"> & { at: [number, number, number, number] };
const made = (list: readonly Given[]): Control[] => list.map(({ at: [x, y, w, h], ...more }, index) => ({ ...newControl(index + 1, 0, more.kind, page, [], [], { name: `Field ${index + 1}` }), ...toPercent({ x, y, w, h }, page), caption: true, ...more }));
const words = (list: readonly Given[]) => captions(made(list), [page], measureText).map((one) => ({ text: one.value, bold: one.bold, align: one.align, ...toPoints(one, page) }));

describe("captions", () => {
  it("stand above boxes, start with them and do not touch them", () => {
    const [name] = words([{ kind: "Text", name: "Name of your ship", required: true, at: [60, 100, 200, 26] }]);
    expect(name.text).toBe("Name of your ship *");
    expect(name.x).toBeCloseTo(60);
    expect(name.y + name.h).toBeLessThan(100);
    expect(name.y).toBeGreaterThan(80);
  });

  it("run on beyond a narrow box, but not into the next one", () => {
    const long = "How many biscuits did you eat?";
    const [alone] = words([{ kind: "Text", name: long, at: [60, 100, 40, 26] }]);
    expect(alone.h).toBeCloseTo(12.5);
    const [first, second] = words([{ kind: "Text", name: long, at: [60, 100, 40, 26] }, { kind: "Text", name: "And why?", at: [140, 100, 40, 26] }]);
    expect(first.x + first.w).toBeLessThanOrEqual(140);
    expect(first.h).toBeGreaterThan(20);
    expect(overlaps(first, second)).toBe(false);
  });

  it("go below a box that touches the upper edge of the page", () => {
    const [name] = words([{ kind: "Text", at: [60, 4, 200, 26] }]);
    expect(name.y).toBeGreaterThan(30);
  });

  it("name every answer beside its button, and the question once above them", () => {
    const seasick = { kind: "Radio", name: "Are you seasick?" } as const;
    const all = words([
      { ...seasick, choices: "Only on land", at: [160, 200, 15, 15] },
      { ...seasick, choices: "Always", at: [60, 200, 15, 15] },
      { kind: "Checkbox", name: "I can swim", at: [60, 260, 15, 15] },
    ]);
    expect(all.map((one) => one.text)).toEqual(["Only on land", "Are you seasick?", "Always", "I can swim"]);
    const [land, question, always, swim] = all;
    expect(land.x).toBeCloseTo(181);
    expect(always.x + always.w).toBeLessThan(160);
    // The buttons themselves are no obstacle for the question over them.
    expect(question.x).toBeCloseTo(60);
    expect(question.h).toBeCloseTo(12.5);
    expect(question.y + question.h).toBeLessThan(200);
    expect([question.bold, swim.bold]).toEqual([true, false]);
  });

  it("stand on the other side when they are read from the right", () => {
    const [name, tick] = words([{ kind: "Text", name: "اسم السفينة", at: [300, 100, 200, 26] }, { kind: "Checkbox", name: "أستطيع السباحة", at: [485, 160, 15, 15] }]);
    expect([name.align, tick.align]).toEqual(["right", "right"]);
    expect(name.x + name.w).toBeCloseTo(500);
    expect(tick.x + tick.w).toBeCloseTo(479);
  });

  it("are left out where they are not wanted, or where there is nothing to say", () => {
    expect(words([{ kind: "Text", caption: false, at: [60, 100, 200, 26] }, { kind: "Text", name: "  ", at: [60, 200, 200, 26] }, { kind: "Radio", name: "", choices: "", at: [60, 300, 15, 15] }])).toEqual([]);
  });
});
