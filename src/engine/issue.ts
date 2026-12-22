// Turns drawings, pictures and nothing at all into PDF pages to put fields on.
import { degrees, type PDFDocument as Doc, PDFDocument, PDFString, rgb } from "pdf-lib";
import type { Composed } from "./compose";
import { type Drawing, labelsOf, shapeOf } from "./drawing";
import { drawSignature, type Signature } from "./fill";
import type { Control } from "./model";
import { plainPen } from "./text";
import { UnseenText } from "./unseen";
import { type BuildOptions, buildPdf } from "./write";

const green = rgb(0.086, 0.251, 0.184);
const pale = rgb(0.5, 0.64, 0.55);

async function blank(width: number, height: number): Promise<{ doc: Doc; page: ReturnType<Doc["addPage"]> }> {
  const doc = await PDFDocument.create();
  doc.setProducer("FormForge");
  doc.setCreator("FormForge");
  return { doc, page: doc.addPage([width, height]) };
}

/** An empty page, to build a form from nothing. */
export async function blankPdf(width = 595.28, height = 841.89): Promise<Uint8Array> {
  const { doc } = await blank(width, height);
  return doc.save();
}

function rule(page: ReturnType<Doc["addPage"]>, drawing: Drawing): void {
  const up = (y: number, h = 0) => drawing.height - y - h;
  for (const bar of drawing.bars) page.drawRectangle({ x: bar.x, y: up(bar.y, bar.h), width: bar.w, height: bar.h, color: bar.faint ? pale : green });
  for (const box of drawing.boxes) page.drawRectangle({ x: box.x, y: up(box.y, box.h), width: box.w, height: box.h, borderColor: green, borderWidth: 0.9 });
  for (const one of drawing.rounds) page.drawEllipse({ x: one.x + one.w / 2, y: up(one.y + one.h / 2), xScale: one.w / 2, yScale: one.h / 2, borderColor: green, borderWidth: 0.9 });
}

/** A drawing as a PDF with real text and lines, and without any fields. */
export async function printDrawing(drawing: Drawing, { pen = plainPen, ...options }: BuildOptions = {}): Promise<Uint8Array> {
  const { doc, page } = await blank(drawing.width, drawing.height);
  rule(page, drawing);
  return buildPdf(await doc.save(), labelsOf(drawing.prints, drawing, pen.measure), { pen, ...options });
}

export type Issued = { /** The page with its rules, for the editor. */ base: Uint8Array; controls: Control[]; /** The finished form. */ bytes: Uint8Array };
/** The finished form of a composed page, signed by whoever made it. */
export async function issue(composed: Composed, signature: Signature | undefined, { pen = plainPen, ...options }: BuildOptions = {}): Promise<Issued> {
  const { doc, page } = await blank(composed.width, composed.height);
  rule(page, composed);
  const g = shapeOf(composed);
  const { seal, link } = composed;
  if (signature) await drawSignature(doc, page, g, { x: (seal.x * 100) / g.width, y: (seal.y * 100) / g.height, w: (seal.w * 100) / g.width, h: (seal.h * 100) / g.height }, signature, pen);
  if (link) {
    const low = composed.height - link.y - link.h;
    const note = doc.context.obj({ Type: "Annot", Subtype: "Link", Rect: [link.x, low, link.x + link.w, low + link.h], Border: [0, 0, 0], A: { S: "URI", URI: PDFString.of(link.to) } });
    page.node.addAnnot(doc.context.register(note));
  }
  const base = await doc.save();
  return { base, controls: composed.controls, bytes: await buildPdf(base, composed.controls, { pen, ...options }) };
}

export type SeenWord = { text: string; x: number; y: number; w: number; h: number };
/**
 * A photo or scan as a PDF page. `angle` is how far the paper lay askew, and is
 * taken out. Words that are known can be laid over the picture, unseen.
 */
export async function picturePdf(jpeg: Uint8Array, size: { width: number; height: number }, { angle = 0, words = [] as readonly SeenWord[] } = {}): Promise<Uint8Array> {
  const { doc, page } = await blank(size.width, size.height);
  const picture = await doc.embedJpg(jpeg);
  // Pictures are turned around their lower left corner. This puts the middle back in the middle.
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const { width, height } = size;
  page.drawImage(picture, { x: width / 2 - (width * cos - height * sin) / 2, y: height / 2 - (width * sin + height * cos) / 2, width, height, rotate: degrees((angle * 180) / Math.PI) });
  const unseen = new UnseenText(doc);
  for (const word of words) unseen.write(page, word.text, { x: word.x, y: height - word.y - word.h, width: word.w, size: word.h / 0.72, turn: 0 });
  unseen.finish();
  return doc.save();
}
