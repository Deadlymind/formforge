import { PDFDocument, StandardFonts } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { claim, type ClaimWords } from "../claim";
import type { Drawing } from "../drawing";
import { issue, printDrawing } from "../issue";
import { compose } from "../compose";
import { measureText } from "../text";
import { buildPdf } from "../write";
import { readForm, loadPdf } from "../read";
import { readLetters, type TextPiece } from "./letters";
import { readPixels } from "./pixels";
import { readStrokes } from "./strokes";
import { suggest } from "./suggest";
import { fieldsFrom } from "./take";
import { nameFrom } from "./words";

const words: ClaimWords = { title: "Claim for a lost umbrella", number: "Claim number", name: "Your name", email: "Email address", place: "Where did you last see it?", day: "On what day?", look: "It is", black: "black", plain: "another colour", broken: "already broken", rain: "Was it raining?", yes: "Yes", no: "No", story: "How did you two part?", signature: "Signature of the owner", date: "Date" };
const wanted = ["Text Claim number", "Text Your name", "Text Email address", "Text Where did you last see it?", "Text On what day?", "Checkbox black", "Checkbox another colour", "Checkbox already broken", "Radio Was it raining? Yes", "Radio Was it raining? No", "Paragraph How did you two part?", "Signature Signature of the owner", "Text Date"];
const said = (list: ReturnType<typeof suggest>) => list.map((one) => [one.kind, one.name, one.option].filter(Boolean).join(" "));

/** What PDF.js reads from the first page. */
async function look(bytes: Uint8Array) {
  const { getDocument, OPS } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await getDocument({ data: bytes.slice(), verbosity: 0 }).promise;
  const page = await doc.getPage(1);
  const view = page.getViewport({ scale: 1 });
  const { marks } = readStrokes(await page.getOperatorList(), OPS, view);
  const { items } = await page.getTextContent();
  const letters = readLetters(items.filter((item): item is typeof item & TextPiece => "str" in item), view);
  await doc.loadingTask.destroy();
  return suggest({ marks: { ...marks, across: [...marks.across, ...letters.blanks], ticks: [...marks.ticks, ...letters.ticks], rounds: [...marks.rounds, ...letters.rounds] }, words: letters.words });
}

/** Draws a page into pixels, askew and on paper that is darker at one side. */
function photograph(drawing: Drawing, wide: number, angle: number) {
  const scale = wide / drawing.width;
  const height = Math.round(drawing.height * scale);
  const data = new Uint8ClampedArray(wide * height * 4);
  for (let at = 0; at < wide * height; at += 1) data.fill(238 - Math.round((46 * (at % wide)) / wide) + ((at * 7919) % 11), at * 4, at * 4 + 4);
  const dot = (x: number, y: number) => {
    const dx = x * scale - wide / 2;
    const dy = y * scale - height / 2;
    const px = Math.round(wide / 2 + dx * Math.cos(angle) - dy * Math.sin(angle));
    const py = Math.round(height / 2 + dx * Math.sin(angle) + dy * Math.cos(angle));
    if (px >= 0 && py >= 0 && px < wide && py < height) data.fill(48, (py * wide + px) * 4, (py * wide + px) * 4 + 3);
  };
  const fill = (x: number, y: number, w: number, h: number) => {
    for (let a = 0; a <= w; a += 0.4 / scale) for (let b = 0; b <= Math.max(h, 1.4 / scale); b += 0.4 / scale) dot(x + a, y + b);
  };
  for (const bar of drawing.bars) fill(bar.x, bar.y, bar.w, bar.h);
  for (const box of drawing.boxes) for (const [x, y, w, h] of [[box.x, box.y, box.w, 1], [box.x, box.y + box.h, box.w, 1], [box.x, box.y, 1, box.h], [box.x + box.w, box.y, 1, box.h]]) fill(x, y, w, h);
  for (const one of drawing.rounds) for (let turn = 0; turn < 720; turn += 1) for (const r of [one.w / 2, one.w / 2 - 0.5]) dot(one.x + one.w / 2 + Math.cos(turn / 114.6) * r, one.y + one.h / 2 + Math.sin(turn / 114.6) * r);
  return { data, width: wide, height };
}

