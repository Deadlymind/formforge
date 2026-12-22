// Makes the fillable PDF: takes a PDF and a list of controls, and puts them on
// its pages as real form fields. The original pages are not redrawn.
import {
  AnnotationFlags,
  colorToComponents,
  degrees,
  drawRectangle,
  type PDFDocument,
  type PDFField,
  PDFHexString,
  PDFName,
  type PDFPage,
  type PDFRadioGroup,
  type PDFRef,
  PDFWidgetAnnotation,
  rotateInPlace,
} from "pdf-lib";
import { defaultAppearance, dress, fontBook, hex, ink, registerFont, ruled } from "./appearance";
import { captions } from "./caption";
import { type Control, choicesOf, type Geometry, isField, isTick, keyOf, PdfInputError, plain, toPoints, unique, validate } from "./model";
import { userPoint, userRect, widgetPlace } from "./page";
import { type FormField, inspect, loadPdf, readForm } from "./read";
import { isWestern, leading, type Pen, plainPen, wrap } from "./text";
import { UnseenText } from "./unseen";

type Fonts = ReturnType<typeof fontBook>;

/** Lines of a label, broken to its width. */
export const labelLines = (control: Control, width: number, pen: Pen): string[] => wrap(control.value, width + 0.5, (text) => pen.measure(text, control.font, control.typeface, control.bold));

async function printLabel(doc: PDFDocument, page: PDFPage, g: Geometry, control: Control, fonts: Fonts, unseen: UnseenText, pen: Pen): Promise<void> {
  const box = toPoints(control, g);
  const { font: size, typeface, bold, align } = control;
  const font = await fonts(typeface, bold);
  const lines = labelLines(control, box.w, pen);
  const western = isWestern(control.value.replace(/[\r\n]/g, " "));
  if (!western) {
    const height = lines.length * leading * size;
    const picture = await doc.embedPng(await pen.paint({ lines, size, width: box.w, height, color: hex(ink), typeface, bold, align }));
    page.drawImage(picture, { ...userPoint(box.x, box.y + height, g), width: box.w, height, rotate: degrees(g.rotation) });
  }
  lines.forEach((line, at) => {
    const width = Math.min(box.w, western ? font.widthOfTextAtSize(line, size) : pen.measure(line, size, typeface, bold));
    const room = align === "right" ? box.w - width : align === "center" ? (box.w - width) / 2 : 0;
    const place = userPoint(box.x + room, box.y + (at * leading + 0.97) * size, g);
    if (western) page.drawText(line, { ...place, size, font, color: ink, rotate: degrees(g.rotation) });
    else unseen.write(page, line, { ...place, width, size, turn: g.rotation });
  });
}

/** What readers show and speak for a field. */
const spokenName = (control: Control) => control.tooltip?.trim() || control.name.trim();

/** A signature field that is waiting to be signed. pdf-lib can only read these. */
function addSignature(doc: PDFDocument, page: PDFPage, g: Geometry, control: Control): void {
  const { context } = doc;
  const box = userRect(control, g);
  const border = control.outline ? 1 : 0;
  const dict = context.obj({
    Type: "Annot",
    Subtype: "Widget",
    FT: "Sig",
    T: PDFHexString.fromText(keyOf(control.name)),
    TU: PDFHexString.fromText(spokenName(control)),
    F: AnnotationFlags.Print,
    Ff: (control.required ? 2 : 0) | (control.readOnly ? 1 : 0),
    Rect: [box.x, box.y, box.x + box.width, box.y + box.height],
    P: page.ref,
    MK: { R: g.rotation, ...(border ? { BC: colorToComponents(ruled) } : {}) },
    BS: { W: border },
  });
  const widget = PDFWidgetAnnotation.fromDict(dict);
  const [width, height] = g.rotation % 180 ? [box.height, box.width] : [box.width, box.height];
  const flat = { rotate: degrees(0), xSkew: degrees(0), ySkew: degrees(0) };
  const look = [...rotateInPlace({ width: box.width, height: box.height, rotation: g.rotation as 0 | 90 | 180 | 270 }), ...(border ? drawRectangle({ x: 0.5, y: 0.5, width: width - 1, height: height - 1, borderWidth: 1, color: undefined, borderColor: ruled, ...flat }) : [])];
  widget.setNormalAppearance(context.register(context.formXObject(look, { BBox: [0, 0, box.width, box.height] })));
  const ref = context.register(dict);
  const { acroForm } = doc.getForm();
  acroForm.addField(ref);
  acroForm.dict.set(PDFName.of("SigFlags"), context.obj(1));
  page.node.addAnnot(ref);
}

