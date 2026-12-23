// What a PDF needs before something is added to one of its pages, and before it
// is written: the drawing of the page has to end as it began, and nothing may
// stay in the file that no page and no field leads to any more.
import { decodePDFRawStream, PDFArray, PDFDict, type PDFDocument, PDFName, type PDFObject, type PDFPage, PDFRawStream, PDFRef, PDFStream } from "pdf-lib";

const [space, slash, percent, open, close, less, more, backslash] = [..." /%()<>\\"].map((letter) => letter.charCodeAt(0));
const isSpace = (byte: number) => byte === 32 || (byte >= 9 && byte <= 13) || byte === 0;
const isMark = (byte: number) => byte === slash || byte === percent || byte === open || byte === close || byte === less || byte === more || byte === 91 || byte === 93 || byte === 123 || byte === 125;

/**
 * Finds the states that the drawing of a page saves and never takes back, and
 * the places where it takes back one that it never saved. Readers ignore those.
 */
export function openStates(bytes: Uint8Array): { left: number; surplus: number[] } {
  const surplus: number[] = [];
  let left = 0;
  let at = 0;
  while (at < bytes.length) {
    const byte = bytes[at];
    if (isSpace(byte)) at += 1;
    else if (byte === percent) while (at < bytes.length && bytes[at] !== 10 && bytes[at] !== 13) at += 1;
    else if (byte === open) {
      let depth = 0;
      do {
        if (bytes[at] === backslash) at += 1;
        else if (bytes[at] === open) depth += 1;
        else if (bytes[at] === close) depth -= 1;
        at += 1;
      } while (depth > 0 && at < bytes.length);
    } else if (byte === less && bytes[at + 1] !== less) at = bytes.indexOf(more, at) < 0 ? bytes.length : bytes.indexOf(more, at) + 1;
    else if (byte === slash || !isMark(byte)) {
      const start = at;
      at += 1;
      while (at < bytes.length && !isSpace(bytes[at]) && !isMark(bytes[at])) at += 1;
      const word = byte === slash || at - start > 2 ? "" : String.fromCharCode(...bytes.subarray(start, at));
      if (word === "q") left += 1;
      else if (word === "Q" && left) left -= 1;
      else if (word === "Q") surplus.push(start);
      // The bytes of a picture may look like anything. Behind them stands EI.
      else if (word === "ID") while (at < bytes.length && !(isSpace(bytes[at]) && bytes[at + 1] === 69 && bytes[at + 2] === 73 && (at + 3 >= bytes.length || isSpace(bytes[at + 3])))) at += 1;
    } else at += byte === less ? 2 : 1;
  }
  return { left, surplus };
}

function contentsOf(page: PDFPage): Uint8Array | undefined {
  const contents = page.node.Contents();
  const parts = contents instanceof PDFArray ? Array.from({ length: contents.size() }, (_, at) => contents.lookup(at)) : [contents];
  const read: Uint8Array[] = [];
  for (const part of parts) {
    if (!(part instanceof PDFRawStream)) return undefined;
    const how = part.dict.lookup(PDFName.of("DecodeParms"));
    if (how instanceof PDFArray || (how instanceof PDFDict && how.has(PDFName.of("Predictor")))) return undefined;
    read.push(decodePDFRawStream(part).decode());
  }
  const all = new Uint8Array(read.reduce((sum, one) => sum + one.length + 1, 0)).fill(space);
  let at = 0;
  for (const one of read) {
    all.set(one, at);
    at += one.length + 1;
  }
  return all;
}

const closed = new WeakSet<PDFPage>();
/** Sees to it that what is added to a page starts at its corner and in its measure, whatever its own drawing leaves behind. */
export function closeOff(page: PDFPage): void {
  if (closed.has(page)) return;
  closed.add(page);
  const { context } = page.doc;
  let left = 0;
  try {
    const bytes = contentsOf(page);
    if (bytes) {
      const states = openStates(bytes);
      left = states.left;
      if (states.surplus.length) {
        for (const at of states.surplus) bytes[at] = space;
        page.node.set(PDFName.Contents, context.register(context.flateStream(bytes)));
      }
    }
  } catch {
    // A drawing that cannot be read is taken as it is.
  }
  page.node.normalize();
  const contents = page.node.Contents();
  if (left && contents instanceof PDFArray) contents.push(context.register(context.stream("Q ".repeat(left))));
}

/**
 * Drops what nothing leads to any more. pdf-lib would write it all the same, and
 * with it every answer that somebody has changed, cleared or taken away.
 */
export function sweep(doc: PDFDocument): void {
  const { context } = doc;
  const { Root, Info, ID, Encrypt } = context.trailerInfo;
  const reached = new Set<PDFObject>();
  const ahead: (PDFObject | undefined)[] = [Root, Info, ID, Encrypt];
  while (ahead.length) {
    const one = ahead.pop();
    if (one instanceof PDFRef) {
      if (reached.has(one)) continue;
      reached.add(one);
      ahead.push(context.lookup(one));
    } else {
      const held = one instanceof PDFArray ? one.asArray() : one instanceof PDFDict ? one.values() : one instanceof PDFStream ? one.dict.values() : [];
      for (const next of held) ahead.push(next);
    }
  }
  for (const [ref] of context.enumerateIndirectObjects()) if (!reached.has(ref)) context.delete(ref);
}

