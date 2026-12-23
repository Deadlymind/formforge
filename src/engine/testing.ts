// Only for tests. Draws a page the way a PDF reader does, so that a test can ask
// what people see on it, and not only what the file holds.
import { createRequire } from "node:module";
import path from "node:path";
import type { Rect } from "./model";

type Factory = { create: (width: number, height: number) => { canvas: HTMLCanvasElement; context: CanvasRenderingContext2D } };
const scale = 2;

export type Seen = {
  /** The ink in a rectangle, in square points. Its outermost points are left out: borders stand there. */
  ink: (rect: Rect) => number;
  /** The rectangle around that ink, in percent of the page, or nothing. */
  reach: (rect: Rect) => Rect | undefined;
  /** The words on the page, form fields left aside. */
  text: string;
};

export async function drawn(bytes: Uint8Array, number = 1): Promise<Seen> {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const fonts = path.join(path.dirname(createRequire(import.meta.url).resolve("pdfjs-dist/package.json")), "standard_fonts/");
  const doc = await getDocument({ data: bytes.slice(), verbosity: 0, standardFontDataUrl: fonts.replaceAll("\\", "/") }).promise;
  const page = await doc.getPage(number);
  const viewport = page.getViewport({ scale });
  const { canvas, context } = (doc.canvasFactory as Factory).create(Math.ceil(viewport.width), Math.ceil(viewport.height));
  await page.render({ canvas, viewport }).promise;
  const { data, width, height } = context.getImageData(0, 0, canvas.width, canvas.height);
  const { items } = await page.getTextContent();
  await doc.loadingTask.destroy();
  const edge = 1.6 * scale;
  const each = (rect: Rect, see: (x: number, y: number, dark: number) => void) => {
    for (let y = Math.ceil((rect.y * height) / 100 + edge); y < ((rect.y + rect.h) * height) / 100 - edge; y += 1)
      for (let x = Math.ceil((rect.x * width) / 100 + edge); x < ((rect.x + rect.w) * width) / 100 - edge; x += 1) {
        const at = (y * width + x) * 4;
        see(x, y, 1 - (data[at] + data[at + 1] + data[at + 2]) / 765);
      }
  };
  return {
    ink: (rect) => {
      let sum = 0;
      each(rect, (_x, _y, dark) => {
        sum += dark;
      });
      return sum / (scale * scale);
    },
    reach: (rect) => {
      let [left, top, right, bottom] = [width, height, -1, -1];
      each(rect, (x, y, dark) => {
        if (dark < 0.3) return;
        [left, top, right, bottom] = [Math.min(left, x), Math.min(top, y), Math.max(right, x + 1), Math.max(bottom, y + 1)];
      });
      return right < 0 ? undefined : { x: (left * 100) / width, y: (top * 100) / height, w: ((right - left) * 100) / width, h: ((bottom - top) * 100) / height };
    },
    text: items.map((one) => ("str" in one ? one.str : "")).join(" "),
  };
}
