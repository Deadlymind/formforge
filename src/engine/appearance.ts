// How the contents of a text box look: readers show this picture until someone
// types into the box, and printers and flattened copies always show it.
import {
  AnnotationFlags,
  adjustDimsForRotation,
  appendBezierCurve,
  beginMarkedContent,
  beginText,
  clip,
  closePath,
  type Color,
  componentsToColor,
  drawCheckMark,
  drawImage,
  degrees,
  endMarkedContent,
  endPath,
  endText,
  fill,
  lineTo,
  moveTo,
  PDFArray,
  type PDFDocument,
  PDFDict,
  type PDFFont,
  PDFHexString,
  PDFName,
  PDFNumber,
  type PDFOperator,
  type PDFRef,
  PDFString,
  type PDFWidgetAnnotation,
  popGraphicsState,
  pushGraphicsState,
  rectangle,
  reduceRotation,
  type RGB,
  rgb,
  rotateInPlace,
  setDashPattern,
  setFillingColor,
  setFontAndSize,
  setLineWidth,
  setStrokingColor,
  setTextMatrix,
  showText,
  StandardFonts,
  stroke,
} from "pdf-lib";
import { type Align, clamp, type Typeface } from "./model";
import { type Fit, isWestern, leading, type Pen, roomIn, settle } from "./text";
import type { UnseenText } from "./unseen";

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

type Frame = { box: { width: number; height: number }; turn: 0 | 90 | 180 | 270; width: number; height: number; line?: Color; ground?: Color; border: number; style: string };
/** The size of a widget the way its contents stand, and what is drawn around them. */
function frameOf(widget: PDFWidgetAnnotation): Frame {
  const { width: across, height: up } = widget.getRectangle();
  const box = { width: Math.abs(across), height: Math.abs(up) };
  const look = widget.getAppearanceCharacteristics();
  const turn = reduceRotation((((look?.getRotation() ?? 0) % 360) + 360) % 360) as Frame["turn"];
  const line = componentsToColor(look?.getBorderColor());
  const given = widget.getBorderStyle();
  const old = widget.dict.lookup(PDFName.of("Border"));
  const last = old instanceof PDFArray && old.size() > 2 ? old.lookup(2) : undefined;
  const thick = given ? given.getWidth() : last instanceof PDFNumber ? last.asNumber() : 1;
  const style = given?.dict.lookup(PDFName.of("S"));
  return { box, turn, ...adjustDimsForRotation(box, turn), line, ground: componentsToColor(look?.getBackgroundColor()), border: line ? Math.max(0, thick) : 0, style: style instanceof PDFName ? style.decodeText() : "S" };
}
/** How wide the border of a widget is, or 0 if there is none. */
export const borderOf = (widget: PDFWidgetAnnotation): number => frameOf(widget).border;

function circle(x: number, y: number, radius: number): PDFOperator[] {
  const bend = radius * 0.5523;
  return [
    moveTo(x + radius, y),
    appendBezierCurve(x + radius, y + bend, x + bend, y + radius, x, y + radius),
    appendBezierCurve(x - bend, y + radius, x - radius, y + bend, x - radius, y),
    appendBezierCurve(x - radius, y - bend, x - bend, y - radius, x, y - radius),
    appendBezierCurve(x + bend, y - radius, x + radius, y - bend, x + radius, y),
    closePath(),
  ];
}

/** Paints ground and border. Nothing is begun that is not painted: a path left open here would swallow the letters that follow. */
function drawFrame({ turn, box, width, height, line, ground, border, style }: Frame, round = false): PDFOperator[] {
  const shape = (inset: number) => (round ? circle(width / 2, height / 2, Math.min(width, height) / 2 - inset) : [rectangle(inset, inset, width - 2 * inset, height - 2 * inset)]);
  const made = rotateInPlace({ ...box, rotation: turn });
  if (ground) made.push(pushGraphicsState(), setFillingColor(ground), ...shape(0), fill(), popGraphicsState());
  if (line && border) {
    made.push(pushGraphicsState(), setStrokingColor(line), setLineWidth(border));
    if (style === "D") made.push(setDashPattern([3], 0));
    made.push(...(style === "U" && !round ? [moveTo(0, border / 2), lineTo(width, border / 2)] : shape(border / 2)), stroke(), popGraphicsState());
  }
  return made;
}

