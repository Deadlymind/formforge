// Fills in a PDF form: puts answers and signatures into its fields, and prints
// them onto the page for good when the copy should no longer be changed.
import {
  concatTransformationMatrix,
  componentsToColor,
  degrees,
  drawCheckMark,
  drawObject,
  PDFArray,
  PDFDict,
  type PDFDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  type PDFPage,
  PDFRef,
  PDFStream,
  PDFWidgetAnnotation,
  popGraphicsState,
  pushGraphicsState,
  type RGB,
  rgb,
  StandardFonts,
} from "pdf-lib";
import { defaultAppearance, dress, fontBook, hex, ink, isUnseen, registerFont } from "./appearance";
import { inkIn } from "./ink";
import { type Geometry, type Rect, toPoints } from "./model";
import { geometryOf, userPoint } from "./page";
import { type FormField, inherited, loadPdf, readForm, textOf } from "./read";
import { isWestern, type Pen, plainPen } from "./text";

/** A drawn signature as a path on a pad 1000 wide and `height` tall, or a name that was typed. */
export type Signature = { path: string; height: number } | { typed: string };
/** By the key of a field, which is its name unless there are several of that name. */
export type Answers = Readonly<Record<string, readonly string[]>>;
export type FillOptions = {
  answers: Answers;
  signatures?: Readonly<Record<string, Signature>>;
  /** What a signed field says when it is read back, such as "Signed on 3 May 2027". */
  signedText?: string;
  /** Print everything onto the pages and take the fields away. */
  flatten?: boolean;
  pen?: Pen;
};

const key = (name: string) => PDFName.of(name);
/** The blue-black of a fountain pen. */
export const penInk = rgb(0.08, 0.12, 0.36);

/** Draws a signature into a rectangle of a page, upright for whoever looks at it. */
export async function drawSignature(doc: PDFDocument, page: PDFPage, g: Geometry, rect: Rect, signature: Signature, pen: Pen = plainPen): Promise<void> {
  const box = toPoints(rect, g);
  if ("path" in signature) {
    const { x, y, scale } = inkIn(box, signature.path);
    page.drawSvgPath(signature.path, { ...userPoint(x, y, g), scale, color: penInk, borderWidth: 0, rotate: degrees(g.rotation) });
    return;
  }
  const text = signature.typed.trim();
  if (!text) return;
  if (isWestern(text)) {
    const font = await doc.embedFont(StandardFonts.CourierBoldOblique);
    const size = Math.min(22, box.h * 0.6, (box.w * 0.92) / font.widthOfTextAtSize(text, 1));
    page.drawText(text, { ...userPoint(box.x + box.w * 0.04, box.y + box.h / 2 + size * 0.28, g), size, font, color: penInk, rotate: degrees(g.rotation) });
    return;
  }
  const size = Math.min(22, box.h * 0.6, (box.w * 0.92) / pen.measure(text, 1, "Courier", true));
  const picture = await doc.embedPng(await pen.paint({ lines: [text], size, width: box.w, height: box.h, color: hex(penInk), typeface: "Courier", bold: true, align: "left", middle: true }));
  page.drawImage(picture, { ...userPoint(box.x, box.y + box.h, g), width: box.w, height: box.h, rotate: degrees(g.rotation) });
}

/** The picture a widget shows right now. */
function presentLook(dict: PDFDict): PDFRef | undefined {
  const looks = dict.lookup(key("AP"));
  if (!(looks instanceof PDFDict)) return undefined;
  const entry = looks.get(key("N"));
  const normal = looks.lookup(key("N"));
  if (normal instanceof PDFStream) return entry instanceof PDFRef ? entry : undefined;
  if (!(normal instanceof PDFDict)) return undefined;
  const state = dict.lookup(key("AS"));
  const chosen = state instanceof PDFName ? normal.get(state) : undefined;
  return chosen instanceof PDFRef && normal.context.lookup(chosen) instanceof PDFStream ? chosen : undefined;
}

