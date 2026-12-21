import {
  PDFDocument,
  PDFDict,
  PDFName,
  PDFHexString,
  PDFSignature,
  StandardFonts,
  StandardFontEmbedder,
  TextAlignment,
  degrees,
  rgb,
  type PDFPage,
} from "pdf-lib";

export const kinds = ["Text", "Paragraph", "Checkbox", "Dropdown"] as const;
export type Kind = (typeof kinds)[number];
export type Rect = { x: number; y: number; w: number; h: number };
export interface Control extends Rect {
  id: number;
  page: number;
  kind: Kind;
  name: string;
  choices: string;
  value: string;
  required: boolean;
  outline: boolean;
  font: number;
  align?: "left" | "center" | "right";
  limit?: number;
  tooltip?: string;
  readOnly?: boolean;
}
export type Geometry = {
  left: number;
  bottom: number;
  width: number;
  height: number;
  rotation: number;
};

export const clamp = (v: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(v, hi));
export const round = (v: number) => Math.round(v * 100) / 100;
export function geometry(page: PDFPage): Geometry {
  // PDF rectangles can be encoded with either pair of opposite corners.
  function normalize(box: ReturnType<PDFPage["getCropBox"]>) {
    return {
      x: Math.min(box.x, box.x + box.width),
      y: Math.min(box.y, box.y + box.height),
      width: Math.abs(box.width),
      height: Math.abs(box.height),
    };
  }
  const crop = normalize(page.getCropBox()),
    media = normalize(page.getMediaBox());
  const left = Math.max(crop.x, media.x),
    bottom = Math.max(crop.y, media.y);
  const width = Math.min(crop.x + crop.width, media.x + media.width) - left;
  const height =
    Math.min(crop.y + crop.height, media.y + media.height) - bottom;
  const rotation = ((page.getRotation().angle % 360) + 360) % 360;
  if (
    ![left, bottom, width, height, rotation].every(Number.isFinite) ||
    rotation % 90 !== 0 ||
    Math.min(width, height) < 10 ||
    Math.max(width, height) > 50000
  )
    throw Error("The page dimensions or rotation are unsupported.");
  return { left, bottom, width, height, rotation };
}
export function display(g: Geometry) {
  return g.rotation % 180 === 90
    ? { width: g.height, height: g.width }
    : { width: g.width, height: g.height };
}
export function constrain(rect: Rect, g: Geometry) {
  const dims = display(g);
  const w = clamp(rect.w, Math.min(100, 1000 / dims.width), 100);
  const h = clamp(rect.h, Math.min(100, 1000 / dims.height), 100);
  return { x: clamp(rect.x, 0, 100 - w), y: clamp(rect.y, 0, 100 - h), w, h };
}
// Preserve the physical size and margins of a field when changing pages.
export function transfer(
  field: Control,
  page: number,
  pages: Geometry[],
): Control {
  const from = display(pages[field.page]);
  const to = display(pages[page]);
  return {
    ...field,
    page,
    ...constrain(
      {
        x: (field.x * from.width) / to.width,
        y: (field.y * from.height) / to.height,
        w: (field.w * from.width) / to.width,
        h: (field.h * from.height) / to.height,
      },
      pages[page],
    ),
  };
}
// Visible coordinates are percentages of the rotated crop box, measured from its upper left.
// A pdf-lib widget is anchored at the lower-left corner of its own unrotated contents.
export function position(rect: Rect, g: Geometry, border = 0) {
  const dims = display(g);
  const left = (rect.x / 100) * dims.width;
  const bottom = ((rect.y + rect.h) / 100) * dims.height;
  const width = (rect.w / 100) * dims.width - border,
    height = (rect.h / 100) * dims.height - border;
  const b = border / 2;
  const anchor =
    g.rotation === 0
      ? [left + b, g.height - bottom + b]
      : g.rotation === 90
        ? [bottom - b, left + b]
        : g.rotation === 180
          ? [g.width - left - b, bottom - b]
          : [g.width - bottom + b, g.height - left - b];
  return {
    x: g.left + anchor[0],
    y: g.bottom + anchor[1],
    width,
    height,
    rotate: degrees(g.rotation),
    borderWidth: border,
  };
}
export function options(field: Control) {
  return [
    ...new Set(
      field.choices
        .split("\n")
        .map((v) => v.trim())
        .filter(Boolean),
    ),
  ];
}
// pdf-lib declares the same font name with two distinct enum types.
const winAnsi = StandardFontEmbedder.for(
  "Helvetica" as Parameters<typeof StandardFontEmbedder.for>[0],
).encoding;
export function validate(all: Control[], reserved: string[]) {
  const names = new Set(reserved.map((s) => s.split(".")[0]));
  for (const f of all) {
    const name = f.name.trim();
    if (!name || /[.\n\r]/.test(name))
      return "Give each field a name without periods or line breaks.";
    if (names.has(name))
      return "“" + name + "” is already in the document. Choose a unique name.";
    names.add(name);
    if (
      f.limit !== undefined &&
      (!Number.isInteger(f.limit) || f.limit < 1 || f.limit > 32767)
    )
      return "Enter a character limit from 1 to 32767.";
    if (f.limit && f.value.length > f.limit)
      return "The initial text exceeds the character limit for “" + name + "”.";
    if (f.kind === "Dropdown" && !options(f).length)
      return "Add at least one choice to “" + name + "”.";
    const text = f.kind === "Dropdown" ? options(f).join("") : f.value;
    for (const char of text) {
      if (f.kind === "Paragraph" && (char === "\n" || char === "\r")) continue;
      if (!winAnsi.canEncodeUnicodeCodePoint(char.codePointAt(0)!))
        return (
          "Use Western European characters in the initial value or choices for “" +
          name +
          "”."
        );
    }
  }
  return "";
}
export function unique(seed: string, fields: Control[], taken: string[]) {
  const names = new Set([
    ...fields.map((f) => f.name.trim()),
    ...taken.map((v) => v.split(".")[0]),
  ]);
  const base = seed.trim().replace(/[.\r\n]/g, " ") || "Field";
  for (let index = 1; ; index++) {
    const suffix = " " + index;
    const candidate = base.slice(0, 90 - suffix.length).trimEnd() + suffix;
    if (!names.has(candidate)) return candidate;
  }
}
export function newControl(
  id: number,
  page: number,
  kind: Kind,
  geom: Geometry,
  fields: Control[],
  taken: string[],
): Control {
  const dims = display(geom);
  const w =
    kind === "Checkbox"
      ? (21 / dims.width) * 100
      : Math.min(72, (208 / dims.width) * 100);
  const h =
    ((kind === "Checkbox" ? 21 : kind === "Paragraph" ? 80 : 30) /
      dims.height) *
    100;
  let box = constrain({ x: 8, y: 10, w, h }, geom);
  const existing = fields.filter((f) => f.page === page);
  for (let y = 16; y < 96; y += 5) {
    const candidate = constrain({ ...box, y }, geom);
    if (
      !existing.some(
        (f) =>
          candidate.x < f.x + f.w &&
          candidate.x + candidate.w > f.x &&
          candidate.y < f.y + f.h &&
          candidate.y + candidate.h > f.y,
      )
    ) {
      box = candidate;
      break;
    }
  }
  return {
    id,
    page,
    kind,
    ...box,
    name: unique(kind, fields, taken),
    required: false,
    outline: true,
    value: "",
    choices: "First option\nSecond option",
    font: 11,
  };
}