export type BuildOptions = { pen?: Pen; title?: string; language?: string };
export async function buildPdf(bytes: Uint8Array, controls: readonly Control[], { pen = plainPen, title, language }: BuildOptions = {}): Promise<Uint8Array> {
  const doc = await loadPdf(bytes);
  const { pages, reserved } = inspect(doc);
  const problem = validate(controls, reserved);
  if (problem) throw new PdfInputError(problem.text.replace("{name}", problem.name));
  if (title) doc.setTitle(title);
  if (language) doc.setLanguage(language);
  const form = doc.getForm();
  const fonts = fontBook(doc);
  const unseen = new UnseenText(doc);
  const groups = new Map<string, { field: PDFRadioGroup; control: Control }>();
  const touched = new Set<number>();

  for (const one of [...controls.filter((other) => !isField(other)), ...captions(controls, pages, pen.measure)]) await printLabel(doc, doc.getPage(one.page), pages[one.page], one, fonts, unseen, pen);
  for (const control of controls.filter(isField)) {
    const page = doc.getPage(control.page);
    const g = pages[control.page];
    touched.add(control.page);
    const name = keyOf(control.name);
    const place = { ...widgetPlace(control, g, control.outline ? 1 : 0), borderColor: control.outline ? ruled : undefined, textColor: ink, backgroundColor: undefined };
    if (control.kind === "Signature") {
      addSignature(doc, page, g, control);
      continue;
    }
    if (isTick(control)) {
      const field = control.kind === "Radio" ? (groups.get(name)?.field ?? form.createRadioGroup(name)) : form.createCheckBox(name);
      if ("select" in field) {
        if (!groups.has(name)) groups.set(name, { field, control });
        field.addOptionToPage(control.choices.trim(), page, place);
      } else field.addToPage(page, place);
      // Boxes are see-through: on a scan, the printed box below has to stay visible.
      const widget = field.acroField.getWidgets().at(-1);
      widget?.getOrCreateAppearanceCharacteristics().dict.delete(PDFName.of("BG"));
      if (!control.outline) widget?.getOrCreateAppearanceCharacteristics().dict.delete(PDFName.of("BC"));
      field.updateAppearances();
      if (control.value) {
        if ("select" in field) field.select(control.choices.trim());
        else field.check();
      }
      if ("check" in field) finish(field, control);
      continue;
    }

    const font = await fonts(control.typeface);
    registerFont(doc, font);
    const field = control.kind === "Dropdown" ? form.createDropdown(name) : form.createTextField(name);
    field.addToPage(page, { ...place, font });
    const { acroField } = field;
    if ("setOptions" in field) {
      field.setOptions(choicesOf(control.choices));
    } else {
      if (control.kind === "Paragraph") field.enableMultiline();
      if (control.limit) field.setMaxLength(control.limit);
      if (control.comb && control.limit && control.kind === "Text") field.enableCombing();
      acroField.dict.set(PDFName.of("Q"), doc.context.obj(control.align === "right" ? 2 : control.align === "center" ? 1 : 0));
    }
    const value = control.kind === "Dropdown" && !choicesOf(control.choices).includes(control.value) ? "" : control.value;
    if (value) acroField.dict.set(PDFName.of("V"), PDFHexString.fromText(value));
    acroField.dict.set(PDFName.of("DA"), defaultAppearance(font, control.font));
    const writing = { text: value, font, typeface: control.typeface, size: control.font, align: control.align, multiline: control.kind === "Paragraph", cells: control.comb && control.kind === "Text" ? control.limit : undefined };
    for (const widget of acroField.getWidgets()) await dress(doc, widget, writing, pen);
    finish(field, control);
  }
  for (const { field, control } of groups.values()) finish(field, control);
  unseen.finish();
  // Fields are visited in the order of the list, not in one the reader works out.
  for (const index of touched) doc.getPage(index).node.set(PDFName.of("Tabs"), PDFName.of("W"));
  if (touched.size) form.acroForm.dict.set(PDFName.of("FormForge"), doc.context.obj(1));
  return doc.save({ updateFieldAppearances: false });
}

