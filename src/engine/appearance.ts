// How the contents of a text box look: readers show this picture until someone
// types into the box, and printers and flattened copies always show it.
import {
  AnnotationFlags,
  adjustDimsForRotation,
  beginMarkedContent,
  beginText,
  clip,
  componentsToColor,
  drawImage,
  drawRectangle,
  degrees,
  endMarkedContent,
  endPath,
  endText,
  lineTo,
  moveTo,
  type PDFDocument,
  PDFDict,
  type PDFFont,
  PDFName,
  type PDFOperator,
  PDFString,
  type PDFWidgetAnnotation,
  popGraphicsState,
  pushGraphicsState,
  rectangle,
  reduceRotation,
  type RGB,
  rgb,
  rotateInPlace,
  setFillingColor,
  setFontAndSize,
  setLineWidth,
  setStrokingColor,
  setTextMatrix,
  showText,
  StandardFonts,
  stroke,
} from "pdf-lib";
import type { Align, Typeface } from "./model";
import { isWestern, type Pen, wrap } from "./text";

export const ink = rgb(0.07, 0.09, 0.11);
export const ruled = rgb(0.4, 0.45, 0.45);
export const hex = (color: RGB) => `#${[color.red, color.green, color.blue].map((part) => Math.round(part * 255).toString(16).padStart(2, "0")).join("")}`;

/** The built-in fonts, each put into the document once, when it is needed. */
export function fontBook(doc: PDFDocument): (typeface: Typeface, bold?: boolean) => Promise<PDFFont> {
  const names: Record<Typeface, [StandardFonts, StandardFonts]> = {
    Helvetica: [StandardFonts.Helvetica, StandardFonts.HelveticaBold],
    Times: [StandardFonts.TimesRoman, StandardFonts.TimesRomanBold],
    Courier: [StandardFonts.Courier, StandardFonts.CourierBold],
  };
  const open = new Map<StandardFonts, Promise<PDFFont>>();
  return (typeface, bold = false) => {
    const name = names[typeface][bold ? 1 : 0];
    const font = open.get(name) ?? doc.embedFont(name);
    open.set(name, font);
    return font;
  };
}

export type Writing = {
  text: string;
  font: PDFFont;
  typeface: Typeface;
  /** 0 lets the text size itself to the box. */
  size: number;
  align: Align;
  multiline: boolean;
  /** One letter in each of so many boxes. */
  cells?: number;
  color?: RGB;
};

/** The size that fills a box without spilling, for fields that leave it open. */
function fitting(text: string, width: number, height: number, writing: Writing, measure: (text: string, size: number) => number): number {
  if (writing.cells) return Math.max(4, Math.min(height * 0.72, (width / writing.cells) * 1.1, 24));
  if (!writing.multiline) return Math.max(4, Math.min(height * 0.72, 24, (width * 12) / Math.max(1, measure(text, 12))));
  let size = 12;
  while (size > 5 && wrap(text, width, (line) => measure(line, size)).length * size * 1.2 > height) size -= 0.5;
  return size;
}