export async function inspect(bytes: Uint8Array) {
  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(bytes, { updateMetadata: false });
  } catch {
    throw Error(
      "Could not open this PDF. Choose an intact, unencrypted document.",
    );
  }
  if (doc.getPageCount() > 300 || doc.getPageCount() < 1)
    throw Error("Choose a PDF with 1 to 300 pages.");
  if (doc.catalog.AcroForm()?.has(PDFName.of("XFA")))
    throw Error("Dynamic XFA forms are unsupported. Start with a regular PDF.");
  const form = doc.getForm();
  const existing = form.getFields();
  if (existing.some((f) => f instanceof PDFSignature))
    throw Error(
      "This PDF contains signature fields. Use an unsigned copy without signature fields to avoid invalidating a signature.",
    );
  return {
    pages: doc.getPages().map(geometry),
    reserved: existing.map((f) => f.getName()),
  };
}
export async function exportPdf(bytes: Uint8Array, fields: Control[]) {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const form = doc.getForm();
  const error = validate(
    fields,
    form.getFields().map((f) => f.getName()),
  );
  if (error) throw Error(error);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  // Widget appearance streams include their font, but readers also need it
  // in the AcroForm resources when they regenerate the appearance after typing.
  function resources(parent: PDFDict, key: string) {
    const name = PDFName.of(key);
    const existing = parent.lookupMaybe(name, PDFDict);
    if (existing) return existing;
    const dictionary = doc.context.obj({});
    parent.set(name, dictionary);
    return dictionary;
  }
  const fonts = resources(resources(form.acroForm.dict, "DR"), "Font");
  const fontKey = PDFName.of(font.name);
  if (!fonts.has(fontKey)) fonts.set(fontKey, font.ref);
  for (const f of fields) {
    const name = f.name.trim();
    const page = doc.getPage(f.page);
    const opts = {
      ...position(f, geometry(page), f.outline ? 1 : 0),
      borderColor: rgb(0.38, 0.48, 0.62),
      textColor: rgb(0.08, 0.14, 0.23),
      backgroundColor: undefined,
    };
    const field =
      f.kind === "Checkbox"
        ? form.createCheckBox(name)
        : f.kind === "Dropdown"
          ? form.createDropdown(name)
          : form.createTextField(name);
    field.acroField.dict.set(
      PDFName.of("TU"),
      PDFHexString.fromText(f.tooltip?.trim() || name),
    );
    if (f.required) field.enableRequired();
    if (f.readOnly) field.enableReadOnly();
    if ("check" in field) {
      field.addToPage(page, opts);
      if (f.value === "checked") field.check();
    } else {
      if ("setOptions" in field) {
        const choices = options(f);
        field.setOptions(choices);
        if (f.value && choices.includes(f.value)) field.select(f.value);
      } else {
        if (f.kind === "Paragraph") field.enableMultiline();
        if (f.limit) field.setMaxLength(f.limit);
        field.setAlignment(
          f.align === "right"
            ? TextAlignment.Right
            : f.align === "center"
              ? TextAlignment.Center
              : TextAlignment.Left,
        );
        if (f.value) field.setText(f.value);
      }
      field.addToPage(page, { ...opts, font });
      field.setFontSize(f.font);
      field.updateAppearances(font);
    }
    // Readers use DV when resetting a form, separately from its current value.
    const value = field.acroField.dict.get(PDFName.of("V"));
    if (value) field.acroField.dict.set(PDFName.of("DV"), value);
  }
  return doc.save({ updateFieldAppearances: false });
}

