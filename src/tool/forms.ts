import {
  PDFDocument,
  PDFDict,
  PDFName,
  PDFHexString,
  PDFOperator,
  PDFOperatorNames,
  PDFSignature,
  type PDFDropdown,
  StandardFonts,
  StandardFontEmbedder,
  TextAlignment,
  degrees,
  drawImage,
  drawObject,
  rotateInPlace,
  rgb,
  type PDFPage,
} from "pdf-lib";
import { english, sampleFields, sampleLines, type Copy } from "./sample";

export class PdfInputError extends Error {}

export const kinds = ["Text", "Paragraph", "Checkbox", "Dropdown"] as const;
export type Kind = (typeof kinds)[number];
export type Rect = { x: number; y: number; w: number; h: number };
export interface Control extends Rect {
  id: number;
  page: number;
  kind: Kind;
  name: string;
  choices: string;
  value: string;
  required: boolean;
  outline: boolean;
  font: number;
  nameKey?: string;
  choiceKeys?: string[];
  align?: "left" | "center" | "right";
  limit?: number;
  tooltip?: string;
  readOnly?: boolean;
}
export type Geometry = {
  left: number;
  bottom: number;
  width: number;
  height: number;
  rotation: number;
};

export const clamp = (v: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(v, hi));
export const round = (v: number) => Math.round(v * 100) / 100;
export function geometry(page: PDFPage): Geometry {
  // PDF rectangles can be encoded with either pair of opposite corners.
  function normalize(box: ReturnType<PDFPage["getCropBox"]>) {
    return {
      x: Math.min(box.x, box.x + box.width),
      y: Math.min(box.y, box.y + box.height),
      width: Math.abs(box.width),
      height: Math.abs(box.height),
    };
  }
  const crop = normalize(page.getCropBox()),
    media = normalize(page.getMediaBox());
  const left = Math.max(crop.x, media.x),
    bottom = Math.max(crop.y, media.y);
  const width = Math.min(crop.x + crop.width, media.x + media.width) - left;
  const height =
    Math.min(crop.y + crop.height, media.y + media.height) - bottom;
  const rotation = ((page.getRotation().angle % 360) + 360) % 360;
  if (
    ![left, bottom, width, height, rotation].every(Number.isFinite) ||
    rotation % 90 !== 0 ||
    Math.min(width, height) < 10 ||
    Math.max(width, height) > 50000
  )
    throw new PdfInputError("The page dimensions or rotation are unsupported.");
  return { left, bottom, width, height, rotation };
}
export function display(g: Geometry) {
  return g.rotation % 180 === 90
    ? { width: g.height, height: g.width }
    : { width: g.width, height: g.height };
}
export function constrain(rect: Rect, g: Geometry) {
  const dims = display(g);
  const w = clamp(rect.w, Math.min(100, 1000 / dims.width), 100);
  const h = clamp(rect.h, Math.min(100, 1000 / dims.height), 100);
  return { x: clamp(rect.x, 0, 100 - w), y: clamp(rect.y, 0, 100 - h), w, h };
}
// Preserve the physical size and margins of a field when changing pages.
export function transfer(
  field: Control,
  page: number,
  pages: Geometry[],
): Control {
  const from = display(pages[field.page]);
  const to = display(pages[page]);
  return {
    ...field,
    page,
    ...constrain(
      {
        x: (field.x * from.width) / to.width,
        y: (field.y * from.height) / to.height,
        w: (field.w * from.width) / to.width,
        h: (field.h * from.height) / to.height,
      },
      pages[page],
    ),
  };
}
// Visible coordinates are percentages of the rotated crop box, measured from its upper left.
// A pdf-lib widget is anchored at the lower-left corner of its own unrotated contents.
export function position(rect: Rect, g: Geometry, border = 0) {
  const dims = display(g);
  const left = (rect.x / 100) * dims.width;
  const bottom = ((rect.y + rect.h) / 100) * dims.height;
  const width = (rect.w / 100) * dims.width - border,
    height = (rect.h / 100) * dims.height - border;
  const b = border / 2;
  const anchor =
    g.rotation === 0
      ? [left + b, g.height - bottom + b]
      : g.rotation === 90
        ? [bottom - b, left + b]
        : g.rotation === 180
          ? [g.width - left - b, bottom - b]
          : [g.width - bottom + b, g.height - left - b];
  return {
    x: g.left + anchor[0],
    y: g.bottom + anchor[1],
    width,
    height,
    rotate: degrees(g.rotation),
    borderWidth: border,
  };
}
export function options(field: Control) {
  return [
    ...new Set(
      field.choices
        .split("\n")
        .map((v) => v.trim())
        .filter(Boolean),
    ),
  ];
}
// pdf-lib declares the same font name with two distinct enum types.
const winAnsi = StandardFontEmbedder.for(
  "Helvetica" as Parameters<typeof StandardFontEmbedder.for>[0],
).encoding;
export function validate(
  all: Control[],
  reserved: string[],
  displayName: (field: Control) => string = (field) => field.name,
) {
  const names = new Set(reserved.map((s) => s.split(".")[0]));
  const labels = new Set(names);
  for (const f of all) {
    const name = f.name.trim();
    const label = displayName(f).trim();
    if (!name || /[.\n\r]/.test(name))
      return "Give each field a name without periods or line breaks.";
    if (names.has(name) || labels.has(label))
      return "“" + label + "” is already in the document. Choose a unique name.";
    names.add(name);
    labels.add(label);
    if (
      f.limit !== undefined &&
      (!Number.isInteger(f.limit) || f.limit < 1 || f.limit > 32767)
    )
      return "Enter a character limit from 1 to 32767.";
    if (f.limit && f.value.length > f.limit)
      return "The initial text exceeds the character limit for “" + label + "”.";
    if (f.kind === "Dropdown" && !options(f).length)
      return "Add at least one choice to “" + label + "”.";
    const text = f.kind === "Dropdown" ? options(f).join("") : f.value;
    for (const char of text) {
      if (f.kind === "Paragraph" && (char === "\n" || char === "\r")) continue;
      if (!winAnsi.canEncodeUnicodeCodePoint(char.codePointAt(0)!))
        return (
          "Use Western European characters in the initial value or choices for “" +
          label +
          "”."
        );
    }
  }
  return "";
}
export function unique(seed: string, fields: Control[], taken: string[]) {
  const names = new Set([
    ...fields.map((f) => f.name.trim()),
    ...taken.map((v) => v.split(".")[0]),
  ]);
  const base = seed.trim().replace(/[.\r\n]/g, " ") || "Field";
  for (let index = 1; ; index++) {
    const suffix = " " + index;
    const candidate = base.slice(0, 90 - suffix.length).trimEnd() + suffix;
    if (!names.has(candidate)) return candidate;
  }
}
export function newControl(
  id: number,
  page: number,
  kind: Kind,
  geom: Geometry,
  fields: Control[],
  taken: string[],
): Control {
  const dims = display(geom);
  const w =
    kind === "Checkbox"
      ? (21 / dims.width) * 100
      : Math.min(72, (208 / dims.width) * 100);
  const h =
    ((kind === "Checkbox" ? 21 : kind === "Paragraph" ? 80 : 30) /
      dims.height) *
    100;
  let box = constrain({ x: 8, y: 10, w, h }, geom);
  const existing = fields.filter((f) => f.page === page);
  for (let y = 16; y < 96; y += 5) {
    const candidate = constrain({ ...box, y }, geom);
    if (
      !existing.some(
        (f) =>
          candidate.x < f.x + f.w &&
          candidate.x + candidate.w > f.x &&
          candidate.y < f.y + f.h &&
          candidate.y + candidate.h > f.y,
      )
    ) {
      box = candidate;
      break;
    }
  }
  return {
    id,
    page,
    kind,
    ...box,
    name: unique(kind, fields, taken),
    nameKey: kind,
    required: false,
    outline: true,
    value: "",
    choices: "First option\nSecond option",
    choiceKeys: kind === "Dropdown" ? ["First option", "Second option"] : undefined,
    font: 11,
  };
}

