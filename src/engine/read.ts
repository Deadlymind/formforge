// Reads the fields of a PDF form, from this app or any other: what they are
// called, where they are, what they allow and what has been filled in.
import { AnnotationFlags, decodePDFRawStream, PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFNumber, type PDFObject, type PDFPage, PDFRawStream, PDFRef, PDFString, PDFWidgetAnnotation } from "pdf-lib";
import { borderOf } from "./appearance";
import { type Align, type Geometry, maxPages, PdfInputError, type Rect, type Typeface } from "./model";
import { geometryOf, seenRect } from "./page";

export type FieldKind = "Text" | "Paragraph" | "Checkbox" | "Radio" | "Dropdown" | "List" | "Signature" | "Button";
export type Place = {
  page: number;
  rect: Rect;
  /** The name of the ticked state, for boxes and radio buttons. */
  state?: string;
  hidden: boolean;
  /** How wide its border is in points, or 0. */
  border: number;
  /** Whether its contents stand the way the page is read. */
  upright: boolean;
  dict: PDFDict;
  ref?: PDFRef;
};
export type Option = { value: string; label: string };
export type FormField = {
  /** Its name, made unique where files were joined that have the same fields. */
  key: string;
  /** The full name, with periods between a group and its fields. */
  name: string;
  /** What readers show and speak, or an empty text. */
  label: string;
  kind: FieldKind;
  /** The text, the chosen options or the ticked state. Empty when nothing was filled in. */
  value: string[];
  options: Option[];
  required: boolean;
  readOnly: boolean;
  /** A dropdown that takes other answers too, or a list that takes several. */
  open: boolean;
  secret: boolean;
  /** Runs a script, so it is best left alone. */
  scripted: boolean;
  limit?: number;
  comb: boolean;
  align: Align;
  /** In points. 0 means that the reader chooses. */
  size: number;
  typeface: Typeface;
  places: Place[];
  dict: PDFDict;
  ref?: PDFRef;
  /** The field at the top of its family, if the form does not list it. Then it only stands on a page. */
  unlisted?: PDFRef;
};

export async function loadPdf(bytes: Uint8Array): Promise<PDFDocument> {
  try {
    return await PDFDocument.load(bytes, { updateMetadata: false });
  } catch (error) {
    // pdf-lib's own error classes do not survive its build, only their texts do.
    if (/encrypted/i.test(String(error))) throw new PdfInputError("This PDF is locked. Save a copy without a password or restrictions, and open that copy.");
    throw new PdfInputError("Could not open this PDF. Choose an intact, unencrypted document.");
  }
}

const key = (name: string) => PDFName.of(name);
/** The text in a string, a name or a stream. */
export const textOf = (value: PDFObject | undefined): string | undefined => {
  if (value instanceof PDFString || value instanceof PDFHexString) {
    const bytes = value.asBytes();
    // Newer files may write UTF-8, and say so with these three bytes.
    return bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? new TextDecoder().decode(bytes) : value.decodeText();
  }
  if (value instanceof PDFName) return value.decodeText();
  // Long answers may be stored as a stream.
  if (value instanceof PDFRawStream) return textOf(PDFHexString.of(Array.from(decodePDFRawStream(value).decode(), (byte) => byte.toString(16).padStart(2, "0")).join("")));
  return undefined;
};
/** The name of a state that is ticked, or nothing. */
const ticked = (value: PDFObject | undefined): string | undefined => {
  const state = textOf(value);
  return state === "Off" ? undefined : state || undefined;
};

/** The words in the name of a ticked state. Newer programs write such names in UTF-8, others in Latin letters. */
function wordsOf(state: string): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(state, (letter) => letter.charCodeAt(0)));
  } catch {
    return state;
  }
}

/** The entry of a field, or the one it inherits from the group it belongs to. */
export function inherited(dict: PDFDict, name: string): PDFObject | undefined {
  let at: PDFDict | undefined = dict;
  for (let depth = 0; at && depth < 32; depth += 1) {
    const found = at.lookup(key(name));
    if (found) return found;
    const parent: PDFObject | undefined = at.lookup(key("Parent"));
    at = parent instanceof PDFDict ? parent : undefined;
  }
  return undefined;
}
const numberOf = (value: PDFObject | undefined) => (value instanceof PDFNumber ? value.asNumber() : undefined);
const flags = { readOnly: 1, required: 2, multiline: 1 << 12, password: 1 << 13, radio: 1 << 15, push: 1 << 16, combo: 1 << 17, edit: 1 << 18, file: 1 << 20, multiple: 1 << 21, comb: 1 << 24, rich: 1 << 25 };

