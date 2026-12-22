import { describe, expect, it } from "vitest";
import { arrange, type Control, constrain, countFields, freePlace, type Geometry, insert, keyOf, newControl, numbered, overlaps, readingOrder, reorder, transfer, unique, validate } from "./model";

const page: Geometry = { left: 0, bottom: 0, width: 600, height: 800, rotation: 0 };
const make = (id: number, more: Partial<Control> = {}): Control => ({ ...newControl(id, 0, more.kind ?? "Text", page, [], [], { name: `Field ${id}` }), ...more });

describe("places", () => {
  it("keeps fields on the page and large enough to hit", () => {
    expect(constrain({ x: 95, y: -4, w: 20, h: 0.1 }, page)).toEqual({ x: 80, y: 0, w: 20, h: 0.75 });
    expect(constrain({ x: 0, y: 0, w: 400, h: 400 }, page)).toEqual({ x: 0, y: 0, w: 100, h: 100 });
  });

  it("keeps the size in points when a field goes to a turned page of another size", () => {
    const wide: Geometry = { ...page, width: 400, height: 1000, rotation: 90 };
    const moved = transfer(make(1, { x: 10, y: 10, w: 50, h: 5 }), 1, [page, wide]);
    // 300 by 40 points on a page that is seen 1000 by 400 points large.
    expect(moved).toMatchObject({ page: 1, w: 30, h: 10, x: 6, y: 20 });
  });

  it("finds a free place, and gives up politely on a full page", () => {
    const first = make(1);
    const place = freePlace({ w: 208, h: 26 }, 0, page, [first]);
    expect(overlaps(place, first)).toBe(false);
    const full = make(2, { x: 0, y: 0, w: 100, h: 100 });
    expect(freePlace({ w: 208, h: 26 }, 0, page, [full]).y).toBe(10);
  });
});

describe("new fields", () => {
  const ids = (list: Control[]) => list.map((one) => one.id);
  it("go where a reader would meet them, whatever order the others are in", () => {
    const first = make(1, { x: 10, y: 10, w: 20, h: 3 });
    const last = make(2, { x: 10, y: 40, w: 20, h: 3 });
    const between = make(3, { x: 40, y: 10.5, w: 20, h: 3 });
    expect(ids(insert([first, last], [between]))).toEqual([1, 3, 2]);
    // Someone sorted these by hand: the new one follows the field it stands behind.
    expect(ids(insert([last, first], [between]))).toEqual([2, 1, 3]);
    expect(ids(insert([first, last], [make(4, { x: 10, y: 2 })]))).toEqual([4, 1, 2]);
  });
  it("stay with their page", () => {
    const front = make(1, { y: 50 });
    const back = make(2, { page: 2, y: 5 });
    expect(ids(insert([front, back], [make(3, { page: 1, y: 90 }), make(4, { y: 80 }), make(5, { page: 2, y: 1 })]))).toEqual([1, 4, 3, 5, 2]);
  });
});

describe("names", () => {
  it("stores names with periods without splitting them", () => {
    expect(keyOf("No. of guests")).toBe("No of guests");
    expect(validate([make(1, { name: "No. of guests" })], [])).toBeNull();
    expect(validate([make(1, { name: "No. of guests" }), make(2, { name: "No of guests" })], [])?.id).toBe(2);
  });

  it("numbers names that are taken, also by fields of the document", () => {
    const list = [make(1, { name: "Name" }), make(2, { name: "Name 2" })];
    expect(unique("Name", list, [])).toBe("Name 3");
    expect(unique("Address", list, ["Address.Street"])).toBe("Address 2");
    expect(unique("   ", list, [])).toBe("Field");
    expect(unique("x".repeat(120), [], []).length).toBe(90);
  });
});

describe("validate", () => {
  it("lets several buttons share one question, but not one answer", () => {
    const yes = make(1, { kind: "Radio", name: "Vegetarian?", choices: "Yes" });
    const no = make(2, { kind: "Radio", name: "Vegetarian?", choices: "No" });
    expect(validate([yes, no], [])).toBeNull();
    expect(validate([yes, { ...no, choices: "Yes " }], [])?.text).toContain("same answer");
    expect(validate([yes, { ...no, choices: "" }], [])?.id).toBe(2);
    expect(validate([yes, no, make(3, { name: "Vegetarian?" })], [])?.id).toBe(3);
  });

  it("names what is wrong with a field", () => {
    expect(validate([make(1, { name: " . " })], [])?.text).toBe("Give every field a name.");
    expect(validate([make(1, { limit: 2.5 })], [])?.text).toContain("character limit");
    expect(validate([make(1, { limit: 3, value: "Pumpkin" })], [])?.text).toContain("exceeds");
    // Four letters, though some of them take two units.
    expect(validate([make(1, { limit: 4, value: "𝒜𝒷𝒸𝒹" })], [])).toBeNull();
    expect(validate([make(1, { comb: true })], [])?.text).toContain("how many boxes");
    expect(validate([make(1, { kind: "Dropdown", choices: " \n" })], [])?.text).toContain("at least one choice");
    expect(validate([make(1, { kind: "Label", name: "" })], [])).toBeNull();
  });
});

describe("order", () => {
  const rows = [make(1, { x: 60, y: 20 }), make(2, { x: 10, y: 20.4 }), make(3, { x: 10, y: 5 }), make(4, { x: 0, y: 0, page: 1 })];
  it("reads down the page and along each row", () => {
    expect(readingOrder(rows).map((one) => one.id)).toEqual([3, 2, 1, 4]);
    expect(readingOrder(rows, true).map((one) => one.id)).toEqual([3, 1, 2, 4]);
  });

  it("moves several fields in front of another, or to the end", () => {
    expect(reorder(rows, [1, 4], 3).map((one) => one.id)).toEqual([2, 1, 4, 3]);
    expect(reorder(rows, [1], null).map((one) => one.id)).toEqual([2, 3, 4, 1]);
    expect(reorder(rows, [1], 99)).toEqual(rows);
  });
});

it("counts the buttons of a question as one field, and printed text as none", () => {
  const list = [make(1, { kind: "Label" }), make(2), make(3, { kind: "Radio", name: "Rain?" }), make(4), make(5, { kind: "Radio", name: "Rain?" }), make(6, { kind: "Radio", name: "Snow?" })];
  expect([...numbered(list)]).toEqual([
    [2, 1],
    [3, 2],
    [4, 3],
    [5, 2],
    [6, 4],
  ]);
  expect(countFields(list)).toBe(4);
  expect(countFields([])).toBe(0);
});

it("lines fields up with the first one and spaces them evenly", () => {
  const list = [make(1, { x: 10, y: 10, w: 20, h: 4 }), make(2, { x: 15, y: 18, w: 30, h: 4 }), make(3, { x: 12, y: 40, w: 10, h: 4 })];
  expect(arrange(list, [1, 2], "left").map((one) => one.x)).toEqual([10, 10, 12]);
  expect(arrange(list, [1, 2, 3], "width").map((one) => one.w)).toEqual([20, 20, 20]);
  expect(arrange(list, [1, 2, 3], "rows").map((one) => one.y)).toEqual([10, 25, 40]);
  expect(arrange(list, [2], "left")).toEqual(list);
});
