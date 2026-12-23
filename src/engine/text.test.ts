import { PDFDocument, StandardFonts } from "pdf-lib";
import { expect, it } from "vitest";
import { isRightToLeft, isWestern, leading, measureText, readsFromRight, roomIn, settle, wrap } from "./text";
import { visualOrder } from "./unseen";

it("knows the widths of Helvetica without loading a font", async () => {
  const doc = await PDFDocument.create();
  const letters = Array.from({ length: 95 }, (_, at) => String.fromCharCode(32 + at));
  for (const [name, bold] of [[StandardFonts.Helvetica, false], [StandardFonts.HelveticaBold, true]] as const) {
    const font = await doc.embedFont(name);
    for (const letter of letters) expect(measureText(letter, 1000, "Helvetica", bold), letter).toBeCloseTo(font.widthOfTextAtSize(letter, 1000), 0);
  }
});

it("tells which texts the built-in fonts can write", () => {
  expect(isWestern("Crème brûlée – 3 €")).toBe(true);
  expect(isWestern("Żółw")).toBe(false);
  expect(isWestern("نموذج")).toBe(false);
  expect(isRightToLeft("2. الاسم")).toBe(true);
  expect(isRightToLeft("Name الاسم")).toBe(false);
});

it("tells from which side a page is read by the words on it", () => {
  expect(readsFromRight(["الاسم", "البريد الإلكتروني", "Email"])).toBe(true);
  expect(readsFromRight(["Name", "Email", "الاسم"], true)).toBe(false);
  // Numbers and empty names say nothing, so the language of the visitor decides.
  expect(readsFromRight(["", "12", "—"], true)).toBe(true);
  expect(readsFromRight([])).toBe(false);
});

it("breaks lines between words, inside long words and between Japanese letters", () => {
  const measure = (text: string) => [...text].length;
  expect(wrap("one two three", 7, measure)).toEqual(["one two", "three"]);
  expect(wrap("a\n\nb", 7, measure)).toEqual(["a", "", "b"]);
  expect(wrap("supercalifragilistic", 8, measure)).toEqual(["supercal", "ifragili", "stic"]);
  expect(wrap("巨大野菜の品評会", 4, measure)).toEqual(["巨大野菜", "の品評会"]);
});

const measured = (text: string, size: number) => measureText(text, size);

it("makes letters only as small as an answer needs", () => {
  const room = roomIn(200, 20, 1);
  expect(settle("Ida Quill", 11, room, measured)).toEqual({ size: 11, lines: ["Ida Quill"], cells: undefined, whole: true });
  const long = settle("Bartholomew Montgomery-Featherstonehaugh", 11, room, measured);
  expect(long.size).toBeLessThan(11);
  expect(long.whole).toBe(true);
  // It fills the box, and does not leave it.
  expect(measured(long.lines[0], long.size)).toBeCloseTo(room.width, 3);
  // Nobody could read this any more, and so it is said that it does not fit.
  expect(settle("x".repeat(400), 11, room, measured)).toMatchObject({ size: 4, whole: false });
  // A size of nothing leaves it to the box.
  expect(settle("Ida", 0, room, measured).size).toBeGreaterThan(12);
  expect(settle("Ida", 0, roomIn(200, 60, 1), measured).size).toBe(24);
  // Letters that somebody wants very small stay so.
  expect(settle("Ida", 3, room, measured).size).toBe(3);
});

it("breaks a long text into lines before it makes it smaller", () => {
  const room = roomIn(200, 60, 1, { multiline: true });
  const text = "It rained for most of the day, and then it did not.";
  const some = settle(text, 11, room, measured);
  expect(some.size).toBe(11);
  expect(some.lines.join(" ")).toBe(text);
  const more = settle(Array(12).fill(text).join(" "), 11, room, measured);
  expect(more.size).toBeLessThan(11);
  expect(more.whole).toBe(true);
  expect(more.lines.length * leading * more.size).toBeLessThanOrEqual(room.height + 0.5);
  expect(settle(Array(200).fill(text).join(" "), 11, room, measured).whole).toBe(false);
});

it("puts one letter in each box, and writes across when there are too many", () => {
  const room = roomIn(120, 20, 1, { cells: 6 });
  expect(settle("AB12", 11, room, measured)).toMatchObject({ cells: 6, whole: true });
  expect(settle("AB123456", 11, room, measured)).toMatchObject({ cells: undefined, whole: true });
});

it("puts right-to-left letters in the order in which they stand", () => {
  expect(visualOrder("abc")).toBe("abc");
  expect(visualOrder("שלום 12")).toBe("12 םולש");
  expect(visualOrder("Hall שלום")).toBe("Hall םולש");
});
