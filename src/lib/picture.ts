// Turns a photo or a scan into a page to put fields on: upright, on white paper
// and no larger than it has to be.
import type { SeenWord } from "@/engine/issue";
import { PdfInputError } from "@/engine/model";

const mostPixels = 2200;
export const pictureTypes = ".png,.jpg,.jpeg,.webp";
export const isPicture = (file: File) => /^image\/(?:png|jpeg|webp)$/.test(file.type) || /\.(?:png|jpe?g|webp)$/i.test(file.name);

const jpegOf = async (canvas: HTMLCanvasElement): Promise<Uint8Array> => {
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.86));
  if (!blob) throw new Error("No picture");
  return new Uint8Array(await blob.arrayBuffer());
};

/** A canvas with a page on it as a PDF. The long side becomes as long as a sheet of A4. */
export async function canvasPdf(canvas: HTMLCanvasElement, options: { angle?: number; words?: readonly SeenWord[]; width?: number } = {}): Promise<Uint8Array> {
  const { picturePdf } = await import("@/engine/issue");
  const scale = options.width ? options.width / canvas.width : 842 / Math.max(canvas.width, canvas.height);
  return picturePdf(await jpegOf(canvas), { width: canvas.width * scale, height: canvas.height * scale }, options);
}

export async function pictureToPdf(file: File): Promise<Uint8Array> {
  let picture: ImageBitmap;
  try {
    // Photos from phones say which way is up. The browser turns them.
    picture = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new PdfInputError("Could not open this picture. Choose a PNG, JPG or WebP file.");
  }
  const scale = Math.min(1, mostPixels / Math.max(picture.width, picture.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(picture.width * scale));
  canvas.height = Math.max(1, Math.round(picture.height * scale));
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("No canvas");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  try {
    const wide = (842 * canvas.width) / Math.max(canvas.width, canvas.height);
    const { readScan } = await import("./finder");
    // A page that lies askew is put straight, or its fields would not fit its lines.
    const { angle } = await readScan(context.getImageData(0, 0, canvas.width, canvas.height), wide);
    return await canvasPdf(canvas, { angle });
  } finally {
    canvas.width = 0;
  }
}
