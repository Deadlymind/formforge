import { PDFDocument, PDFName } from "pdf-lib";
import { expect, it } from "vitest";
import { compose, type Plan, type Words } from "./compose";
import { fillPdf } from "./fill";
import { signaturePath } from "./ink";
import { issue } from "./issue";
import { loadPdf, readForm } from "./read";
import { collect, saidIn, tally, toCsv } from "./table";
import { measureText } from "./text";

const words: Words = { name: "Full name", email: "Email address", phone: "Phone", date: "Date of birth", own: "Your own question", long: "Anything else?", consent: "I have read the rules", signature: "Signature", signedOn: "Date", untitled: "Untitled form", choice: "Pick one", answers: "Yes\nNo", needed: "Boxes marked with * have to be filled in.", back: "Send this form by email to office@example.com.", issued: "Issued by" };
const plan: Plan = { title: "Giant vegetable show", asks: ["name", "email", "choice", "consent", "signature"], question: "What are you bringing?", answers: "Pumpkin\nMarrow", own: "", back: "email", address: "office@example.com", by: "" };
const ink = { path: signaturePath([[{ x: 100, y: 100, t: 0 }, { x: 300, y: 60, t: 40 }, { x: 600, y: 140, t: 90 }, { x: 800, y: 90, t: 160 }]]), height: 260 };
const make = async () => (await issue(compose(plan, words, measureText), ink, { title: plan.title, language: "en" })).bytes;
const answers = { "Full name": ["Ida Quill"], "Email address": ["ida@example.com"], "What are you bringing?": ["1"], "I have read the rules": ["Yes"] };

it("composes a form that says what was asked for", async () => {
  const composed = compose(plan, words, measureText);
  expect(composed.controls.filter((one) => one.kind !== "Label").map((one) => one.kind)).toEqual(["Text", "Text", "Radio", "Radio", "Checkbox", "Signature", "Text"]);
  expect(composed.link?.to).toBe("mailto:office@example.com?subject=Giant%20vegetable%20show");
  const mirrored = compose(plan, words, measureText, true);
  expect(mirrored.controls[0].align).toBe("right");
  // Even the longest form stays on its page.
  const long = compose({ ...plan, title: "A very long title ".repeat(6), asks: ["name", "email", "phone", "date", "choice", "own", "long", "consent", "signature"], answers: Array.from({ length: 12 }, (_, at) => `A rather long answer ${at}`).join("\n") }, words, measureText);
  for (const one of long.controls) expect(one.y + one.h, one.name || one.value).toBeLessThanOrEqual(100);
});

it("fills in a form, and reads the same answers back", async () => {
  const filled = await fillPdf(await make(), { answers, signatures: { Signature: { typed: "Ida Quill" } }, signedText: "Signed on 3 May" });
  const { fields } = readForm(await loadPdf(filled));
  const value = (name: string) => fields.find((field) => field.name === name)?.value;
  expect(value("Full name")).toEqual(["Ida Quill"]);
  expect(value("What are you bringing?")).toEqual(["1"]);
  expect(value("I have read the rules")).toEqual(["Yes"]);
  // The signature is on the paper. What is left of its field says so, and cannot be signed again.
  expect(value("Signature")).toEqual(["Signed on 3 May"]);
  expect(fields.find((field) => field.name === "Signature")).toMatchObject({ kind: "Text", readOnly: true, places: [] });
});

it("prints the answers for good when the form is flattened", async () => {
  const flat = await loadPdf(await fillPdf(await make(), { answers, signatures: { Signature: ink }, flatten: true }));
  expect(readForm(flat).fields).toHaveLength(0);
  expect(flat.catalog.has(PDFName.of("AcroForm"))).toBe(false);
  // The link to the email address is not a field, and stays.
  expect(flat.getPage(0).node.Annots()?.size()).toBe(1);
});

it("leaves forms from other programs intact", async () => {
  const doc = await PDFDocument.create();
  const form = doc.getForm();
  const page = doc.addPage();
  const text = form.createTextField("person.name");
  text.addToPage(page, { x: 50, y: 700 });
  const list = form.createOptionList("person.hobbies");
  list.addOptions(["Leeks", "Rain", "Brass bands"]);
  list.enableMultiselect();
  list.addToPage(page, { x: 50, y: 500 });
  const filled = await fillPdf(await doc.save(), { answers: { "person.name": ["Otto Brandt"], "person.hobbies": ["Leeks", "Rain"] } });
  const read = (await PDFDocument.load(filled)).getForm();
  expect(read.getTextField("person.name").getText()).toBe("Otto Brandt");
  expect(read.getOptionList("person.hobbies").getSelected()).toEqual(["Leeks", "Rain"]);
  const cleared = readForm(await loadPdf(await fillPdf(filled, { answers: { "person.name": [] } }))).fields;
  expect(cleared[0].value).toEqual([]);
});

it("collects forms into one table and marks what is missing", async () => {
  const blank = await make();
  const files = [answers, { "Full name": ["Otto Brandt"], "What are you bringing?": ["0"], "Email address": ["=HYPERLINK(1)"] }];
  const replies = await Promise.all(files.map(async (one, id) => ({ id, file: `${id}.pdf`, fields: saidIn(readForm(await loadPdf(await fillPdf(blank, { answers: one, signatures: id ? {} : { Signature: ink } }))).fields) })));
  const table = collect(replies, { yes: "Yes", no: "No", signed: "Signed" });
  expect(table.columns.map((one) => one.title)).toEqual(["Full name", "Email address", "What are you bringing?", "I have read the rules", "Signature", "Date"]);
  expect(table.rows.map((row) => row.cells.map((cell) => (cell.state === "given" ? cell.text : cell.state)))).toEqual([
    ["Ida Quill", "ida@example.com", "Marrow", "Yes", "Signed", "missing"],
    ["Otto Brandt", "=HYPERLINK(1)", "Pumpkin", "missing", "missing", "missing"],
  ]);
  expect(table.rows.map((row) => row.missing)).toEqual([1, 3]);
  expect(tally(table, 2)).toEqual([
    { text: "Pumpkin", count: 1 },
    { text: "Marrow", count: 1 },
  ]);
  const csv = toCsv(table, { file: "File", missing: "(missing)" });
  expect(csv.startsWith("\uFEFFFile,Full name,")).toBe(true);
  // A formula from a stranger must not run in someone's spreadsheet.
  expect(csv).toContain("'=HYPERLINK(1)");
  expect(csv.trimEnd().split("\r\n")).toHaveLength(3);
});