export async function inspect(bytes: Uint8Array) {
  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(bytes, { updateMetadata: false });
  } catch {
    throw new PdfInputError(
      "Could not open this PDF. Choose an intact, unencrypted document.",
    );
  }
  if (doc.getPageCount() > 300 || doc.getPageCount() < 1)
    throw new PdfInputError("Choose a PDF with 1 to 300 pages.");
  if (doc.catalog.AcroForm()?.has(PDFName.of("XFA")))
    throw new PdfInputError("Dynamic XFA forms are unsupported. Start with a regular PDF.");
  const form = doc.getForm();
  const existing = form.getFields();
  if (existing.some((f) => f instanceof PDFSignature))
    throw new PdfInputError(
      "This PDF contains signature fields. Use an unsigned copy without signature fields to avoid invalidating a signature.",
    );
  return {
    pages: doc.getPages().map(geometry),
    reserved: existing.map((f) => f.getName()),
  };
}
export interface FieldPresentation {
  label: string;
  choices?: Map<string, string>;
}

// Canvas shapes scripts that Helvetica cannot encode. Only the displayed
// label is painted. The PDF still has an interactive dropdown and Unicode
// option strings, with the original export values and reset behavior.
async function labelImage(
  doc: PDFDocument, text: string, size: number, width: number,
  bold: boolean, color: string, copy: Copy,
) {
  const canvas = document.createElement("canvas");
  canvas.lang = copy.lang;
  const ctx = canvas.getContext("2d")!;
  const font = (bold ? "bold " : "") + size + "px Arial, sans-serif";
  ctx.font = font;
  const measured = Math.max(1, ctx.measureText(text).width);
  const scale = Math.min(1, width / measured);
  canvas.width = Math.ceil(4 * measured * scale);
  canvas.height = Math.ceil(4 * size * scale * 2);
  ctx.scale(4 * scale, 4 * scale);
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.direction = copy.rtl ? "rtl" : "ltr";
  ctx.textAlign = "left";
  ctx.fillText(text, 0, size * 1.35);
  const image = await doc.embedPng(canvas.toDataURL("image/png"));
  return { image, width: canvas.width / 4, height: canvas.height / 4 };
}