/** Draws the ground, the border and the text of a text box or dropdown, and says how the text went in. */
export async function dress(doc: PDFDocument, widget: PDFWidgetAnnotation, writing: Writing, pen: Pen, unseen: UnseenText): Promise<Fit> {
  const frame = frameOf(widget);
  const { width, height, border, line: borderColor } = frame;
  const operators = drawFrame(frame);
  const { font, typeface, align, multiline } = writing;
  const color = writing.color ?? ink;
  // Letters whose accents come separately are the same letters, and mostly the built-in fonts have them.
  const text = writing.text.normalize("NFC");
  const western = isWestern(text.replace(/[\r\n\t]/g, " "));
  const measure = (part: string, size: number) => (western ? font.widthOfTextAtSize(part, size) : pen.measure(part, size, typeface));
  const inner = roomIn(width, height, border, writing);
  const fit = settle(text, writing.size, inner, measure);
  const { size, lines, cells } = fit;
  if (cells && border && borderColor) {
    operators.push(pushGraphicsState(), setStrokingColor(borderColor), setLineWidth(border));
    for (let at = 1; at < cells; at += 1) operators.push(moveTo((width * at) / cells, border), lineTo((width * at) / cells, height - border), stroke());
    operators.push(popGraphicsState());
  }
  const resources: { Font: Record<string, unknown>; XObject?: Record<string, unknown> } = { Font: { [font.name]: font.ref } };
  const [left, low] = [(width - inner.width) / 2, (height - inner.height) / 2];
  const startOf = (line: string) => left + (align === "left" ? 0 : Math.max(0, inner.width - measure(line, size)) / (align === "center" ? 2 : 1));
  const under = (at: number) => (multiline ? low + inner.height - size * (0.97 + at * leading) : (height - size * 0.71) / 2);

  operators.push(beginMarkedContent("Tx"), pushGraphicsState(), rectangle(border, border, width - 2 * border, height - 2 * border), clip(), endPath());
  if (text && western) {
    operators.push(beginText(), setFillingColor(color), setFontAndSize(font.name, size));
    const put = (part: string, x: number, y: number) => operators.push(setTextMatrix(1, 0, 0, 1, x, y), showText(font.encodeText(part)));
    if (cells) for (const [at, letter] of [...lines[0]].entries()) put(letter, (width * (at + 0.5)) / cells - measure(letter, size) / 2, under(0));
    else for (const [at, line] of lines.entries()) put(line, startOf(line), under(at));
    operators.push(endText());
  } else if (text) {
    const picture = await doc.embedPng(await pen.paint({ lines, size, width: inner.width, height: inner.height, color: hex(color), typeface, align, cells, middle: !multiline }));
    resources.XObject = { Letters: picture.ref };
    operators.push(...drawImage("Letters", { x: left, y: low, width: inner.width, height: inner.height, rotate: degrees(0), xSkew: degrees(0), ySkew: degrees(0) }));
    const known = (ref: PDFRef) => {
      const name = `Unseen${ref.objectNumber}`;
      resources.Font[name] = ref;
      return PDFName.of(name);
    };
    for (const [at, line] of lines.entries()) operators.push(...unseen.lay(line, { x: cells ? left : startOf(line), y: under(at), width: cells ? inner.width : Math.min(inner.width, measure(line, size)), size, turn: 0 }, known));
  }
  operators.push(popGraphicsState(), endMarkedContent());
  // pdf-lib types these as plain records.
  const form = doc.context.formXObject(operators, { BBox: [0, 0, frame.box.width, frame.box.height], Resources: resources as Parameters<typeof doc.context.obj>[0] });
  widget.setNormalAppearance(doc.context.register(form));
  widget.removeRolloverAppearance();
  widget.removeDownAppearance();
  return fit;
}

/** Draws a box or a round button twice, with its mark and without. `state` is what the PDF calls the first of them. */
export function dressTick(doc: PDFDocument, widget: PDFWidgetAnnotation, state: string, round: boolean, color: RGB = ink): void {
  const frame = frameOf(widget);
  const side = Math.min(frame.width, frame.height);
  const [x, y] = [frame.width / 2, frame.height / 2];
  const mark = round ? [pushGraphicsState(), setFillingColor(color), ...circle(x, y, side * 0.225), fill(), popGraphicsState()] : drawCheckMark({ x, y, size: side / 2, thickness: clamp(side / 10, 1, 3), color });
  const picture = (operators: PDFOperator[]) => doc.context.register(doc.context.formXObject([...drawFrame(frame, round), ...operators], { BBox: [0, 0, frame.box.width, frame.box.height] }));
  widget.dict.set(PDFName.of("AP"), doc.context.obj({ N: { [state]: picture(mark), Off: picture([]) } }));
}

/** Tells readers how to write what people type: font, size and colour. */
export function defaultAppearance(font: PDFFont, size: number, color: RGB = ink): PDFString {
  return PDFString.of(`${setFillingColor(color).toString()} ${setFontAndSize(font.name, size).toString()}`);
}

/**
 * Some readers write an answer anew, in the size that the field names, and would
 * cut off what only fits in smaller letters. So the size is left to them then,
 * with a note of the one that was meant.
 */
export function noteSize(dict: PDFDict, meant: number, fits: readonly Fit[]): void {
  const [style, note] = [PDFName.of("DA"), PDFName.of("FormForge")];
  const given = dict.lookup(style);
  if (!(given instanceof PDFString || given instanceof PDFHexString)) return;
  const small = meant > 0 && fits.some((one) => one.size < meant);
  if (!small && !dict.has(note)) return;
  dict.set(style, PDFString.of(given.decodeText().replace(/(\/\S+\s+)-?[\d.]+(\s+Tf)/, (_, font: string, end: string) => `${font}${small ? 0 : meant}${end}`)));
  if (small) dict.set(note, PDFNumber.of(meant));
  else dict.delete(note);
}

/** Readers look for the font of a field in the resources of the form, under the name that the field gives it. */
export function registerFont(doc: PDFDocument, font: PDFFont, name = font.name): void {
  const part = (parent: PDFDict, key: string) => {
    const name = PDFName.of(key);
    const found = parent.lookupMaybe(name, PDFDict);
    if (found) return found;
    const made = doc.context.obj({});
    parent.set(name, made);
    return made;
  };
  const fonts = part(part(doc.getForm().acroForm.dict, "DR"), "Font");
  const key = PDFName.of(name);
  if (!fonts.has(key)) fonts.set(key, font.ref);
}

export const isUnseen = (widget: PDFWidgetAnnotation) => widget.hasFlag(AnnotationFlags.Hidden) || widget.hasFlag(AnnotationFlags.NoView);