export function sourceOf(font: string): Typeface {
  if (/cour|mono|consol/i.test(font)) return "Courier";
  return /tim|tiro|roman|serif(?!.*sans)|georgia|garamond|minion|cambria/i.test(font) && !/sans/i.test(font) ? "Times" : "Helvetica";
}

type Found = { dict: PDFDict; ref?: PDFRef };
/** Every field of the document, in the order of its form, with pages counted from 0. */
export function readForm(doc: PDFDocument): { pages: Geometry[]; fields: FormField[] } {
  const pages = doc.getPages();
  const shapes = pages.map(geometryOf);
  const pageOf = new Map<PDFObject, number>();
  const widgetsOnPages: Found[] = [];
  pages.forEach((page, index) => {
    pageOf.set(page.ref, index);
    const annotations = page.node.lookup(key("Annots"));
    if (!(annotations instanceof PDFArray)) return;
    for (let at = 0; at < annotations.size(); at += 1) {
      const entry = annotations.get(at);
      const dict = annotations.lookup(at);
      if (!(dict instanceof PDFDict) || dict.lookup(key("Subtype")) !== key("Widget")) continue;
      pageOf.set(entry, index);
      widgetsOnPages.push({ dict, ref: entry instanceof PDFRef ? entry : undefined });
    }
  });
  const acroForm = doc.catalog.lookup(key("AcroForm"));
  const form = acroForm instanceof PDFDict ? acroForm : undefined;
  const fields: FormField[] = [];
  const seen = new Set<PDFDict>();
  const times = new Map<string, number>();

  const placeOf = ({ dict, ref }: Found): Place | undefined => {
    const owner = dict.get(key("P"));
    const page = (ref && pageOf.get(ref)) ?? pageOf.get(dict) ?? (owner && pageOf.get(owner));
    const box = dict.lookup(key("Rect"));
    if (page === undefined || !(box instanceof PDFArray) || box.size() < 4) return undefined;
    const [x0, y0, x1, y1] = [0, 1, 2, 3].map((at) => numberOf(box.lookup(at)) ?? 0);
    const looks = dict.lookup(key("AP"));
    const normal = looks instanceof PDFDict ? looks.lookup(key("N")) : undefined;
    const state = normal instanceof PDFDict ? normal.keys().find((name) => name !== key("Off")) : undefined;
    const flag = numberOf(dict.lookup(key("F"))) ?? 0;
    const look = dict.lookup(key("MK"));
    const turn = look instanceof PDFDict ? (numberOf(look.lookup(key("R"))) ?? 0) : 0;
    return {
      page,
      rect: seenRect({ x: Math.min(x0, x1), y: Math.min(y0, y1), width: Math.abs(x1 - x0), height: Math.abs(y1 - y0) }, shapes[page]),
      // A box that was never drawn says at least which state it is in.
      state: state?.decodeText() ?? ticked(dict.lookup(key("AS"))),
      hidden: (flag & (AnnotationFlags.Hidden | AnnotationFlags.NoView)) !== 0,
      border: borderOf(PDFWidgetAnnotation.fromDict(dict)),
      upright: (turn - shapes[page].rotation) % 360 === 0,
      dict,
      ref,
    };
  };

  const describe = (field: Found, name: string, widgets: Found[], unlisted?: PDFRef): void => {
    const { dict, ref } = field;
    const type = inherited(dict, "FT");
    const flag = numberOf(inherited(dict, "Ff")) ?? 0;
    const has = (one: number) => (flag & one) !== 0;
    const given = inherited(dict, "V");
    const places = widgets.map(placeOf).filter((place) => place !== undefined);
    const listed = inherited(dict, "Opt");
    const entries = listed instanceof PDFArray ? Array.from({ length: listed.size() }, (_, at) => listed.lookup(at)) : [];
    const options: Option[] = [];
    let kind: FieldKind;
    let value: string[] = [];
    if (type === key("Tx")) {
      kind = has(flags.multiline) ? "Paragraph" : "Text";
      const text = textOf(given) ?? "";
      if (text) value = [text];
    } else if (type === key("Ch")) {
      kind = has(flags.combo) ? "Dropdown" : "List";
      for (const entry of entries) {
        const pair = entry instanceof PDFArray ? [textOf(entry.lookup(0)), textOf(entry.lookup(1))] : [textOf(entry), textOf(entry)];
        if (pair[0] !== undefined) options.push({ value: pair[0], label: pair[1] ?? pair[0] });
      }
      const chosen = given instanceof PDFArray ? Array.from({ length: given.size() }, (_, at) => textOf(given.lookup(at))) : [textOf(given)];
      value = chosen.filter((one) => !!one).map((one) => String(one));
    } else if (type === key("Btn")) {
      kind = has(flags.push) ? "Button" : has(flags.radio) ? "Radio" : "Checkbox";
      for (const place of places) {
        // Names of states are often mere numbers, and the words stand in a list beside them.
        const at = widgets.findIndex((one) => one.dict === place.dict);
        place.state ??= kind === "Radio" ? String(at) : (ticked(given) ?? "Yes");
        if (!options.some((one) => one.value === place.state)) options.push({ value: place.state, label: textOf(entries[at]) ?? wordsOf(place.state) });
      }
      const state = given ? ticked(given) : places.map((place) => ticked(place.dict.lookup(key("AS")))).find(Boolean);
      if (state) value = [state];
    } else if (type === key("Sig")) {
      kind = "Signature";
      if (given) value = ["signed"];
    } else return;

    const style = textOf(inherited(dict, "DA") ?? (widgets[0] && inherited(widgets[0].dict, "DA")) ?? form?.lookup(key("DA"))) ?? "";
    const [, fontKey = "", size = "0"] = style.match(/\/(\S+)\s+(-?[\d.]+)\s+Tf/) ?? [];
    const book = form?.lookup(key("DR"));
    const fonts = book instanceof PDFDict ? book.lookup(key("Font")) : undefined;
    const font = fonts instanceof PDFDict && fontKey ? fonts.lookup(key(fontKey)) : undefined;
    const align = numberOf(inherited(dict, "Q") ?? form?.lookup(key("Q"))) ?? 0;
    const before = times.get(name) ?? 0;
    times.set(name, before + 1);
    fields.push({
      key: before ? `${name}\n${before + 1}` : name,
      name,
      label: textOf(inherited(dict, "TU")) ?? (widgets[0] ? (textOf(widgets[0].dict.lookup(key("TU"))) ?? "") : ""),
      kind,
      value,
      options,
      required: has(flags.required),
      readOnly: has(flags.readOnly),
      open: kind === "Dropdown" ? has(flags.edit) : kind === "List" && has(flags.multiple),
      secret: kind === "Text" && (has(flags.password) || has(flags.file)),
      scripted: [field, ...widgets].some((one) => one.dict.has(key("AA")) || one.dict.has(key("A"))),
      limit: kind === "Text" || kind === "Paragraph" ? numberOf(inherited(dict, "MaxLen")) : undefined,
      comb: kind === "Text" && has(flags.comb),
      align: align === 2 ? "right" : align === 1 ? "center" : "left",
      // An answer that needed smaller letters left a note of the size that was meant.
      size: Math.abs(Number(size)) || numberOf(dict.lookup(key("FormForge"))) || 0,
      typeface: sourceOf((font instanceof PDFDict ? textOf(font.lookup(key("BaseFont"))) : undefined) ?? fontKey),
      places,
      dict,
      ref,
      unlisted,
    });
  };

  const walk = (field: Found, above: string, depth: number, unlisted?: PDFRef): void => {
    const { dict } = field;
    if (seen.has(dict) || depth > 32) return;
    seen.add(dict);
    const own = textOf(dict.lookup(key("T")));
    const name = own === undefined ? above : above ? `${above}.${own}` : own;
    const kids = dict.lookup(key("Kids"));
    const below: Found[] = [];
    if (kids instanceof PDFArray) {
      for (let at = 0; at < kids.size(); at += 1) {
        const entry = kids.get(at);
        const kid = kids.lookup(at);
        if (kid instanceof PDFDict) below.push({ dict: kid, ref: entry instanceof PDFRef ? entry : undefined });
      }
    }
    const children = below.filter((kid) => kid.dict.has(key("T")));
    for (const child of children) walk(child, name, depth + 1, unlisted);
    if (children.length) return;
    for (const widget of below) seen.add(widget.dict);
    describe(field, name, below.length ? below : [field], unlisted);
  };

  const list = form?.lookup(key("Fields"));
  if (list instanceof PDFArray) {
    for (let at = 0; at < list.size(); at += 1) {
      const entry = list.get(at);
      const dict = list.lookup(at);
      if (dict instanceof PDFDict) walk({ dict, ref: entry instanceof PDFRef ? entry : undefined }, "", 0);
    }
  }
  // Some programs forget to list a field in the form, though it stands on a page.
  for (const widget of widgetsOnPages) {
    if (seen.has(widget.dict)) continue;
    let top = widget;
    for (let depth = 0; depth < 32; depth += 1) {
      const entry = top.dict.get(key("Parent"));
      const parent = top.dict.lookup(key("Parent"));
      if (!(parent instanceof PDFDict)) break;
      top = { dict: parent, ref: entry instanceof PDFRef ? entry : undefined };
    }
    if (!seen.has(top.dict)) walk(top, "", 0, top.ref);
  }
  return { pages: shapes, fields };
}

