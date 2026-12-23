// What a form is made of, and the rules it has to keep. There is no PDF code in
// here, so every page of the site can use it without loading a PDF library.

export const fieldKinds = ["Text", "Paragraph", "Checkbox", "Radio", "Dropdown", "Signature"] as const;
/** A label is not a field: it is text printed on the page. */
export const kinds = [...fieldKinds, "Label"] as const;
export type Kind = (typeof kinds)[number];
export type Align = "left" | "center" | "right";
export const typefaces = ["Helvetica", "Times", "Courier"] as const;
export type Typeface = (typeof typefaces)[number];

/** Percentages of the page as it is seen, from its upper left corner. */
export type Rect = { x: number; y: number; w: number; h: number };
export interface Control extends Rect {
  id: number;
  page: number;
  kind: Kind;
  /** What the field is called. The buttons of one choice share it. Unused by labels. */
  name: string;
  /** The text to start with, or "checked". For a label, the text itself. */
  value: string;
  /** The choices of a dropdown, one per line, or what this one radio button stands for. */
  choices: string;
  required: boolean;
  readOnly: boolean;
  outline: boolean;
  /** The size of its letters in points. 0 leaves it to the box. */
  font: number;
  typeface: Typeface;
  align: Align;
  bold?: boolean;
  limit?: number;
  /** One box for every character. Needs a limit. */
  comb?: boolean;
  tooltip?: string;
  /** Whether its name is printed beside it, for pages that have no words of their own. */
  caption?: boolean;
}

/** The visible part of a page in points, before the page is turned. */
export type Geometry = { left: number; bottom: number; width: number; height: number; rotation: number };
export type Problem = { id: number; text: string; name: string };

export class PdfInputError extends Error {}

export const maxFields = 250;
export const maxPages = 300;
export const maxBytes = 40 * 1024 * 1024;

export const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(value, high));
export const round = (value: number) => Math.round(value * 100) / 100;
export const isField = (control: Control) => control.kind !== "Label";
export const isTick = (control: Control) => control.kind === "Checkbox" || control.kind === "Radio";
export const holdsText = (control: Control) => control.kind === "Text" || control.kind === "Paragraph";

export function display(g: Geometry) {
  return g.rotation % 180 === 90 ? { width: g.height, height: g.width } : { width: g.width, height: g.height };
}

/** The smallest side of a field, in points. */
export const smallest = 6;
export function constrain(rect: Rect, g: Geometry): Rect {
  const size = display(g);
  const w = clamp(rect.w, Math.min(100, (smallest * 100) / size.width), 100);
  const h = clamp(rect.h, Math.min(100, (smallest * 100) / size.height), 100);
  return { x: clamp(rect.x, 0, 100 - w), y: clamp(rect.y, 0, 100 - h), w, h };
}

/** Points on the visible page to percentages, and back. */
export const toPercent = (rect: Rect, g: Geometry): Rect => {
  const size = display(g);
  return { x: (rect.x * 100) / size.width, y: (rect.y * 100) / size.height, w: (rect.w * 100) / size.width, h: (rect.h * 100) / size.height };
};
export const toPoints = (rect: Rect, g: Geometry): Rect => {
  const size = display(g);
  return { x: (rect.x * size.width) / 100, y: (rect.y * size.height) / 100, w: (rect.w * size.width) / 100, h: (rect.h * size.height) / 100 };
};

/** Keeps the physical size and margins of a control when it goes to another page, or to a page of another PDF. */
export function transfer(control: Control, page: number, pages: readonly Geometry[], from = pages): Control {
  return { ...control, page, ...constrain(toPercent(toPoints(control, from[control.page]), pages[page]), pages[page]) };
}

export const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

/** The separate choices written in a list, one per line. */
export const choicesOf = (text: string): string[] => [
  ...new Set(
    text
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean),
  ),
];

/**
 * The name a field has inside the PDF. A period would split it into a parent and
 * a child there, so "No. of guests" is stored as "No of guests" and keeps its
 * full spelling as the label that readers show and speak.
 */
export const keyOf = (name: string) => name.replace(/[.\s]+/g, " ").trim();

