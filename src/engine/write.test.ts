import { degrees, PDFDict, PDFDocument, PDFHexString, PDFName, TextAlignment } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { type Control, type Geometry, type Kind, newControl } from "./model";
import { inspect, loadPdf, readForm } from "./read";
import type { Pen } from "./text";
import { measureText } from "./text";
import { adopt, buildPdf } from "./write";

const page: Geometry = { left: 0, bottom: 0, width: 600, height: 800, rotation: 0 };
async function paper(pages = 1): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (let at = 0; at < pages; at += 1) doc.addPage([600, 800]);
  return doc.save();
}
function controls(list: readonly (Partial<Control> & { kind: Kind; name: string })[]): Control[] {
  const made: Control[] = [];
  for (const one of list) made.push({ ...newControl(made.length + 1, one.page ?? 0, one.kind, page, made, [], { name: one.name }), ...one });
  return made;
}
// One transparent pixel: enough to see that a picture was asked for.
const pixel = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="), (letter) => letter.charCodeAt(0));
const painted: string[] = [];
const pen: Pen = {
  measure: measureText,
  paint: async ({ lines }) => {
    painted.push(lines.join("/"));
    return pixel;
  },
};
const everything = () =>
  controls([
    { kind: "Label", name: "Printed", value: "Entry form" },
    { kind: "Text", name: "Full name", value: "Ida Quill", required: true, tooltip: "First and last name" },
    { kind: "Paragraph", name: "Story", value: "It rained.\nThen it did not." },
    { kind: "Checkbox", name: "Newsletter", value: "checked" },
    { kind: "Dropdown", name: "Session", choices: "Morning\nAfternoon", value: "Afternoon", page: 1 },
    { kind: "Radio", name: "Vegetable", choices: "Leek", value: "checked", page: 1 },
    { kind: "Radio", name: "Vegetable", choices: "Marrow", page: 1, y: 30 },
    { kind: "Signature", name: "Signature", page: 1, required: true },
  ]);

describe("buildPdf", () => {
  it("makes every kind of field, with values and flags that other programs read", async () => {
    const bytes = await buildPdf(await paper(2), everything());
    const doc = await PDFDocument.load(bytes);
    const form = doc.getForm();
    expect(doc.getPageCount()).toBe(2);
    expect(form.getFields().map((field) => field.getName())).toEqual(["Full name", "Story", "Newsletter", "Session", "Vegetable", "Signature"]);
    expect(form.getTextField("Full name").getText()).toBe("Ida Quill");
    expect(form.getTextField("Full name").isRequired()).toBe(true);
    expect(form.getTextField("Story").isMultiline()).toBe(true);
    expect(form.getCheckBox("Newsletter").isChecked()).toBe(true);
    expect(form.getDropdown("Session").getSelected()).toEqual(["Afternoon"]);
    expect(form.getRadioGroup("Vegetable").getOptions()).toEqual(["Leek", "Marrow"]);
    expect(form.getRadioGroup("Vegetable").getSelected()).toBe("Leek");
    expect(form.getSignature("Signature").isRequired()).toBe(true);
    // The Tab key follows the list.
    expect(doc.getPage(0).node.get(PDFName.of("Tabs"))).toBe(PDFName.of("W"));
  });

  it("stores spoken labels, values to go back to, limits, alignment and the font for typing", async () => {
    const fields = controls([
      { kind: "Text", name: "No. of guests", value: "Jo", limit: 4, comb: true, align: "center", readOnly: true, font: 14, typeface: "Courier" },
      { kind: "Checkbox", name: "Laptop", value: "checked" },
      { kind: "Dropdown", name: "Session", choices: "Morning\nEvening", value: "Evening" },
    ]);
    const form = (await PDFDocument.load(await buildPdf(await paper(), fields))).getForm();
    const text = form.getTextField("No of guests");
    expect(text.isReadOnly()).toBe(true);
    expect(text.isCombed()).toBe(true);
    expect(text.getMaxLength()).toBe(4);
    expect(text.getAlignment()).toBe(TextAlignment.Center);
    expect(text.acroField.dict.lookup(PDFName.of("TU"), PDFHexString).decodeText()).toBe("No. of guests");
    expect(text.acroField.dict.lookup(PDFName.of("DV"), PDFHexString).decodeText()).toBe("Jo");
    expect(text.acroField.getDefaultAppearance()).toContain("14 Tf");
    expect(form.getCheckBox("Laptop").acroField.dict.lookup(PDFName.of("DV"))?.toString()).toBe("/Yes");
    expect(form.getDropdown("Session").acroField.dict.lookup(PDFName.of("DV"), PDFHexString).decodeText()).toBe("Evening");
    const fonts = form.acroForm.dict.lookup(PDFName.of("DR"), PDFDict).lookup(PDFName.of("Font"), PDFDict);
    expect(fonts.keys().length).toBeGreaterThan(0);
  });

  it("paints letters that the built-in fonts lack, and keeps the value itself", async () => {
    painted.length = 0;
    const fields = controls([
      { kind: "Label", name: "", value: "Анкета" },
      { kind: "Text", name: "Имя", value: "Ирина" },
      { kind: "Dropdown", name: "Овощ", choices: "Тыква\nКабачок", value: "Тыква" },
    ]);
    const { fields: read } = readForm(await loadPdf(await buildPdf(await paper(), fields, { pen })));
    expect(painted).toEqual(["Анкета", "Ирина", "Тыква"]);
    expect(read.map((field) => [field.name, field.value])).toEqual([
      ["Имя", ["Ирина"]],
      ["Овощ", ["Тыква"]],
    ]);
    expect(read[1].options.map((one) => one.label)).toEqual(["Тыква", "Кабачок"]);
  });

  it("prints the names of fields beside them where that is wanted", async () => {
    painted.length = 0;
    const bytes = await buildPdf(await paper(), controls([{ kind: "Text", name: "Имя", caption: true }, { kind: "Text", name: "Город", y: 40 }]), { pen });
    expect(painted).toEqual(["Имя"]);
    // From now on there are words on the page.
    expect(inspect(await loadPdf(bytes)).wordless).toEqual([false]);
  });

  it("keeps fields that are there already, and refuses a name that is taken", async () => {
    const first = await buildPdf(await paper(), controls([{ kind: "Text", name: "Full name" }]));
    const { reserved } = inspect(await loadPdf(first));
    expect(reserved).toEqual(["Full name"]);
    await expect(buildPdf(first, controls([{ kind: "Text", name: "Full name" }]))).rejects.toThrow("already in the document");
    const second = await buildPdf(first, controls([{ kind: "Text", name: "Address" }]));
    expect(inspect(await loadPdf(second)).reserved).toEqual(["Full name", "Address"]);
  });

  it("stands upright on pages that are turned and cropped", async () => {
    const doc = await PDFDocument.create();
    const turned = doc.addPage([400, 700]);
    // The corners of a box may come in any order.
    turned.setCropBox(350, 650, -300, -600);
    turned.setRotation(degrees(90));
    const field: Control = { ...newControl(1, 0, "Text", page, [], [], { name: "Side" }), x: 5, y: 20, w: 35, h: 10, outline: false };
    const bytes = await buildPdf(await doc.save(), [field]);
    const [widget] = (await PDFDocument.load(bytes)).getForm().getTextField("Side").acroField.getWidgets();
    const box = widget.getRectangle();
    // Seen 600 wide and 300 high, its left edge is the lower edge of the paper.
    for (const [name, value] of Object.entries({ x: 110, y: 80, width: 30, height: 210 })) expect(box[name as keyof typeof box], name).toBeCloseTo(value, 1);
    expect(widget.getAppearanceCharacteristics()?.getRotation()).toBe(90);
    const [read] = readForm(await loadPdf(bytes)).fields;
    for (const side of ["x", "y", "w", "h"] as const) expect(read.places[0].rect[side], side).toBeCloseTo(field[side], 1);
  });
});

