import { describe, expect, it } from "vitest";
import { type Control, type Geometry, newControl, toPoints } from "../engine/model";
import { type Around, copied } from "./make";

const upright: Geometry = { left: 0, bottom: 0, width: 595, height: 842, rotation: 0 };
const small: Geometry = { left: 0, bottom: 0, width: 420, height: 300, rotation: 0 };
const around = (controls: Control[], ...pages: Geometry[]): Around => ({ controls, reserved: [], pages, wordless: pages.map(() => false) });
const field = (id: number, kind: Control["kind"], name: string, page = 0): Control => ({ ...newControl(id, page, kind, upright, [], [], { name }), name });

describe("copied fields", () => {
  it("keep their size in another PDF, whatever page they came from", () => {
    const one = field(1, "Text", "Town", 4);
    const [made] = copied([one], around([], small), 0, [upright, upright, upright, upright, upright]);
    expect(made).toMatchObject({ page: 0, name: "Town" });
    expect(toPoints(made, small).w).toBeCloseTo(toPoints(one, upright).w);
    expect(toPoints(made, small).h).toBeCloseTo(toPoints(one, upright).h);
  });

  it("stay on the page and get names of their own", () => {
    const low = { ...field(1, "Text", "Town"), x: 60, y: 96.5 };
    const [made] = copied([low], around([low], upright));
    expect(made.name).toBe("Town 2");
    expect(made.id).toBe(2);
    expect(made.y + made.h).toBeLessThanOrEqual(100);
    expect(made.x + made.w).toBeLessThanOrEqual(100);
  });

  it("make another answer of one button, and another question of all of them", () => {
    const yes = { ...field(1, "Radio", "Coming?"), choices: "Yes" };
    const no = { ...field(2, "Radio", "Coming?"), choices: "No" };
    const here = around([yes, no], upright);
    expect(copied([yes], here).map((one) => [one.name, one.choices])).toEqual([["Coming?", "Choice 3"]]);
    expect(copied([yes, no], here).map((one) => [one.name, one.choices])).toEqual([
      ["Coming? 2", "Yes"],
      ["Coming? 2", "No"],
    ]);
    // Where nobody has asked this yet, one button keeps what it stands for.
    expect(copied([yes], around([], small), 0, [upright]).map((one) => [one.name, one.choices])).toEqual([["Coming?", "Yes"]]);
  });
});