describe("the finder", () => {
  it("finds every field of a drawn form and names it", async () => {
    expect(said(await look(await printDrawing(claim(words, measureText))))).toEqual(wanted);
  });

  it("finds the same fields in the pixels of a crooked scan", () => {
    const drawing = claim(words, measureText);
    const { marks, angle } = readPixels(photograph(drawing, 1240, -0.02), drawing.width);
    expect(angle).toBeCloseTo(-0.02, 2);
    const printed = drawing.prints.map((one) => ({ text: one.text, x: one.x, y: one.y + one.size * 0.25, w: Math.min(one.w, measureText(one.text, one.size, "Helvetica", one.bold)), h: one.size * 0.72 }));
    expect(said(suggest({ marks, words: printed })).toSorted()).toEqual(wanted.toSorted());
  });

  it("reads a form in Arabic from the right", () => {
    const arabic: ClaimWords = { title: "مطالبة بمظلة ضائعة", number: "رقم المطالبة", name: "اسمك", email: "البريد الإلكتروني", place: "أين رأيتها آخر مرة؟", day: "في أي يوم؟", look: "هي", black: "سوداء", plain: "بلون آخر", broken: "مكسورة", rain: "هل كان المطر يهطل؟", yes: "نعم", no: "لا", story: "كيف افترقتما؟", signature: "توقيع المالك", date: "التاريخ" };
    const drawing = claim(arabic, measureText, true);
    const { marks } = readPixels(photograph(drawing, 1240, 0), drawing.width);
    // Every word by itself, the way a PDF holds them.
    const printed = drawing.prints.flatMap((one) => {
      let edge = one.x + one.w;
      return one.text.split(" ").map((text) => {
        const w = measureText(text, one.size, "Helvetica", one.bold);
        edge -= w;
        const word = { text, x: edge, y: one.y + one.size * 0.25, w, h: one.size * 0.72 };
        edge -= one.size * 0.28;
        return word;
      });
    });
    const { number, name, email, place, day, black, plain, broken, rain, yes, no, story, signature, date } = arabic;
    expect(said(suggest({ marks, words: printed })).map((one) => one.replace("؟", "?"))).toEqual(
      [`Text ${number}`, `Text ${name}`, `Text ${email}`, `Text ${place}`, `Text ${day}`, `Checkbox ${black}`, `Checkbox ${plain}`, `Checkbox ${broken}`, `Radio ${rain} ${yes}`, `Radio ${rain} ${no}`, `Paragraph ${story}`, `Signature ${signature}`, `Text ${date}`].map((one) => one.replace("؟", "?")),
    );
  });

  it("finds nothing on a letter", async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage([595, 842]);
    const font = await doc.embedFont(StandardFonts.Helvetica);
    page.drawText("Dear neighbour,", { x: 50, y: 740, size: 11, font });
    for (let at = 0; at < 12; at += 1) page.drawText("The pumpkin is not for sale, however often you ask me about it.", { x: 50, y: 700 - at * 15, size: 11, font });
    page.drawLine({ start: { x: 50, y: 480 }, end: { x: 545, y: 480 }, thickness: 0.6 });
    page.drawText("Page 1", { x: 50, y: 466, size: 8, font });
    expect(await look(await doc.save())).toEqual([]);
  });

  it("reads blanks and boxes that were typed", async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage([595, 842]);
    const font = await doc.embedFont(StandardFonts.Helvetica);
    page.drawText("Name: ______________________   Date: ____________", { x: 50, y: 740, size: 11, font });
    page.drawText("Vegetarian?   [ ] Yes   [ ] No", { x: 50, y: 700, size: 11, font });
    expect(said(await look(await doc.save()))).toEqual(["Text Name", "Text Date", "Radio Vegetarian? Yes", "Radio Vegetarian? No"]);
  });
});

it("cleans the text beside a field up into a name", () => {
  expect(nameFrom("2. Your name: *")).toBe("Your name");
  expect(nameFrom("(b) Address ........")).toBe("Address");
  expect(nameFrom("Date (required)")).toBe("Date");
  expect(nameFrom("___")).toBe("");
});

it("turns what it found into a form that can be made", async () => {
  const bytes = await printDrawing(claim(words, measureText));
  const g = { left: 0, bottom: 0, width: 595, height: 420, rotation: 0 };
  const found = (await look(bytes)).map((one) => ({ ...one, x: one.x / 5.95, y: one.y / 4.2, w: one.w / 5.95, h: one.h / 4.2 }));
  const controls = fieldsFrom(found, 0, g, [], [], {});
  expect(controls.map((one) => one.id)).toEqual(found.map((_, at) => at + 1));
  const { fields } = readForm(await loadPdf(await buildPdf(bytes, controls)));
  expect(fields).toHaveLength(12);
  expect(fields.find((one) => one.name === "Claim number")).toMatchObject({ comb: true, limit: 6 });
  expect(fields.find((one) => one.kind === "Radio")?.options.map((one) => one.label)).toEqual(["Yes", "No"]);
});

it("does not mistake its own forms for empty paper", async () => {
  const text = { name: "Full name", email: "Email address", phone: "Phone", date: "Date of birth", own: "Own", long: "Long", consent: "I agree", signature: "Signature", signedOn: "Date", untitled: "Untitled", choice: "Pick one", answers: "Yes\nNo", needed: "Boxes marked with * have to be filled in.", back: "Send it back.", issued: "Issued by" };
  const { base } = await issue(compose({ title: "Show", asks: ["name"], question: "", answers: "", own: "", back: "paper", address: "", by: "" }, text, measureText), undefined);
  // Its rules are printed on the page, and are no lines to write on.
  expect(await look(base)).toEqual([]);
});