describe("adopt", () => {
  it("turns the fields of a finished form back into controls, and builds the same form again", async () => {
    const fields = everything().filter((one) => one.kind !== "Label");
    const { bytes, controls: lifted } = await adopt(await buildPdf(await paper(2), fields));
    expect(readForm(await loadPdf(bytes)).fields).toHaveLength(0);
    expect(lifted.map((one) => [one.kind, one.name, one.value, one.choices, one.required])).toEqual(fields.map((one) => [one.kind, one.name, one.value, one.choices, one.required]));
    for (const [at, one] of lifted.entries()) for (const side of ["x", "y", "w", "h"] as const) expect(one[side], `${one.name} ${side}`).toBeCloseTo(fields[at][side], 1);
    const again = readForm(await loadPdf(await buildPdf(bytes, lifted))).fields;
    expect(again.map((one) => one.name)).toEqual(["Full name", "Story", "Newsletter", "Session", "Vegetable", "Signature"]);
  });
});

describe("inspect", () => {
  const formWith = async (entry: Record<string, unknown>) => {
    const doc = await PDFDocument.load(await buildPdf(await paper(), controls([{ kind: "Signature", name: "Signature" }])));
    const { acroForm } = doc.getForm();
    if (entry.xfa) acroForm.dict.set(PDFName.of("XFA"), doc.context.obj([]));
    if (entry.empty) acroForm.dict.set(PDFName.of("Fields"), doc.context.obj([]));
    if (entry.empty) for (const one of doc.getPages()) one.node.delete(PDFName.of("Annots"));
    if (entry.signed) doc.getForm().getSignature("Signature").acroField.dict.set(PDFName.of("V"), doc.context.obj({ Type: "Sig" }));
    return loadPdf(await doc.save());
  };
  it("accepts a field that waits for a signature, and refuses one that has it", async () => {
    expect(inspect(await formWith({})).fields[0].kind).toBe("Signature");
    const signed = await formWith({ signed: true });
    expect(() => inspect(signed)).toThrow("has been signed");
  });

  it("refuses forms that exist only as XFA", async () => {
    const dynamic = await formWith({ xfa: true, empty: true });
    expect(() => inspect(dynamic)).toThrow("XFA");
    expect(inspect(await formWith({ xfa: true })).fields).toHaveLength(1);
  });

  it("knows the pages that have no words on them", async () => {
    const doc = await PDFDocument.create();
    doc.addPage([300, 300]);
    doc.addPage([300, 300]).drawRectangle({ x: 20, y: 20, width: 200, height: 2 });
    doc.addPage([300, 300]).drawText("Rowing club");
    expect(inspect(await loadPdf(await doc.save())).wordless).toEqual([true, true, false]);
  });

  it("explains what is wrong with a file", async () => {
    await expect(loadPdf(new TextEncoder().encode("not a pdf at all"))).rejects.toThrow("Could not open this PDF");
  });
});
