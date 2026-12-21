import type { Control } from "./forms";

export type Copy = {
  lang: string;
  rtl: boolean;
  word: (key: string) => string;
};

export const english: Copy = { lang: "en", rtl: false, word: (key) => key };

// Only defaults with explicit provenance may use the dictionary. The actual
// PDF field identifiers and dropdown export values are independent of locale.
export function fieldLabel(f: Control, word: Copy["word"]) {
  return f.nameKey && f.name.startsWith(f.nameKey)
    ? word(f.nameKey) + f.name.slice(f.nameKey.length)
    : f.name;
}

export function choiceLabel(f: Control, key: string, word: Copy["word"]) {
  return f.choiceKeys?.includes(key) ? word(key) : key;
}

export function sampleFields(): Control[] {
  const fields: Control[] = [];
  function add(
    page: number, name: string, kind: Control["kind"],
    x: number, y: number, w: number, h: number,
    required = false, choiceKeys?: string[],
  ) {
    fields.push({
      id: fields.length + 1, page, kind, name, nameKey: name,
      choiceKeys, choices: choiceKeys?.join("\n") ?? "",
      required, value: "", outline: true, font: 12,
      x: x * 100 / 612, y: y * 100 / 792,
      w: w * 100 / 612, h: h * 100 / 792,
    });
  }
  add(0, "Full name", "Text", 48, 305, 516, 37, true);
  add(0, "Email address", "Text", 48, 390, 516, 37, true);
  add(0, "Session", "Dropdown", 48, 475, 247, 37, true, [
    "Morning", "Afternoon", "Evening",
  ]);
  add(0, "Company", "Text", 317, 475, 247, 37);
  add(0, "Send workshop news", "Checkbox", 68, 570, 22, 22);
  add(1, "Learning goals", "Paragraph", 48, 305, 516, 112);
  add(1, "Additional requests", "Paragraph", 48, 470, 516, 112);
  add(1, "Bring laptop", "Checkbox", 48, 622, 21, 21);
  return fields;
}

// Both the landing illustration and the PDF use these page coordinates.
export function sampleLines(page: number, { word, rtl }: Copy) {
  const ink = "#142949", muted = "#596b87", blue = "#1a47b3";
  function line(
    text: string, y: number, size: number, bold = true, color = ink,
    x = 48, width = 516, right = rtl,
  ) {
    return { text, x, y, size, bold, color, width, right };
  }
  const lines = [
    line("N O R T H   /   S T U D I O", 49, 12, true, "#ade3d4", 48, 350, false),
    line(word(page ? "A little more about you" : "Workshop registration"), 104, 32, true, "#ffffff", 48, 351),
    line(word("Creative practice series / Autumn edition"), 133, 14, false, "#e0edff", 48, 355),
    line((page ? "02    " : "01    ") + word(page ? "Your visit" : "Participant details"), 220, 20),
    line(word(page ? "Let us know how to prepare for your visit."
      : "Complete both pages and send your saved copy to the organizer."), 248, 13, false, muted),
  ];
  if (!page) {
    lines.push(
      line(word("Full name") + " *", 294, 14),
      line(word("Email address") + " *", 379, 14),
      line(word("Session") + " *", 464, 14, true, ink, 48, 247),
      line(word("Company or team"), 464, 14, true, ink, 317, 247),
      line(word("Keep me informed about future workshops."), 586, 14, true, ink, 103, 445),
      line(word("We will only send occasional workshop announcements."), 613, 12, false, muted, 103, 445),
    );
  } else {
    lines.push(
      line(word("What would you like to learn?"), 294, 14),
      line(word("Access or dietary requests"), 459, 14),
      line(word("I plan to bring a laptop."), 637, 14, true, ink, 83, 480),
    );
  }
  lines.push(
    line(page ? word("Thank you for registering.") : "* " + word("Required fields"), 741, 12, false, muted, 48, 449),
    line(page ? "02   /   02" : "01   /   02", 741, 12, true, blue, 512, 56, false),
  );
  return lines;
}

export function paintSample(canvas: HTMLCanvasElement, page: number, copy: Copy, cover = false) {
  canvas.width = 612 * 3;
  canvas.height = 792 * 3;
  canvas.lang = copy.lang;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(3, 3);
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, 612, 792);
  ctx.fillStyle = "#1a47b3";
  ctx.fillRect(0, 0, 612, 166);
  ctx.lineWidth = 10;
  for (let i = 0; i < 7; i++) {
    ctx.strokeStyle = i % 2 ? "#78b5fa" : "#ade3d4";
    ctx.beginPath();
    ctx.arc(488 + 19 * i, 14 + 10 * i, 77 - i * 2, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = "#f2f7ff";
  if (!page) ctx.fillRect(48, 550, 516, 98);
  ctx.fillStyle = "#e3ebfc";
  ctx.fillRect(48, 706, 516, 1);
  for (const item of sampleLines(page, copy)) {
    ctx.direction = item.right ? "rtl" : "ltr";
    ctx.textAlign = "start";
    ctx.fillStyle = item.color;
    ctx.font = (item.bold ? "bold " : "") + item.size + "px Arial, sans-serif";
    const scale = Math.min(1, item.width / Math.max(1, ctx.measureText(item.text).width));
    if (scale < 1) ctx.font = (item.bold ? "bold " : "") + item.size * scale + "px Arial, sans-serif";
    ctx.fillText(item.text, item.x + (item.right ? item.width : 0), item.y, item.width);
  }
  if (!cover) return;
  ctx.direction = copy.rtl ? "rtl" : "ltr";
  ctx.font = "13px Arial, sans-serif";
  for (const f of sampleFields().filter((f) => f.page === page)) {
    const x = f.x * 6.12, y = f.y * 7.92, w = f.w * 6.12, h = f.h * 7.92;
    ctx.fillStyle = "#d5e8ff";
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = "#2258bc";
    ctx.lineWidth = f.id === 1 ? 2 : 1;
    ctx.setLineDash(f.id === 1 ? [] : [3, 2]);
    ctx.strokeRect(x, y, w, h);
    ctx.fillStyle = "#154692";
    if (f.kind !== "Checkbox") {
      ctx.fillText(fieldLabel(f, copy.word), x + (copy.rtl ? w - 5 : 5), y + h / 2 + 5, w - 25);
      if (f.kind === "Dropdown") ctx.fillText("⌄", x + (copy.rtl ? 14 : w - 14), y + 22);
    }
    if (f.id === 1) ctx.fillRect(x + w - 5, y + h - 5, 10, 10);
  }
}