async function dropdownAppearance(
  doc: PDFDocument, field: PDFDropdown, value: string, f: Control,
  page: PDFPage, copy: Copy,
) {
  const widget = field.acroField.getWidgets()[0];
  const rect = widget.getRectangle();
  const rotation = geometry(page).rotation as 0 | 90 | 180 | 270;
  const size = rotation % 180 ? { width: rect.height, height: rect.width } : rect;
  const label = await labelImage(doc, value, Math.min(f.font, size.height * 0.6),
    Math.max(1, size.width - 6), false, "#142447", copy);
  const base = widget.getNormalAppearance();
  const appearance = doc.context.formXObject([
    drawObject("Base"),
    ...rotateInPlace({ ...rect, rotation }),
    ...drawImage("Label", {
      x: copy.rtl ? size.width - label.width - 3 : 3,
      y: (size.height - label.height) / 2,
      width: label.width, height: label.height,
      rotate: degrees(0), xSkew: degrees(0), ySkew: degrees(0),
    }),
  ], {
    BBox: [0, 0, rect.width, rect.height],
    Resources: { XObject: { Base: base, Label: label.image.ref } },
  });
  widget.setNormalAppearance(doc.context.register(appearance));
}

export async function exportPdf(
  bytes: Uint8Array, fields: Control[],
  presentation?: Map<number, FieldPresentation>, copy: Copy = english,
) {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const form = doc.getForm();
  const error = validate(
    fields,
    form.getFields().map((f) => f.getName()),
  );
  if (error) throw Error(error);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  // Widget appearance streams include their font, but readers also need it
  // in the AcroForm resources when they regenerate the appearance after typing.
  function resources(parent: PDFDict, key: string) {
    const name = PDFName.of(key);
    const existing = parent.lookupMaybe(name, PDFDict);
    if (existing) return existing;
    const dictionary = doc.context.obj({});
    parent.set(name, dictionary);
    return dictionary;
  }
  const fonts = resources(resources(form.acroForm.dict, "DR"), "Font");
  const fontKey = PDFName.of(font.name);
  if (!fonts.has(fontKey)) fonts.set(fontKey, font.ref);
  for (const f of fields) {
    const name = f.name.trim();
    const labels = presentation?.get(f.id);
    const page = doc.getPage(f.page);
    const opts = {
      ...position(f, geometry(page), f.outline ? 1 : 0),
      borderColor: rgb(0.38, 0.48, 0.62),
      textColor: rgb(0.08, 0.14, 0.23),
      backgroundColor: undefined,
    };
    const field =
      f.kind === "Checkbox"
        ? form.createCheckBox(name)
        : f.kind === "Dropdown"
          ? form.createDropdown(name)
          : form.createTextField(name);
    field.acroField.dict.set(
      PDFName.of("TU"),
      PDFHexString.fromText(f.tooltip?.trim() || labels?.label || name),
    );
    if (f.required) field.enableRequired();
    if (f.readOnly) field.enableReadOnly();
    if ("check" in field) {
      field.addToPage(page, opts);
      if (f.value === "checked") field.check();
    } else {
      const translated = labels?.choices?.get(f.value);
      if ("setOptions" in field) {
        const choices = options(f);
        field.setOptions(choices);
        if (!translated && f.value && choices.includes(f.value)) field.select(f.value);
      } else {
        if (f.kind === "Paragraph") field.enableMultiline();
        if (f.limit) field.setMaxLength(f.limit);
        field.setAlignment(
          f.align === "right"
            ? TextAlignment.Right
            : f.align === "center"
              ? TextAlignment.Center
              : TextAlignment.Left,
        );
        if (f.value) field.setText(f.value);
      }
      field.addToPage(page, { ...opts, font });
      field.setFontSize(f.font);
      field.updateAppearances(font);
      if ("setOptions" in field && labels?.choices?.size) {
        field.acroField.setOptions(options(f).map((key) => ({
          value: PDFHexString.fromText(key),
          display: PDFHexString.fromText(labels.choices?.get(key) ?? key),
        })));
        if (translated) {
          field.acroField.dict.set(PDFName.of("V"), PDFHexString.fromText(f.value));
          await dropdownAppearance(doc, field, translated, f, page, copy);
        }
      }
    }
    // Readers use DV when resetting a form, separately from its current value.
    const value = field.acroField.dict.get(PDFName.of("V"));
    if (value) field.acroField.dict.set(PDFName.of("DV"), value);
  }
  return doc.save({ updateFieldAppearances: false });
}

