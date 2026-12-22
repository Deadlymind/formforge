// Places on a page. People see a page upright, from its upper left corner. A PDF
// counts from the lower left corner of a page that may be turned and cropped.
import { degrees, type PDFPage } from "pdf-lib";
import { display, type Geometry, PdfInputError, type Rect } from "./model";

export function geometryOf(page: PDFPage): Geometry {
  // A box may be written with either pair of opposite corners.
  const normal = (box: { x: number; y: number; width: number; height: number }) => ({
    x: Math.min(box.x, box.x + box.width),
    y: Math.min(box.y, box.y + box.height),
    width: Math.abs(box.width),
    height: Math.abs(box.height),
  });
  const crop = normal(page.getCropBox());
  const media = normal(page.getMediaBox());
  const left = Math.max(crop.x, media.x);
  const bottom = Math.max(crop.y, media.y);
  const width = Math.min(crop.x + crop.width, media.x + media.width) - left;
  const height = Math.min(crop.y + crop.height, media.y + media.height) - bottom;
  const rotation = ((page.getRotation().angle % 360) + 360) % 360;
  if (![left, bottom, width, height, rotation].every(Number.isFinite) || rotation % 90 !== 0 || Math.min(width, height) < 10 || Math.max(width, height) > 50000)
    throw new PdfInputError("The page dimensions or rotation are unsupported.");
  return { left, bottom, width, height, rotation };
}

/** A point on the visible page, in points from its upper left corner, in PDF coordinates. */
export function userPoint(x: number, y: number, g: Geometry): { x: number; y: number } {
  if (g.rotation === 90) return { x: g.left + y, y: g.bottom + x };
  if (g.rotation === 180) return { x: g.left + g.width - x, y: g.bottom + y };
  if (g.rotation === 270) return { x: g.left + g.width - y, y: g.bottom + g.height - x };
  return { x: g.left + x, y: g.bottom + g.height - y };
}

/** The way back: a point in PDF coordinates on the visible page. */
export function seenPoint(x: number, y: number, g: Geometry): { x: number; y: number } {
  const u = x - g.left;
  const v = y - g.bottom;
  if (g.rotation === 90) return { x: v, y: u };
  if (g.rotation === 180) return { x: g.width - u, y: v };
  if (g.rotation === 270) return { x: g.height - v, y: g.width - u };
  return { x: u, y: g.height - v };
}

type Box = { x: number; y: number; width: number; height: number };
const spanned = (a: { x: number; y: number }, b: { x: number; y: number }): Box => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y) });

/** A rectangle in percent of the visible page, in PDF coordinates. */
export function userRect(rect: Rect, g: Geometry): Box {
  const size = display(g);
  return spanned(userPoint((rect.x * size.width) / 100, (rect.y * size.height) / 100, g), userPoint(((rect.x + rect.w) * size.width) / 100, ((rect.y + rect.h) * size.height) / 100, g));
}

/** A rectangle in PDF coordinates, in percent of the visible page. */
export function seenRect(box: Box, g: Geometry): Rect {
  const size = display(g);
  const seen = spanned(seenPoint(box.x, box.y, g), seenPoint(box.x + box.width, box.y + box.height, g));
  return { x: (seen.x * 100) / size.width, y: (seen.y * 100) / size.height, w: (seen.width * 100) / size.width, h: (seen.height * 100) / size.height };
}

/** Where pdf-lib wants a widget: at the lower left corner of its own upright contents. */
export function widgetPlace(rect: Rect, g: Geometry, border = 0) {
  const size = display(g);
  const half = border / 2;
  const corner = userPoint((rect.x * size.width) / 100 + half, ((rect.y + rect.h) * size.height) / 100 - half, g);
  return { ...corner, width: (rect.w * size.width) / 100 - border, height: (rect.h * size.height) / 100 - border, rotate: degrees(g.rotation), borderWidth: border };
}
