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
import { noMarks } from "./marks";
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
    expect(said(suggest({ marks, words: printed }))).toEqual(wanted);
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

/** A table with a head for every column, and a first column with a name for every row. */
function tableOf(heads: readonly string[], names: readonly string[], { first = 130, wide = 33, tall = 20 } = {}) {
  const marks = noMarks(595, 842);
  const [left, top] = [40, 100];
  const height = (names.length + 1) * tall;
  const width = first + heads.length * wide;
  for (let at = 0; at <= names.length + 1; at += 1) marks.across.push({ from: left, to: left + width, at: top + at * tall, thick: 0.7 });
  for (const at of [0, ...Array.from({ length: heads.length + 1 }, (_, index) => first + index * wide)]) marks.down.push({ from: top, to: top + height, at: left + at, thick: 0.7 });
  const word = (text: string, x: number, y: number) => ({ text, x, y: y + (tall - 7) / 2, w: measureText(text, 9), h: 7 });
  return { marks, words: [...heads.map((text, at) => word(text, left + first + at * wide + 4, top)), ...names.map((text, at) => word(text, left + 5, top + (at + 1) * tall))] };
}

it("gives every cell of a table with narrow columns a field of its own", () => {
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const found = said(suggest(tableOf(months, ["Watering", "Weeding", "Regrets"], { wide: 30 })));
  expect(found).toHaveLength(36);
  expect(found[0]).toBe("Text Watering, Jan");
  expect(found[35]).toBe("Text Regrets, Dec");
});

it("reads the columns of a checklist as one choice for every row", () => {
  const found = suggest(tableOf(["Yes", "No", "N/A", "Remarks"], ["The ladder is safe", "The cat is off the ladder"], { wide: 34 }));
  expect(said(found.filter((one) => one.kind === "Radio"))).toEqual(["The ladder is safe Yes", "The ladder is safe No", "The ladder is safe N/A", "The cat is off the ladder Yes", "The cat is off the ladder No", "The cat is off the ladder N/A"].map((one) => `Radio ${one}`));
  expect(new Set(found.filter((one) => one.kind === "Radio").map((one) => one.group)).size).toBe(2);
});

/** Words as they stand on a page, and what is drawn between them. */
const page = (words: readonly (readonly [text: string, x: number, y: number, size?: number])[], draw: (marks: ReturnType<typeof noMarks>) => void) => {
  const marks = noMarks(595, 842);
  draw(marks);
  return suggest({ marks, words: words.map(([text, x, y, size = 9]) => ({ text, x, y, w: measureText(text, size), h: size * 0.72 })) });
};

it("gives the buttons of a survey the answers that are printed above them", () => {
  const heads = ["very good", "good", "fair", "poor"];
  const [columns, rows] = [[209, 340, 415, 469], ["The room", "The teacher", "The material"]];
  const found = page(
    [["How was the course?", 57, 67, 13], ...heads.map((one, at) => [one, [249, 363, 432, 492][at], 92] as const), ...rows.map((one, at) => [one, 60, 109 + at * 17.5] as const), ["Would you come again?", 57, 191, 10], ["yes", 190, 191, 10], ["no", 222, 191, 10], ["perhaps", 250, 191, 10]],
    (marks) => marks.rounds.push(...rows.flatMap((_, at) => columns.map((x) => ({ x, y: 109 + at * 17.5, w: 8, h: 8 }))), ...[178, 210, 238].map((x) => ({ x, y: 191, w: 9, h: 9 }))),
  );
  expect(said(found)).toEqual([...rows.flatMap((row) => heads.map((head) => `Radio ${row} ${head}`)), ...["yes", "no", "perhaps"].map((one) => `Radio Would you come again? ${one}`)]);
  expect(new Set(found.map((one) => one.group)).size).toBe(4);
});