export async function example(copy: Copy = english) {
  const title = copy.word("Workshop registration");
  const pages = [sampleLines(0, copy), sampleLines(1, copy)];
  const doc = await PDFDocument.create();
  doc.setTitle(title);
  doc.setLanguage(copy.lang);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  for (const [index, lines] of pages.entries()) {
    const p = doc.addPage([612, 792]);
    p.drawRectangle({ x: 0, y: 626, width: 612, height: 166, color: rgb(0.1, 0.28, 0.7) });
    for (let j = 0; j < 7; j++) {
      p.drawCircle({
        x: 488 + 19 * j, y: 778 - 10 * j, size: 77 - j * 2,
        borderWidth: 10,
        borderColor: j % 2 === 0 ? rgb(0.68, 0.93, 0.83) : rgb(0.47, 0.71, 0.98),
      });
    }
    if (!index) {
      p.drawRectangle({ x: 48, y: 144, width: 516, height: 98, color: rgb(0.95, 0.97, 1) });
    }
    p.drawRectangle({ x: 48, y: 85, width: 516, height: 1, color: rgb(0.89, 0.92, 0.99) });
    for (const line of lines) {
      const { text, x, y, width, color } = line;
      if (Array.from(text).every((char) => winAnsi.canEncodeUnicodeCodePoint(char.codePointAt(0)!))) {
        const font = line.bold ? bold : regular;
        const size = Math.min(line.size, width / font.widthOfTextAtSize(text, 1));
        const channel = (start: number) => Number.parseInt(color.slice(start, start + 2), 16) / 255;
        p.drawText(text, {
          x: line.right ? x + width - font.widthOfTextAtSize(text, size) : x,
          y: 792 - y, font, size, color: rgb(channel(1), channel(3), channel(5)),
        });
      } else {
        const label = await labelImage(doc, text, line.size, width, line.bold, color, copy);
        // Provide the Unicode equivalent to readers that support ActualText.
        const properties = doc.context.obj({ ActualText: PDFHexString.fromText(text) });
        p.pushOperators(PDFOperator.of(PDFOperatorNames.BeginMarkedContentSequence, [
          PDFName.of("Span"), properties.toString(),
        ]));
        p.drawImage(label.image, {
          x: line.right ? x + width - label.width : x,
          y: 792 - y - label.height * 0.325,
          width: label.width, height: label.height,
        });
        p.pushOperators(PDFOperator.of(PDFOperatorNames.EndMarkedContent));
      }
    }
  }
  return { bytes: await doc.save(), fields: sampleFields() };
}
