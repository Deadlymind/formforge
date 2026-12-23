// Reads forms that came back, one after the other, without holding up the page.
import { maxBytes, PdfInputError } from "@/engine/model";
import type { Reply } from "@/engine/table";
import { t } from "@/i18n";

/** `mark` tells whether the same file has been read before. */
export type Returned = Reply & { mark: string };
export type Trouble = { file: string; text: string };

async function markOf(bytes: Uint8Array, name: string): Promise<string> {
  try {
    const sum = await crypto.subtle.digest("SHA-256", bytes as Uint8Array<ArrayBuffer>);
    return [...new Uint8Array(sum)].map((one) => one.toString(16).padStart(2, "0")).join("");
  } catch {
    return `${name} ${bytes.length}`;
  }
}

/** Files that are added to the list while it is read are read as well. The replies are numbered from 1. */
export async function readReplies(files: readonly File[], known: readonly Returned[], step: (done: number) => void): Promise<{ replies: Returned[]; troubles: Trouble[] }> {
  const [{ isSignedOver, loadPdf, readForm }, { copiesIn, saidIn }] = await Promise.all([import("@/engine/read"), import("@/engine/table")]);
  const replies: Returned[] = [];
  const troubles: Trouble[] = [];
  const marks = new Set(known.map((one) => one.mark));
  for (const [at, file] of files.entries()) {
    step(at);
    // The page gets a moment to draw how far this is.
    await new Promise((next) => setTimeout(next));
    try {
      if (file.size > maxBytes) throw new PdfInputError("Choose a PDF under 40 MB.");
      const bytes = new Uint8Array(await file.arrayBuffer());
      const mark = await markOf(bytes, file.name);
      if (marks.has(mark)) throw new PdfInputError("The same file is in the table already.");
      const doc = await loadPdf(bytes);
      const fields = readForm(doc).fields.map((one) => (one.kind === "Signature" && !one.value.length && isSignedOver(doc, one) ? { ...one, value: ["signed"] } : one));
      const copies = copiesIn(saidIn(fields));
      if (!copies[0].length) throw new PdfInputError("This PDF has no fields. A printout or a photo of a form holds no answers that can be read.");
      marks.add(mark);
      copies.forEach((said, nth) => {
        replies.push({ id: replies.length + 1, file: copies.length > 1 ? file.name.replace(/(\.\w+)?$/, ` (${nth + 1})$1`) : file.name, fields: said, mark });
      });
    } catch (error) {
      troubles.push({ file: file.name, text: error instanceof PdfInputError ? t(error.message) : t("Could not open this PDF. Choose an intact, unencrypted document.") });
    }
  }
  step(files.length);
  return { replies, troubles };
}