it("names an amount after its row, and not only after its currency", () => {
  const rows = ["Wages", "Interest", "Rent"];
  // Lines all around, as in a tax form with one column for amounts.
  const ruled = page([["Line", 60, 167], ["Income", 104, 167], ["EUR", 484, 167], ...rows.flatMap((one, at) => [[`${at + 10}`, 60, 185 + at * 17.5], [one, 104, 185 + at * 17.5]] as const)], (marks) => {
    for (const at of [161, 180, 197, 215, 233]) marks.across.push({ from: 56, to: 539, at, thick: 0.7 });
    for (const at of [57, 101, 480, 539]) marks.down.push({ from: 161, to: 233, at, thick: 0.7 });
  });
  expect(said(ruled)).toEqual(rows.map((one) => `Text ${one}, EUR`));
  // Two boxes side by side, with their heads above the first pair.
  const paired = page([["Pounds", 384, 178], ["Pence", 474, 178], ...rows.map((one, at) => [`${at + 6} ${one}`, 50, 195 + at * 22] as const)], (marks) => {
    for (const top of rows.map((_, at) => 189 + at * 22)) {
      for (const at of [top, top + 18]) marks.across.push({ from: 380, to: 512, at, thick: 0.7 });
      for (const at of [380, 470, 512]) marks.down.push({ from: top, to: top + 18, at, thick: 0.7 });
    }
  });
  expect(said(paired)).toEqual(rows.flatMap((one, at) => [`Text ${at + 6} ${one}, Pounds`, `Text ${at + 6} ${one}, Pence`]));
});

it("names a blank after the words before it, even when a line ends between them", () => {
  const found = page([["I,", 57, 96, 11], [", parent of", 249, 96, 11], [", class", 485, 96, 11], [", agree that my child may take part in the trip on 12 May.", 118, 110, 11]], (marks) => {
    for (const [from, to, at] of [[66, 249, 105], [302, 485, 105], [57, 118, 119]]) marks.across.push({ from, to, at, thick: 0.7 });
  });
  expect(said(found)).toEqual(["Text I", "Text parent of", "Text class"]);
});

it("tells a form made of cells from a table with prices", () => {
  const cells = (texts: readonly string[]) => {
    const { marks } = tableOf(["", ""], ["", ""], { first: 170, wide: 170, tall: 24 });
    return said(suggest({ marks, words: texts.map((text, at) => ({ text, x: 45 + (at % 3) * 170, y: 108 + Math.floor(at / 3) * 24, w: measureText(text, 9), h: 7 })) }));
  };
  expect(cells(["First name", "Last name", "Born on", "Street", "Town", "Postcode", "Phone", "Email", "Hat size"])).toHaveLength(9);
  expect(cells(["Turnip", "4.20", "12", "Marrow", "8.10", "3", "Leek", "0.90 EUR", "40"])).toEqual([]);
});

it("keeps rows of letter boxes together", () => {
  const { marks } = tableOf(["", "", "", "", "", ""], [""], { first: 18, wide: 18, tall: 22 });
  expect(suggest({ marks, words: [{ text: "Postcode", x: 40, y: 88, w: 50, h: 7 }] }).map((one) => one.cells)).toEqual([7, 7]);
});

it("is done with a page full of lines or dots in a moment", () => {
  const paper = noMarks(595, 842);
  for (let at = 0; at < 200; at += 1) paper.down.push({ from: 10, to: 830, at: 10 + at * 2.83, thick: 0.2 });
  for (let at = 0; at < 280; at += 1) paper.across.push({ from: 10, to: 580, at: 10 + at * 2.83, thick: 0.2 });
  const prices = tableOf(Array.from({ length: 12 }, (_, at) => `No ${at}`), Array.from({ length: 34 }, (_, at) => `Row ${at}`));
  const full = Array.from({ length: 12 * 34 }, (_, at) => ({ text: "4.20", x: 174 + (at % 12) * 33, y: 126 + Math.floor(at / 12) * 20, w: 18, h: 7 }));
  const plot = noMarks(595, 842);
  for (let at = 0; at < 40_000; at += 1) plot.rounds.push({ x: (at * 37) % 580, y: (at * 61) % 830, w: 7, h: 7 });
  const from = performance.now();
  suggest({ marks: paper, words: [] });
  suggest({ marks: plot, words: [] });
  expect(suggest({ marks: prices.marks, words: [...prices.words, ...full] })).toEqual([]);
  // It took minutes once. The limit is generous, for slow machines.
  expect(performance.now() - from).toBeLessThan(3000);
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
