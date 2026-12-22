// Makes a drawn form look like it has been through a scanner: a little askew, on
// greyish paper, with two punched holes and a few drops of rain.
import type { Drawing } from "@/engine/drawing";
import type { Word } from "@/engine/find/marks";
import { stacks } from "@/engine/paint";
import { isRightToLeft, leading, type Measure, wrap } from "@/engine/text";

const ink = "#1d4434";

export type ScanSheet = { canvas: HTMLCanvasElement; /** Where the words stand on the upright page, in points. */ words: Word[] };
export function drawScan(drawing: Drawing, measure: Measure, { wide = 1400, angle = -0.019 } = {}): ScanSheet {
  const { width, height } = drawing;
  const point = wide / width;
  const canvas = document.createElement("canvas");
  canvas.width = wide;
  canvas.height = Math.round(height * point);
  const context = canvas.getContext("2d", { willReadFrequently: true });
  const words: Word[] = [];
  if (!context) return { canvas, words };
  context.fillStyle = "#f1f0e9";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.save();
  context.translate(canvas.width / 2, canvas.height / 2);
  context.rotate(angle);
  context.scale(point, point);
  context.translate(-width / 2, -height / 2);

  // Rain. It dried long ago, and is too faint to be taken for a box.
  for (const [x, y, r] of [
    [486, 226, 17],
    [512, 252, 9],
    [470, 262, 5],
    [246, 58, 11],
    [96, 318, 7],
  ]) {
    context.beginPath();
    context.ellipse(x, y, r, r * 0.92, 0.4, 0, Math.PI * 2);
    context.fillStyle = "rgb(120 134 122 / 0.07)";
    context.fill();
    context.lineWidth = 0.7;
    context.strokeStyle = "rgb(110 124 112 / 0.16)";
    context.stroke();
  }
  context.fillStyle = ink;
  for (const bar of drawing.bars) context.fillRect(bar.x, bar.y, bar.w, bar.h);
  context.strokeStyle = ink;
  context.lineWidth = 0.9;
  for (const box of drawing.boxes) context.strokeRect(box.x, box.y, box.w, box.h);
  for (const one of drawing.rounds) {
    context.beginPath();
    context.ellipse(one.x + one.w / 2, one.y + one.h / 2, one.w / 2, one.h / 2, 0, 0, Math.PI * 2);
    context.stroke();
  }
  context.textBaseline = "alphabetic";
  for (const { text, x, y, w, size, bold = false, align = "left", typeface = "Helvetica" } of drawing.prints) {
    context.font = `${bold ? 700 : 400} ${size}px ${stacks[typeface]}`;
    wrap(text, w + 0.5, (line) => measure(line, size, typeface, bold)).forEach((line, at) => {
      const base = y + (at * leading + 0.97) * size;
      const long = Math.min(w, measure(line, size, typeface, bold));
      const from = align === "right" ? x + w - long : align === "center" ? x + (w - long) / 2 : x;
      context.direction = isRightToLeft(line) ? "rtl" : "ltr";
      context.textAlign = "left";
      context.fillText(line, from, base, w);
      words.push({ text: line, x: from, y: base - size * 0.72, w: long, h: size * 0.72 });
    });
  }
  // The holes of the ring binder.
  for (const y of [height / 2 - 113, height / 2 + 113]) {
    context.beginPath();
    context.arc(14, y, 7.5, 0, Math.PI * 2);
    context.fillStyle = "#5d665f";
    context.fill();
  }
  context.restore();

  // Grain, the shadow of the lid and an uneven lamp. The same every time.
  const picture = context.getImageData(0, 0, canvas.width, canvas.height);
  const { data } = picture;
  let seed = 41;
  for (let at = 0, pixel = 0; at < data.length; at += 4, pixel += 1) {
    seed = (seed * 16807) % 2147483647;
    const x = pixel % canvas.width;
    const y = (pixel / canvas.width) | 0;
    const shade = (seed % 17) - 8 - (18 * x) / canvas.width - Math.max(0, 26 - (canvas.height - y)) * 0.9 + (y < 5 ? -24 : 0);
    data[at] += shade;
    data[at + 1] += shade;
    data[at + 2] += shade - 2;
  }
  context.putImageData(picture, 0, 0);
  return { canvas, words };
}
