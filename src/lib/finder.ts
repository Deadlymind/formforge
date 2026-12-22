// Finds the places to fill in on one page, from its drawing commands when it has
// any, and from its pixels when it is a scan.
import type { PDFDocumentProxy } from "pdfjs-dist";
import { type Letters, readLetters, type TextPiece } from "@/engine/find/letters";
import type { Marks, Word } from "@/engine/find/marks";
import { type Scan, turnBack } from "@/engine/find/pixels";
import type { Answer, Job } from "@/engine/find/pixels.worker";
import { readStrokes } from "@/engine/find/strokes";
import { type Found, suggest } from "@/engine/find/suggest";
import type { Rect } from "@/engine/model";
import { drawn, pdfjs } from "./pdfjs";

let worker: Worker | undefined;
let count = 0;
const waiting = new Map<number, (scan: Scan | undefined) => void>();

function helper(): Worker {
  if (worker) return worker;
  const made = new Worker(new URL("../engine/find/pixels.worker.ts", import.meta.url), { type: "module" });
  made.onmessage = ({ data }: MessageEvent<Answer>) => {
    waiting.get(data.id)?.(data.scan);
    waiting.delete(data.id);
  };
  made.onerror = () => {
    for (const give of waiting.values()) give(undefined);
    waiting.clear();
    made.terminate();
    worker = undefined;
  };
  worker = made;
  return made;
}

/** Lines, boxes and print of a picture of a page. `pointsWide` is the width of the paper. */
export async function readScan(picture: ImageData, pointsWide: number): Promise<Scan> {
  count += 1;
  const id = count;
  const { data, width, height } = picture;
  const scan = await new Promise<Scan | undefined>((resolve) => {
    waiting.set(id, resolve);
    helper().postMessage({ id, data, width, height, pointsWide } satisfies Job, [data.buffer]);
  });
  if (!scan) throw new Error("The picture could not be read.");
  return scan;
}

/** Turns words of a page that lies askew the way its lines are turned. */
export function upright(words: readonly Word[], angle: number, size: { width: number; height: number }): Word[] {
  if (!angle) return [...words];
  return words.map((word) => {
    const middle = turnBack(word.x + word.w / 2, word.y + word.h / 2, -angle, size);
    return { ...word, x: middle.x - word.w / 2, y: middle.y - word.h / 2 };
  });
}

export type Finding = { /** In percent of the page. */ found: Found[]; scanned: boolean };
const scanWidth = 1240;

/** `taken` are places that have a field already, in percent of the page. */
export async function findFields(doc: PDFDocumentProxy, index: number, taken: readonly Rect[]): Promise<Finding> {
  const { OPS } = await pdfjs();
  const page = await doc.getPage(index + 1);
  const view = page.getViewport({ scale: 1 });
  const { width, height } = view;
  const [commands, content] = await Promise.all([page.getOperatorList({ annotationMode: drawn.none }), page.getTextContent()]);
  const { marks, pictured } = readStrokes(commands, OPS, view);
  const pieces = content.items.filter((item): item is typeof item & TextPiece => "str" in item);
  const letters: Letters = readLetters(pieces, view);
  const boxes = taken.map((one) => ({ x: (one.x * width) / 100, y: (one.y * height) / 100, w: (one.w * width) / 100, h: (one.h * height) / 100 }));
  const whole: Marks = { ...marks, across: [...marks.across, ...letters.blanks], ticks: [...marks.ticks, ...letters.ticks], rounds: [...marks.rounds, ...letters.rounds] };
  let found = suggest({ marks: whole, words: letters.words, taken: boxes });
  let scanned = false;

  if (!found.length || pictured > 0.5) {
    const canvas = document.createElement("canvas");
    const viewport = page.getViewport({ scale: scanWidth / width });
    canvas.width = scanWidth;
    canvas.height = Math.min(4000, Math.round(viewport.height));
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (context) {
      await page.render({ canvas, viewport, background: "#ffffff", annotationMode: drawn.none }).promise;
      const scan = await readScan(context.getImageData(0, 0, canvas.width, canvas.height), width);
      const words = letters.words.length ? upright(letters.words, scan.angle, view) : scan.prints;
      const seen = suggest({ marks: scan.marks, words, taken: boxes }).map((one) => {
        const middle = turnBack(one.x + one.w / 2, one.y + one.h / 2, scan.angle, view);
        return { ...one, x: middle.x - one.w / 2, y: middle.y - one.h / 2 };
      });
      if (seen.length > found.length) {
        found = seen;
        scanned = true;
      }
    }
    canvas.width = 0;
  }
  return { found: found.map((one) => ({ ...one, x: (one.x * 100) / width, y: (one.y * 100) / height, w: (one.w * 100) / width, h: (one.h * 100) / height })), scanned };
}