/** The first reason why this form cannot be made yet, or nothing. */
export function validate(controls: readonly Control[], reserved: readonly string[]): Problem | null {
  const taken = new Set(reserved.flatMap((name) => [name, name.split(".")[0]]));
  const groups = new Map<string, Set<string>>();
  for (const control of controls) {
    if (!isField(control)) continue;
    const key = keyOf(control.name);
    const problem = (text: string): Problem => ({ id: control.id, text, name: control.name.trim() });
    if (!key) return problem("Give every field a name.");
    if (control.kind === "Radio") {
      const option = control.choices.trim();
      if (!option) return problem("Say what each button of “{name}” stands for.");
      const group = groups.get(key);
      if (group) {
        if (group.has(option)) return problem("Two buttons of “{name}” stand for the same answer.");
        group.add(option);
        continue;
      }
      groups.set(key, new Set([option]));
    }
    if (taken.has(key)) return problem("“{name}” is already in the document. Choose a unique name.");
    taken.add(key);
    if (control.limit !== undefined && (!Number.isInteger(control.limit) || control.limit < 1 || control.limit > 32767)) return problem("Enter a character limit from 1 to 32767.");
    if (control.comb && !control.limit) return problem("Set how many boxes “{name}” has.");
    if (control.limit && holdsText(control) && [...control.value].length > control.limit) return problem("The initial text exceeds the character limit for “{name}”.");
    if (control.kind === "Dropdown" && !choicesOf(control.choices).length) return problem("Add at least one choice to “{name}”.");
  }
  return null;
}

/** "Name" becomes "Name 2" when there is a "Name" already. */
export function unique(seed: string, controls: readonly Control[], reserved: readonly string[]): string {
  const taken = new Set([...controls.filter(isField).map((one) => keyOf(one.name)), ...reserved.flatMap((name) => [name, name.split(".")[0]])]);
  const base = seed.replace(/\s+/g, " ").trim().slice(0, 90) || "Field";
  if (!taken.has(keyOf(base))) return base;
  const stem = base.replace(/ \d+$/, "");
  for (let number = 2; ; number += 1) {
    const suffix = ` ${number}`;
    const candidate = stem.slice(0, 90 - suffix.length).trimEnd() + suffix;
    if (!taken.has(keyOf(candidate))) return candidate;
  }
}

/** How large a new control of each kind is, in points. */
export const naturalSize: Record<Kind, { w: number; h: number }> = {
  Text: { w: 208, h: 26 },
  Paragraph: { w: 260, h: 84 },
  Checkbox: { w: 15, h: 15 },
  Radio: { w: 15, h: 15 },
  Dropdown: { w: 208, h: 26 },
  Signature: { w: 208, h: 48 },
  Label: { w: 208, h: 16 },
};

/** The first place on the page where a control of this size covers no other. */
export function freePlace(size: { w: number; h: number }, page: number, g: Geometry, controls: readonly Control[]): Rect {
  const wanted = toPercent({ x: 0, y: 0, ...size }, g);
  const others = controls.filter((one) => one.page === page);
  const start = constrain({ ...wanted, x: 8, y: 10 }, g);
  for (let y = 10; y < 96; y += 2.5) {
    const place = constrain({ ...start, y }, g);
    if (!others.some((one) => overlaps(place, one))) return place;
  }
  return start;
}

export const plain = { value: "", choices: "", required: false, readOnly: false, outline: true, font: 11, typeface: "Helvetica", align: "left" } as const;

/** A new control with everything still at its usual setting. */
export function newControl(id: number, page: number, kind: Kind, g: Geometry, controls: readonly Control[], reserved: readonly string[], words: { name: string; choices?: string; place?: Rect }): Control {
  return {
    ...plain,
    id,
    page,
    kind,
    ...(words.place ? constrain(words.place, g) : freePlace(naturalSize[kind], page, g, controls)),
    name: kind === "Label" ? "" : unique(words.name, controls, reserved),
    value: kind === "Label" ? words.name : "",
    choices: words.choices ?? "",
    outline: kind !== "Label",
  };
}

/**
 * The order in which people read: down the page, and along each row. `rtl` reads
 * rows from the right. Fields belong to one row when they overlap by half.
 */