/**
 * Many programs have no signature of their own. People then sign with a pen, a
 * stamp or a text that lies over the field, and the field itself stays empty.
 */
export function isSignedOver(doc: PDFDocument, { places }: Pick<FormField, "places">): boolean {
  return places.some(({ page, rect }) => {
    const { node } = doc.getPage(page);
    const shape = geometryOf(doc.getPage(page));
    const annotations = node.lookup(key("Annots"));
    return Array.from({ length: annotations instanceof PDFArray ? annotations.size() : 0 }, (_, at) => (annotations as PDFArray).lookup(at)).some((one) => {
      const box = one instanceof PDFDict && ["Ink", "Stamp", "FreeText"].some((kind) => one.lookup(key("Subtype")) === key(kind)) ? one.lookup(key("Rect")) : undefined;
      if (!(box instanceof PDFArray) || box.size() < 4) return false;
      const [x0, y0, x1, y1] = [0, 1, 2, 3].map((at) => numberOf(box.lookup(at)) ?? 0);
      const own = seenRect({ x: Math.min(x0, x1), y: Math.min(y0, y1), width: Math.abs(x1 - x0), height: Math.abs(y1 - y0) }, shape);
      const w = Math.min(own.x + own.w, rect.x + rect.w) - Math.max(own.x, rect.x);
      const h = Math.min(own.y + own.h, rect.y + rect.h) - Math.max(own.y, rect.y);
      return w > 0 && h > 0 && w * h > 0.3 * Math.min(own.w * own.h, rect.w * rect.h);
    });
  });
}

