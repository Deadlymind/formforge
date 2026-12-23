// Writes what the built-in fonts of PDF readers cannot: Arabic, Japanese,
// Russian and all the others are painted with the fonts of this device.
import { picture } from "@/kit/picture";
import { type Typeface, clamp } from "./model";
import { isRightToLeft, isWestern, leading, type Measure, measureText, type Painter, type Pen } from "./text";

/** The same look on screen as in the PDF: these fonts share their widths with the built-in ones. */
export const stacks: Record<Typeface, string> = {
  Helvetica: 'Arial, "Liberation Sans", Helvetica, "Loadout Script", sans-serif',
  Times: '"Times New Roman", "Liberation Serif", Times, "Loadout Script", serif',
  Courier: '"Courier New", "Liberation Mono", Courier, "Loadout Script", monospace',
};
const fontOf = (size: number, typeface: Typeface, bold = false, slanted = false) => `${slanted ? "italic " : ""}${bold ? 700 : 400} ${size}px ${stacks[typeface]}`;

let sheet: CanvasRenderingContext2D | null | undefined;
const known = new Map<string, number>();
const measure: Measure = (text, size, typeface = "Helvetica", bold = false) => {
  if (typeface !== "Times" && isWestern(text)) return measureText(text, size, typeface, bold);
  sheet ??= document.createElement("canvas").getContext("2d");
  if (!sheet) return measureText(text, size, typeface, bold);
  const key = `${typeface}${bold ? "+" : ""} ${text}`;
  let width = known.get(key);
  if (width === undefined) {
    if (known.size > 4000) known.clear();
    sheet.font = fontOf(100, typeface, bold);
    width = sheet.measureText(text).width / 100;
    known.set(key, width);
  }
  return width * size;
};

const paint: Painter = async ({ lines, size, width, height, color, typeface, bold, slanted, align, cells, middle }) => {
  const canvas = document.createElement("canvas");
  // Sharp enough for print: about 300 dots per inch, less for very large pictures.
  const scale = clamp(4000 / Math.max(width, height, 1), 0.5, 4);
  canvas.width = Math.max(1, Math.ceil(width * scale));
  canvas.height = Math.max(1, Math.ceil(height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No canvas");
  const font = fontOf(size, typeface, bold, slanted);
  // The script may need a font of this site that is not there yet.
  await document.fonts.load(font, lines.join("")).catch(() => []);
  context.scale(canvas.width / width, canvas.height / height);
  context.font = font;
  context.fillStyle = color;
  context.textBaseline = "alphabetic";
  if (cells) {
    context.textAlign = "center";
    const letters = [...(lines[0] ?? "")].slice(0, cells);
    if (isRightToLeft(lines[0] ?? "")) letters.reverse();
    letters.forEach((letter, at) => {
      context.fillText(letter, (width * (at + 0.5)) / cells, height / 2 + size * 0.36);
    });
  } else {
    lines.forEach((line, at) => {
      context.direction = isRightToLeft(line) ? "rtl" : "ltr";
      context.textAlign = align;
      context.fillText(line, align === "right" ? width : align === "center" ? width / 2 : 0, middle ? height / 2 + size * 0.36 : (at * leading + 0.97) * size, width);
    });
  }
  try {
    return new Uint8Array(await (await picture(canvas)).arrayBuffer());
  } finally {
    canvas.width = 0;
  }
};

export const browserPen: Pen = { measure, paint };
