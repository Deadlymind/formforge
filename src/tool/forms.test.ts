import { PDFDocument, degrees } from "pdf-lib";
import { expect, it } from "vitest";
import {
  constrain,
  example,
  exportPdf,
  inspect,
  newControl,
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