/** Whether there are neither words nor pictures on a page: it is empty, or nothing but ruled. */
function isWordless(page: PDFPage): boolean {
  const contents = page.node.lookup(key("Contents"));
  const streams = contents instanceof PDFArray ? Array.from({ length: contents.size() }, (_, at) => contents.lookup(at)) : [contents];
  return streams.every((one) => {
    if (!(one instanceof PDFRawStream)) return true;
    // This much is more than a few rules, and would take time to unpack.
    if (one.getContentsSize() > 4000) return false;
    try {
      return !/\b(?:Tj|TJ|Do|BI)\b|['"]/.test(new TextDecoder("latin1").decode(decodePDFRawStream(one).decode()));
    } catch {
      return false;
    }
  });
}

export type Inspected = { pages: Geometry[]; /** Names that are taken. */ reserved: string[]; fields: FormField[]; /** Made by this app. */ ours: boolean; /** Which pages have no words on them. */ wordless: boolean[] };
/** Checks that a PDF can take fields, and says what is already on it. */
export function inspect(doc: PDFDocument): Inspected {
  const count = doc.getPageCount();
  if (count > maxPages || count < 1) throw new PdfInputError("Choose a PDF with 1 to 300 pages.");
  const { pages, fields } = readForm(doc);
  const acroForm = doc.catalog.lookup(key("AcroForm"));
  const form = acroForm instanceof PDFDict ? acroForm : undefined;
  // Forms that exist only as XFA have no fields of the usual kind. Others carry both, and the usual kind works.
  if (form?.has(key("XFA")) && !fields.length) throw new PdfInputError("Dynamic XFA forms are unsupported. Start with a regular PDF.");
  if (fields.some((field) => field.kind === "Signature" && field.value.length)) throw new PdfInputError("This PDF has been signed, and any change would break the signature. Use an unsigned copy.");
  return { pages, fields, reserved: fields.map((field) => field.name).filter(Boolean), ours: !!form?.has(key("FormForge")), wordless: doc.getPages().map(isWordless) };
}