const numbers = (list: unknown): number[] => (list instanceof PDFArray ? Array.from({ length: list.size() }, (_, at) => list.lookup(at)).map((one) => (one instanceof PDFNumber ? one.asNumber() : 0)) : []);

/** Prints what a widget shows onto its page, exactly where a reader would show it. */
function printWidget(page: PDFPage, dict: PDFDict): void {
  const look = presentLook(dict);
  const stream = look && dict.context.lookup(look);
  const [x0, y0, x1, y1] = numbers(dict.lookup(key("Rect")));
  if (!look || !(stream instanceof PDFStream) || [x0, y0, x1, y1].some((one) => one === undefined)) return;
  const box = numbers(stream.dict.lookup(key("BBox")));
  const [left, low, right, high] = box.length === 4 ? box : [0, 0, Math.abs(x1 - x0), Math.abs(y1 - y0)];
  const given = numbers(stream.dict.lookup(key("Matrix")));
  const [a, b, c, d, e, f] = given.length === 6 ? given : [1, 0, 0, 1, 0, 0];
  // The reader fits the turned box of the picture into the rectangle of the widget.
  const corners = [
    [left, low],
    [right, low],
    [left, high],
    [right, high],
  ].map(([x, y]) => [a * x + c * y + e, b * x + d * y + f]);
  const across = corners.map(([x]) => x);
  const up = corners.map(([, y]) => y);
  const width = Math.max(...across) - Math.min(...across);
  const height = Math.max(...up) - Math.min(...up);
  if (!width || !height) return;
  const sx = Math.abs(x1 - x0) / width;
  const sy = Math.abs(y1 - y0) / height;
  const name = page.node.newXObject("Field", look);
  page.pushOperators(pushGraphicsState(), concatTransformationMatrix(sx, 0, 0, sy, Math.min(x0, x1) - Math.min(...across) * sx, Math.min(y0, y1) - Math.min(...up) * sy), drawObject(name), popGraphicsState());
}

function colorOf(field: FormField): RGB {
  const [, parts = "", how = ""] = (textOf(inherited(field.dict, "DA")) ?? "").match(/((?:[\d.]+\s+)+)(rg|g|k)\b/) ?? [];
  const color = how ? componentsToColor(parts.trim().split(/\s+/).map(Number)) : undefined;
  return color && "red" in color ? color : ink;
}

/** Boxes from programs that never drew a tick get one. */
function addTicks(doc: PDFDocument, field: FormField): void {
  for (const { dict, state = "Yes" } of field.places) {
    const looks = dict.lookup(key("AP"));
    if (looks instanceof PDFDict && looks.lookup(key("N")) instanceof PDFDict) continue;
    const widget = PDFWidgetAnnotation.fromDict(dict);
    const { width, height } = widget.getRectangle();
    const form = (operators: Parameters<typeof doc.context.formXObject>[0]) => doc.context.register(doc.context.formXObject(operators, { BBox: [0, 0, width, height] }));
    const mark = drawCheckMark({ x: width / 2, y: height / 2, size: Math.min(width, height) / 2, thickness: 1.5, color: ink });
    dict.set(key("AP"), doc.context.obj({ N: { [state]: form(mark), Off: form([]) } }));
  }
}

const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((one, at) => one === b[at]);