/** The settings that all fields share, once their value is in place. */
function finish(field: PDFField, control: Control): void {
  const { dict } = field.acroField;
  dict.set(PDFName.of("TU"), PDFHexString.fromText(spokenName(control)));
  if (control.required && !control.readOnly) field.enableRequired();
  if (control.readOnly) field.enableReadOnly();
  // Readers go back to DV when a form is cleared, apart from its present value.
  const value = dict.get(PDFName.of("V"));
  if (value) dict.set(PDFName.of("DV"), value);
}

/** Whether a field that is already in a PDF can be taken over without losing anything. */
export function canAdopt(field: FormField): boolean {
  const simple = field.kind === "Radio" ? field.places.length > 0 : field.places.length === 1;
  // A list may hand on codes instead of the words it shows. Whoever reads those codes still needs them.
  const spoken = field.kind !== "Dropdown" || field.options.every((one) => one.value === one.label);
  return simple && spoken && !field.scripted && !field.secret && !field.open && !["Button", "List"].includes(field.kind) && !!field.name && !field.name.includes(".") && field.places.every((place) => !place.hidden);
}

/** Lifts the fields of a PDF off its pages and turns them into controls that can be edited. */
export async function adopt(bytes: Uint8Array): Promise<{ bytes: Uint8Array; controls: Control[] }> {
  const doc = await loadPdf(bytes);
  const { fields } = readForm(doc);
  const controls: Control[] = [];
  const lifted = fields.filter(canAdopt);
  const names = new Set(fields.filter((field) => !canAdopt(field)).map((field) => field.name));
  for (const field of lifted) {
    const spelling = keyOf(field.label) === field.name ? field.label : field.name;
    // Files that were joined have the same names again.
    const name = names.has(field.name) ? unique(spelling, [], [...names]) : spelling;
    names.add(keyOf(name));
    for (const place of field.places) {
      const kind = field.kind as Control["kind"];
      const option = field.options.find((one) => one.value === place.state);
      controls.push({
        ...plain,
        ...place.rect,
        id: controls.length + 1,
        page: place.page,
        kind,
        name,
        tooltip: field.label && field.label !== spelling ? field.label : undefined,
        value: kind === "Radio" ? (field.value[0] === place.state ? "checked" : "") : kind === "Checkbox" ? (field.value.length ? "checked" : "") : kind === "Signature" ? "" : (field.value[0] ?? ""),
        choices: kind === "Radio" ? (option?.label ?? "") : kind === "Dropdown" ? field.options.map((one) => one.label).join("\n") : "",
        required: field.required && !field.readOnly,
        readOnly: field.readOnly,
        outline: place.outline,
        font: field.size ? Math.min(36, Math.max(6, field.size)) : 11,
        typeface: field.typeface,
        align: field.align,
        limit: field.limit,
        comb: field.comb && !!field.limit,
      });
    }
  }
  // Keep the order in which the widgets stand on their pages: it is the order of the Tab key.
  const { acroForm } = doc.getForm();
  const order = new Map<object, number>();
  doc.getPages().forEach((page, index) => {
    const annotations = page.node.Annots();
    for (let at = 0; annotations && at < annotations.size(); at += 1) order.set(annotations.lookup(at) as object, index * 1e6 + at);
  });
  const dicts = lifted.flatMap((field) => field.places.map((place) => place.dict));
  const sorted = controls.map((control, at) => ({ control, at: order.get(dicts[at]) ?? 0 })).sort((a, b) => a.at - b.at);

  const roots = new Set<PDFRef>(lifted.flatMap((field) => (field.ref ? [field.ref] : [])));
  const list = acroForm.Fields();
  for (let at = (list?.size() ?? 0) - 1; list && at >= 0; at -= 1) if (roots.has(list.get(at) as PDFRef)) list.remove(at);
  const gone = new Set<object>(dicts);
  for (const page of doc.getPages()) {
    const annotations = page.node.Annots();
    for (let at = (annotations?.size() ?? 0) - 1; annotations && at >= 0; at -= 1) if (gone.has(annotations.lookup(at) as object)) annotations.remove(at);
  }
  return { bytes: await doc.save({ updateFieldAppearances: false }), controls: sorted.map(({ control }, at) => ({ ...control, id: at + 1 })) };
}