/** Draws the ground, the border and the text of a text box or dropdown. */
export async function dress(doc: PDFDocument, widget: PDFWidgetAnnotation, writing: Writing, pen: Pen): Promise<void> {
  const box = widget.getRectangle();
  const look = widget.getAppearanceCharacteristics();
  const turn = reduceRotation(look?.getRotation());
  const { width, height } = adjustDimsForRotation(box, turn);
  const borderColor = componentsToColor(look?.getBorderColor());
  const border = borderColor ? (widget.getBorderStyle()?.getWidth() ?? 1) : 0;
  const operators: PDFOperator[] = [
    ...rotateInPlace({ ...box, rotation: turn }),
    ...drawRectangle({ x: border / 2, y: border / 2, width: width - border, height: height - border, borderWidth: border, color: componentsToColor(look?.getBackgroundColor()), borderColor, rotate: degrees(0), xSkew: degrees(0), ySkew: degrees(0) }),
  ];
  const { font, typeface, align, multiline, cells } = writing;
  const color = writing.color ?? ink;
  if (cells && border && borderColor) {
    operators.push(pushGraphicsState(), setStrokingColor(borderColor), setLineWidth(border));
    for (let at = 1; at < cells; at += 1) operators.push(moveTo((width * at) / cells, border), lineTo((width * at) / cells, height - border), stroke());
    operators.push(popGraphicsState());
  }

  const edge = border + (cells ? 0 : 2);
  const inner = { width: Math.max(1, width - 2 * edge), height: Math.max(1, height - 2 * (multiline ? edge : border)) };
  const western = isWestern(writing.text.replace(/[\r\n]/g, " "));
  const measure = (text: string, size: number) => (western ? font.widthOfTextAtSize(text, size) : pen.measure(text, size, typeface));
  const size = writing.size || fitting(writing.text, inner.width, inner.height, writing, measure);
  const lines = multiline ? wrap(writing.text, inner.width, (line) => measure(line, size)) : [writing.text.replace(/\s*[\r\n]+\s*/g, " ")];
  const resources: { Font: Record<string, unknown>; XObject?: Record<string, unknown> } = { Font: { [font.name]: font.ref } };

  operators.push(beginMarkedContent("Tx"), pushGraphicsState(), rectangle(border, border, width - 2 * border, height - 2 * border), clip(), endPath());
  if (writing.text && western) {
    operators.push(beginText(), setFillingColor(color), setFontAndSize(font.name, size));
    const put = (text: string, x: number, y: number) => operators.push(setTextMatrix(1, 0, 0, 1, x, y), showText(font.encodeText(text)));
    if (cells) {
      [...lines[0]].slice(0, cells).forEach((letter, at) => {
        put(letter, (width * (at + 0.5)) / cells - measure(letter, size) / 2, (height - size * 0.71) / 2);
      });
    } else {
      lines.forEach((line, at) => {
        const room = inner.width - measure(line, size);
        put(line, edge + (align === "right" ? room : align === "center" ? room / 2 : 0), multiline ? height - edge - size * (0.93 + at * 1.2) : (height - size * 0.71) / 2);
      });
    }
    operators.push(endText());
  } else if (writing.text) {
    const picture = await doc.embedPng(await pen.paint({ lines, size, width: inner.width, height: inner.height, color: hex(color), typeface, align, cells, middle: !multiline }));
    resources.XObject = { Letters: picture.ref };
    operators.push(...drawImage("Letters", { x: (width - inner.width) / 2, y: (height - inner.height) / 2, width: inner.width, height: inner.height, rotate: degrees(0), xSkew: degrees(0), ySkew: degrees(0) }));
  }
  operators.push(popGraphicsState(), endMarkedContent());
  // pdf-lib types these as plain records.
  const form = doc.context.formXObject(operators, { BBox: [0, 0, box.width, box.height], Resources: resources as Parameters<typeof doc.context.obj>[0] });
  widget.setNormalAppearance(doc.context.register(form));
  widget.removeRolloverAppearance();
  widget.removeDownAppearance();
}

/** Tells readers how to write what people type: font, size and colour. */
export function defaultAppearance(font: PDFFont, size: number, color: RGB = ink): PDFString {
  return PDFString.of(`${setFillingColor(color).toString()} ${setFontAndSize(font.name, size).toString()}`);
}

/** Readers look for the font of a field in the resources of the form. */
export function registerFont(doc: PDFDocument, font: PDFFont): void {
  const part = (parent: PDFDict, key: string) => {
    const name = PDFName.of(key);
    const found = parent.lookupMaybe(name, PDFDict);
    if (found) return found;
    const made = doc.context.obj({});
    parent.set(name, made);
    return made;
  };
  const fonts = part(part(doc.getForm().acroForm.dict, "DR"), "Font");
  const key = PDFName.of(font.name);
  if (!fonts.has(key)) fonts.set(key, font.ref);
}

export const isUnseen = (widget: PDFWidgetAnnotation) => widget.hasFlag(AnnotationFlags.Hidden) || widget.hasFlag(AnnotationFlags.NoView);
