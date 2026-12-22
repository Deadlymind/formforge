// Loads PDF.js when a page has to be shown, and opens documents with it.
import type { PDFDocumentProxy } from "pdfjs-dist";
import { PdfInputError } from "@/engine/model";

type Library = typeof import("pdfjs-dist");
let library: Promise<Library> | undefined;
export function pdfjs(): Promise<Library> {
  library ??= import("pdfjs-dist").then((loaded) => {
    loaded.GlobalWorkerOptions.workerSrc = "/workers/pdfjs/pdf.worker.min.mjs";
    return loaded;
  });
  // Without a connection the first try fails. The next one may work.
  library.catch(() => {
    library = undefined;
  });
  return library;
}

/** Which form fields PDF.js draws: all of them, or none, when the page has its own. */
export const drawn = { none: 0, all: 1, exceptFields: 2 } as const;

export async function openPages(bytes: Uint8Array): Promise<PDFDocumentProxy> {
  const { getDocument } = await pdfjs();
  const task = getDocument({
    // PDF.js takes the bytes away, so it gets a copy.
    data: bytes.slice(),
    cMapUrl: "/pdfjs/cmaps/",
    cMapPacked: true,
    standardFontDataUrl: "/workers/pdfjs/standard_fonts/",
    wasmUrl: "/workers/pdfjs/wasm/",
    iccUrl: "/pdfjs/iccs/",
    enableXfa: false,
  });
  try {
    return await task.promise;
  } catch {
    await task.destroy().catch(() => undefined);
    throw new PdfInputError("Could not open this PDF. Choose an intact, unencrypted document.");
  }
}

export const closePages = (doc: PDFDocumentProxy | null | undefined): void => {
  void doc?.loadingTask.destroy().catch(() => undefined);
};
