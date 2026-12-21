import {
  PDFDocument,
  PDFDict,
  PDFName,
  PDFHexString,
  TextAlignment,
  degrees,
} from "pdf-lib";
import { expect, it } from "vitest";
import {
  constrain,
  example,
  exportPdf,
  inspect,
  newControl,
  transfer,
  validate,
} from "./forms";

it("exports all control kinds, preserves values and flags, and accepts further fields", async () => {
  const { bytes, fields } = await example();
  fields[0].value = "Nora Blake";
  fields[2].value = "Afternoon";
  fields[4].value = "checked";
  const pdf = await exportPdf(bytes, fields);
  const doc = await PDFDocument.load(pdf),
    form = doc.getForm();
  expect(doc.getPageCount()).toBe(2);
  expect(form.getFields()).toHaveLength(fields.length);
  expect(form.getTextField("Full name").getText()).toBe("Nora Blake");
  expect(form.getTextField("Full name").isRequired()).toBe(true);
  expect(form.getDropdown("Session").getSelected()).toEqual(["Afternoon"]);
  expect(form.getCheckBox("Send workshop news").isChecked()).toBe(true);
  expect(form.getTextField("Learning goals").isMultiline()).toBe(true);
  const meta = await inspect(pdf);
  expect(validate(fields, meta.reserved)).toContain("already");
  const added = newControl(120, 1, "Text", meta.pages[1], [], meta.reserved);
  const revised = await inspect(await exportPdf(pdf, [added]));
  expect(revised.reserved).toContain("Full name");
  expect(revised.reserved).toContain(added.name);
});
it("stores accessible labels, reset defaults, text options and reader font resources", async () => {
  const { bytes, fields } = await example();
  fields[0] = {
    ...fields[0],
    value: "Jo",
    limit: 4,
    align: "center",
    tooltip: "Your full name",
    readOnly: true,
    required: false,
  };
  fields[2].value = "Evening";
  fields[4].value = "checked";
  const form = (
    await PDFDocument.load(await exportPdf(bytes, fields))
  ).getForm();
  const text = form.getTextField("Full name");
  expect(text.isReadOnly()).toBe(true);
  expect(text.getMaxLength()).toBe(4);
  expect(text.getAlignment()).toBe(TextAlignment.Center);
  expect(
    text.acroField.dict.lookup(PDFName.of("TU"), PDFHexString).decodeText(),
  ).toBe("Your full name");
  for (const name of ["Full name", "Session", "Send workshop news"]) {
    const dict = form.getField(name).acroField.dict;
    expect(dict.get(PDFName.of("DV"))?.toString()).toBe(
      dict.get(PDFName.of("V"))!.toString(),
    );
  }
  const fonts = form.acroForm.dict
    .lookup(PDFName.of("DR"), PDFDict)
    .lookup(PDFName.of("Font"), PDFDict);
  expect(fonts.has(PDFName.of("Helvetica"))).toBe(true);
});

it("validates all dropdown choices and character limits before export", async () => {
  const { fields } = await example();
  expect(validate([{ ...fields[2], choices: "Café\n東京" }], [])).toContain(
    "Session",
  );
  expect(validate([{ ...fields[0], value: "Jules", limit: 4 }], [])).toContain(
    "character limit",
  );
  expect(validate([{ ...fields[0], limit: 0 }], [])).toContain("32767");
  expect(validate([{ ...fields[5], value: "Café\nRésumé" }], [])).toBe("");
});

it("transfers physical dimensions between rotated pages and handles reversed corners", async () => {
  const doc = await PDFDocument.create();
  doc.addPage([500, 700]).setCropBox(450, 640, -400, -600);
  doc.addPage([1200, 800]).setRotation(degrees(270));
  const { pages } = await inspect(await doc.save());
  expect(pages[0]).toMatchObject({
    left: 50,
    bottom: 40,
    width: 400,
    height: 600,
  });
  const original = newControl(1, 0, "Text", pages[0], [], []);
  const moved = transfer({ ...original, x: 10, y: 20, w: 40, h: 10 }, 1, pages);
  expect(moved).toMatchObject({ page: 1, x: 5, y: 10, w: 20, h: 5 });
});
it("positions widgets inside a rotated crop box", async () => {
  const doc = await PDFDocument.create();
  const page = doc.addPage([600, 800]);
  page.setCropBox(10, 20, 500, 700);
  page.setRotation(degrees(90));
  const bytes = await doc.save();
  const { pages } = await inspect(bytes);
  const field = newControl(1, 0, "Text", pages[0], [], []);
  const pdf = await exportPdf(bytes, [{ ...field, x: 10, y: 20, w: 30, h: 5 }]);
  const parsed = await PDFDocument.load(pdf);
  const widget = parsed
    .getForm()
    .getTextField(field.name)
    .acroField.getWidgets()[0];
  expect(widget.getRectangle()).toEqual({
    x: 110,
    y: 90,
    width: 25,
    height: 210,
  });
  expect(widget.getAppearanceCharacteristics()?.getRotation()).toBe(90);
});
it("keeps controls within page bounds", () => {
  const r = constrain(
    { x: 90, y: -10, w: 35, h: -1 },
    { left: 0, bottom: 0, width: 500, height: 1000, rotation: 0 },
  );
  expect(r).toEqual({ x: 65, y: 0, w: 35, h: 1 });
});