export async function fillPdf(bytes: Uint8Array, { answers, signatures = {}, signedText = "Signed", flatten = false, pen = plainPen }: FillOptions): Promise<Uint8Array> {
  const doc = await loadPdf(bytes);
  // This also drops the second, dynamic copy that some forms carry and that would now disagree.
  const { acroForm } = doc.getForm();
  const { fields } = readForm(doc);
  const pages = doc.getPages();
  const shapes = pages.map(geometryOf);
  const fonts = fontBook(doc);
  const signed: FormField[] = [];

  for (const field of fields) {
    const { dict, kind, key: own } = field;
    if (kind === "Button") continue;
    if (kind === "Signature") {
      const signature = signatures[own];
      if (!signature || field.value.length) continue;
      for (const place of field.places) {
        const page = pages[place.page];
        printWidget(page, place.dict);
        await drawSignature(doc, page, shapes[place.page], place.rect, signature, pen);
      }
      signed.push(field);
      continue;
    }
    const answer = answers[own] ?? field.value;
    const changed = !same(answer, field.value);
    if (kind === "Checkbox" || kind === "Radio") {
      if (!changed) continue;
      addTicks(doc, field);
      const state = answer[0];
      dict.set(key("V"), key(state ?? "Off"));
      for (const place of field.places) place.dict.set(key("AS"), key(place.state === state && state !== undefined ? state : "Off"));
      continue;
    }

    const bare = field.places.some((place) => !presentLook(place.dict));
    if (!changed && !(bare && field.value.length)) continue;
    if (changed) {
      const texts = answer.map((one) => PDFHexString.fromText(one));
      if (!texts.length) dict.delete(key("V"));
      else dict.set(key("V"), texts.length > 1 ? doc.context.obj(texts) : texts[0]);
      // These would still hold the old answer.
      dict.delete(key("RV"));
      dict.delete(key("I"));
    }
    const font = await fonts(field.typeface);
    if (!/\/\S+\s+-?[\d.]+\s+Tf/.test(textOf(inherited(dict, "DA") ?? acroForm.dict.lookup(key("DA"))) ?? "")) {
      registerFont(doc, font);
      dict.set(key("DA"), defaultAppearance(font, field.size));
    }
    const shown = answer.map((one) => field.options.find((option) => option.value === one)?.label ?? one).join(kind === "List" ? "\n" : " ");
    const writing = { text: field.secret ? "*".repeat(shown.length) : shown, font, typeface: field.typeface, size: field.size, align: field.align, multiline: kind === "Paragraph" || kind === "List", cells: field.comb ? field.limit : undefined, color: colorOf(field) };
    for (const place of field.places) await dress(doc, PDFWidgetAnnotation.fromDict(place.dict), writing, pen);
  }

  // The signature is on the paper now. What is left of the field only says so.
  const gone = new Set<PDFDict>();
  for (const field of signed) {
    for (const place of field.places) gone.add(place.dict);
    const { dict } = field;
    for (const name of ["Type", "Subtype", "Rect", "AP", "AS", "MK", "BS", "P", "F", "Kids", "Lock", "SV"]) dict.delete(key(name));
    dict.set(key("FT"), key("Tx"));
    dict.set(key("Ff"), doc.context.obj(1));
    dict.set(key("V"), PDFHexString.fromText(signedText));
  }
  if (signed.length && !fields.some((field) => field.kind === "Signature" && !signed.includes(field))) acroForm.dict.delete(key("SigFlags"));

  for (const page of pages) {
    const annotations = page.node.lookup(key("Annots"));
    if (!(annotations instanceof PDFArray)) continue;
    const drop: number[] = [];
    for (let at = 0; at < annotations.size(); at += 1) {
      const dict = annotations.lookup(at);
      if (!(dict instanceof PDFDict)) continue;
      if (gone.has(dict)) drop.push(at);
      else if (flatten && dict.lookup(key("Subtype")) === key("Widget")) {
        const button = fields.some((field) => field.kind === "Button" && field.places.some((place) => place.dict === dict));
        if (!button && !isUnseen(PDFWidgetAnnotation.fromDict(dict))) printWidget(page, dict);
        drop.push(at);
      }
    }
    for (const at of drop.reverse()) annotations.remove(at);
  }
  if (flatten) {
    // The answers are on the paper now. Nothing is left of the fields, not even what they kept out of sight.
    for (const { ref, places } of fields) for (const one of [ref, ...places.map((place) => place.ref)]) if (one) doc.context.delete(one);
    doc.catalog.delete(key("AcroForm"));
  }
  return doc.save({ updateFieldAppearances: false });
}