export function readingOrder<Item extends Rect & { page?: number }>(items: readonly Item[], rtl = false): Item[] {
  const rows: { page: number; top: number; bottom: number; items: Item[] }[] = [];
  for (const item of [...items].sort((a, b) => (a.page ?? 0) - (b.page ?? 0) || a.y - b.y || a.x - b.x)) {
    const page = item.page ?? 0;
    const row = rows.findLast((one) => {
      const shared = Math.min(one.bottom, item.y + item.h) - Math.max(one.top, item.y);
      return one.page === page && shared >= Math.min(one.bottom - one.top, item.h) / 2;
    });
    if (row) row.items.push(item);
    else rows.push({ page, top: item.y, bottom: item.y + item.h, items: [item] });
  }
  return rows.flatMap((row) => row.items.sort((a, b) => (rtl ? b.x + b.w - (a.x + a.w) : a.x - b.x)));
}

/** The number of every field in the order of the Tab key. The buttons of one question are one field, and share theirs. */
export function numbered(controls: readonly Control[]): Map<number, number> {
  const numbers = new Map<number, number>();
  const questions = new Map<string, number>();
  let count = 0;
  for (const one of controls) {
    if (!isField(one)) continue;
    const known = one.kind === "Radio" ? questions.get(one.name) : undefined;
    if (known === undefined) count += 1;
    if (one.kind === "Radio") questions.set(one.name, known ?? count);
    numbers.set(one.id, known ?? count);
  }
  return numbers;
}
/** How many fields a form has, as its readers count them. */
export const countFields = (controls: readonly Control[]): number => Math.max(0, ...numbered(controls).values());

/** Puts new controls where a reader would come across them. The others keep their order. */
export function insert(controls: readonly Control[], made: readonly Control[], rtl = false): Control[] {
  const all = [...controls];
  for (const one of made) {
    const page = readingOrder([...all.filter((other) => other.page === one.page), one], rtl);
    const before = page[page.indexOf(one) - 1];
    // Behind the field that is read before it, or in front of its whole page.
    const at = before ? all.indexOf(before) + 1 : all.findIndex((other) => other.page >= one.page);
    all.splice(at < 0 ? all.length : at, 0, one);
  }
  return byPage(all);
}

/** The pages in their order, and the fields of every page in the order they had. */
export const byPage = (controls: readonly Control[]): Control[] => [...controls].sort((a, b) => a.page - b.page);

/** Moves controls so that they stand right before another one, or last. */
export function reorder(controls: readonly Control[], ids: readonly number[], before: number | null): Control[] {
  const moving = controls.filter((one) => ids.includes(one.id));
  const rest = controls.filter((one) => !ids.includes(one.id));
  const at = before === null ? rest.length : rest.findIndex((one) => one.id === before);
  return at < 0 ? [...controls] : [...rest.slice(0, at), ...moving, ...rest.slice(at)];
}

export type Alignment = "left" | "right" | "top" | "bottom" | "width" | "height" | "rows" | "columns";
/** Lines controls up with the first of them, or spaces them evenly. */
export function arrange(controls: readonly Control[], ids: readonly number[], how: Alignment): Control[] {
  const chosen = controls.filter((one) => ids.includes(one.id));
  const first = chosen[0];
  if (chosen.length < 2) return [...controls];
  const moved = new Map<number, Partial<Rect>>();
  if (how === "rows" || how === "columns") {
    const [at, size] = how === "rows" ? (["y", "h"] as const) : (["x", "w"] as const);
    const sorted = [...chosen].sort((a, b) => a[at] - b[at]);
    const last = sorted[sorted.length - 1];
    const room = last[at] + last[size] - sorted[0][at] - sorted.reduce((sum, one) => sum + one[size], 0);
    const gap = room / (sorted.length - 1);
    let next = sorted[0][at];
    for (const one of sorted) {
      moved.set(one.id, { [at]: next });
      next += one[size] + gap;
    }
  } else {
    for (const one of chosen) {
      if (how === "left") moved.set(one.id, { x: first.x });
      if (how === "right") moved.set(one.id, { x: first.x + first.w - one.w });
      if (how === "top") moved.set(one.id, { y: first.y });
      if (how === "bottom") moved.set(one.id, { y: first.y + first.h - one.h });
      if (how === "width") moved.set(one.id, { w: Math.min(first.w, 100 - one.x) });
      if (how === "height") moved.set(one.id, { h: Math.min(first.h, 100 - one.y) });
    }
  }
  return controls.map((one) => {
    const change = moved.get(one.id);
    if (!change) return one;
    const next = { ...one, ...change };
    return { ...next, x: clamp(next.x, 0, 100 - next.w), y: clamp(next.y, 0, 100 - next.h) };
  });
}
