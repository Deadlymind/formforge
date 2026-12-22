// What is open in the editor: the PDF below, and the fields that lie on it.
import type { PDFDocumentProxy } from "pdfjs-dist";
import { type Control, type Geometry, maxBytes, PdfInputError } from "@/engine/model";
import { isPicture, pictureToPdf } from "@/lib/picture";
import { openPages } from "@/lib/pdfjs";

export type Base = {
  bytes: Uint8Array;
  doc: PDFDocumentProxy;
  pages: Geometry[];
  /** Names that are taken by fields of the PDF itself. */
  reserved: string[];
  /** How many fields the PDF brings along, and how many of them could be edited here. */
  kept: number;
  adoptable: number;
};
export type Project = {
  id: string;
  name: string;
  /** Made up, for a first look, in this language. */
  example?: string;
  /** The PDF as it was opened. */
  base: Base;
  /** The same without the fields that were taken over from it. */
  lifted?: Base;
};
/** What can be undone. */
export type Form = { controls: Control[]; /** Whether the fields of the PDF have been taken over. */ lifted: boolean };
/** What is stored while someone works. */
export type Stored = { id: string; name: string; bytes: Uint8Array; example?: string };

export const pdfName = (name: string) => `${name.replace(/\.(?:pdf|png|jpe?g|webp)$/i, "").trim() || "form"}.pdf`;
export const stemOf = (name: string) => name.replace(/\.pdf$/i, "").replace(/-fillable$/i, "") || "form";

export async function baseOf(bytes: Uint8Array): Promise<{ base: Base; ours: boolean }> {
  const [{ inspect, loadPdf }, { canAdopt }] = await Promise.all([import("@/engine/read"), import("@/engine/write")]);
  const { pages, reserved, fields, ours } = inspect(await loadPdf(bytes));
  return { base: { bytes, doc: await openPages(bytes), pages, reserved, kept: fields.length, adoptable: fields.filter(canAdopt).length }, ours };
}

/** Takes the fields of a PDF off its pages, so that they can be changed. */
export async function lift(bytes: Uint8Array): Promise<{ base: Base; controls: Control[] }> {
  const { adopt } = await import("@/engine/write");
  const { bytes: rest, controls } = await adopt(bytes);
  return { base: (await baseOf(rest)).base, controls };
}

export const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/** Reads a PDF or a picture. Forms that were made here come with their fields. */
export async function openFile(file: File): Promise<{ project: Project; form: Form; /** Nothing on it yet, so it is worth looking for boxes. */ bare: boolean }> {
  if (file.size > maxBytes) throw new PdfInputError("Choose a PDF under 40 MB.");
  const bytes = isPicture(file) ? await pictureToPdf(file) : new Uint8Array(await file.arrayBuffer());
  const { base, ours } = await baseOf(bytes);
  const project = { id: newId(), name: pdfName(file.name), base };
  if (!ours || !base.adoptable) return { project, form: { controls: [], lifted: false }, bare: !base.kept };
  void base.doc.loadingTask.destroy().catch(() => undefined);
  const own = await lift(bytes);
  return { project: { ...project, base: own.base }, form: { controls: own.controls, lifted: false }, bare: false };
}