export async function example() {
  const doc = await PDFDocument.create();
  doc.setTitle("Workshop registration");
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const ink = rgb(0.08, 0.16, 0.29),
    blue = rgb(0.1, 0.28, 0.7),
    muted = rgb(0.35, 0.42, 0.53),
    pale = rgb(0.89, 0.92, 0.99),
    mint = rgb(0.68, 0.93, 0.83);
  const controls: Control[] = [];
  for (let i = 0; i < 2; i++) {
    const p = doc.addPage([612, 792]);
    function text(
      v: string,
      x: number,
      y: number,
      size: number,
      weight = false,
      color = ink,
    ) {
      p.drawText(v, {
        x,
        y: 792 - y,
        font: weight ? bold : regular,
        size,
        color,
      });
    }
    function box(
      x: number,
      y: number,
      width: number,
      height: number,
      color = pale,
    ) {
      p.drawRectangle({ x, y: 792 - y - height, width, height, color });
    }
    function add(
      name: string,
      kind: Kind,
      x: number,
      y: number,
      w: number,
      h: number,
      required = false,
      choices = "",
    ) {
      const id = controls.length + 1;
      controls.push({
        page: i,
        id,
        kind,
        name,
        required,
        choices,
        value: "",
        outline: true,
        font: 12,
        x: (x / 612) * 100,
        y: (y / 792) * 100,
        w: (w / 612) * 100,
        h: (h / 792) * 100,
      });
    }
    box(0, 0, 612, 166, blue);
    for (let j = 0; j < 7; j++) {
      p.drawCircle({
        x: 488 + 19 * j,
        y: 778 - 10 * j,
        size: 77 - j * 2,
        borderWidth: 10,
        borderColor: j % 2 === 0 ? mint : rgb(0.47, 0.71, 0.98),
      });
    }
    text("N O R T H   /   S T U D I O", 48, 49, 12, true, mint);
    text(
      i ? "A little more about you" : "Workshop registration",
      48,
      104,
      32,
      true,
      rgb(1, 1, 1),
    );
    text(
      "Creative practice series     /     Autumn edition",
      48,
      133,
      14,
      false,
      rgb(0.88, 0.93, 1),
    );
    text(
      i ? "02    Your visit" : "01    Participant details",
      48,
      220,
      20,
      true,
    );
    text(
      i
        ? "Let us know how to prepare for your visit."
        : "Complete both pages and send your saved copy to the organizer.",
      48,
      248,
      13,
      false,
      muted,
    );
    if (!i) {
      text("Full name *", 48, 294, 14, true);
      add("Full name", "Text", 48, 305, 516, 37, true);
      text("Email address *", 48, 379, 14, true);
      add("Email address", "Text", 48, 390, 516, 37, true);
      text("Session *", 48, 464, 14, true);
      add(
        "Session",
        "Dropdown",
        48,
        475,
        247,
        37,
        true,
        "Morning\nAfternoon\nEvening",
      );
      text("Company or team", 317, 464, 14, true);
      add("Company", "Text", 317, 475, 247, 37);
      box(48, 550, 516, 98, rgb(0.95, 0.97, 1));
      add("Send workshop news", "Checkbox", 68, 570, 22, 22);
      text("Keep me informed about future workshops.", 103, 586, 14, true);
      text(
        "We will only send occasional workshop announcements.",
        103,
        613,
        12,
        false,
        muted,
      );
    } else {
      text("What would you like to learn?", 48, 294, 14, true);
      add("Learning goals", "Paragraph", 48, 305, 516, 112);
      text("Access or dietary requests", 48, 459, 14, true);
      add("Additional requests", "Paragraph", 48, 470, 516, 112);
      add("Bring laptop", "Checkbox", 48, 622, 21, 21);
      text("I plan to bring a laptop.", 83, 637, 14, true);
    }
    box(48, 706, 516, 1);
    text(
      i ? "Thank you for registering." : "* Required fields",
      48,
      741,
      12,
      false,
      muted,
    );
    text("0" + (i + 1) + "   /   02", 512, 741, 12, true, blue);
  }
  return { bytes: await doc.save(), fields: controls };
}
