// Lays out a form from a few answers: what it is called, what people should fill
// in and how they send it back. It gives a page with rules, and controls that
// stay editable, so the form can be opened and changed in the editor.
import { type Area, type Drawing, heightOf, labelsOf, mirrored, type Print, shapeOf } from "./drawing";
import { choicesOf, type Control, newControl, plain, toPercent, unique } from "./model";
import type { Measure } from "./text";

export const asks = ["name", "email", "phone", "date", "choice", "own", "long", "consent", "signature"] as const;
export type Ask = (typeof asks)[number];
export type Plan = {
  title: string;
  asks: readonly Ask[];
  /** The question with several answers, and its answers, one per line. */
  question: string;
  answers: string;
  own: string;
  back: "email" | "paper";
  address: string;
  /** The last day, already written out. */
  by: string;
  /** Whether its maker signs it, and needs a line for that. */
  signed?: boolean;
};
/** The printed words of a form, in the language of whoever makes it. */
export type Words = Record<"name" | "email" | "phone" | "date" | "own" | "long" | "consent" | "signature" | "signedOn" | "untitled" | "choice" | "answers" | "needed", string> & {
  /** The whole sentence at the foot, from the plan. */
  back: string;
  issued: string;
};
export type Composed = Drawing & {
  controls: Control[];
  /** What the field for each part is called. */
  asked: Partial<Record<Ask | "signedOn", string>>;
  /** Where the maker of the form signs it. */
  seal: Area;
  /** The strip between the last field and the foot, where nothing is printed. */
  free: Area;
  /** Where a click writes an email. */
  link?: Area & { to: string };
};

const edge = 38;
const page = { width: 595, height: 842 };
const wide = page.width - 2 * edge;
const gap = 16;

type Draft = { prints: Print[]; bars: Drawing["bars"]; fields: (Area & { kind: Control["kind"]; name: string; choices?: string; required?: boolean; ask?: keyof Composed["asked"] })[] };
/** `air` is the space between the parts, `z` the size of the parts themselves. */
type Fit = { air: number; z: number };
function layout(plan: Plan, words: Words, measure: Measure, { air, z }: Fit): Draft & { seal: Area; free: Area; foot: Area; full: boolean; font: number } {
  const { prints, bars, fields }: Draft = { prints: [], bars: [], fields: [] };
  const has = (ask: Ask) => plan.asks.includes(ask);
  const say = (text: string, x: number, y: number, w: number, size: number, more: Partial<Print> = {}): number => {
    const print = { text, x, y, w, size, ...more };
    prints.push(print);
    return heightOf(print, measure);
  };

  let y = edge;
  const title = plan.title.replace(/\s+/g, " ").trim() || words.untitled;
  y += say(title, edge, y, wide, title.length > 60 ? 20 * Math.min(z, 1.3) : 27 * z, { bold: true }) + 9 * z;
  bars.push({ x: edge, y, w: wide, h: 2.4 });
  y += 10 * z;
  y += say(words.needed, edge, y, wide, 9 * z) + 16 * air;
  const caption = 9.5 * z;
  const box = 13 * z;

  type Line = { ask?: keyof Composed["asked"]; kind: "Text" | "Paragraph" | "Signature"; name: string; h: number; required?: boolean };
  /** One or two boxes beside each other, with their names above them. */
  const row = (items: readonly Line[], shares: readonly number[] = items.map(() => 1 / items.length)) => {
    const room = wide - gap * (items.length - 1);
    let x = edge;
    const top = Math.max(...items.map((item, at) => heightOf({ text: item.name, w: room * shares[at], size: caption, bold: true }, measure)));
    items.forEach((item, at) => {
      const w = room * shares[at];
      const text = item.required ? `${item.name} *` : item.name;
      const h = heightOf({ text, w, size: caption, bold: true }, measure);
      say(text, x, y + top - h, w, caption, { bold: true });
      fields.push({ x, y: y + top + 3 * z, w, h: item.h, kind: item.kind, name: item.name, required: item.required, ask: item.ask });
      x += w + gap;
    });
    y += top + 3 * z + Math.max(...items.map((item) => item.h)) + 13 * air;
  };
  const text = (name: string, ask: Line["ask"], required = false): Line => ({ ask, kind: "Text", name, h: 24 * z, required });

  if (has("name")) row([text(words.name, "name", true)]);
  const pair = [has("email") && text(words.email, "email", plan.back === "email"), has("phone") && text(words.phone, "phone"), has("date") && text(words.date, "date")].filter((one) => one !== false);
  while (pair.length) row(pair.splice(0, pair.length === 3 ? 3 : 2));

  if (has("choice")) {
    const answers = choicesOf(plan.answers || words.answers).slice(0, 12);
    const question = plan.question.trim() || words.choice;
    y += say(question, edge, y, wide, caption, { bold: true }) + 6 * z;
    let x = edge;
    answers.forEach((answer) => {
      const w = Math.min(wide - box * 1.5, measure(answer, 10 * z) + 4);
      if (x > edge && x + box * 1.45 + w > edge + wide) {
        x = edge;
        y += box * 1.6;
      }
      fields.push({ x, y, w: box, h: box, kind: "Radio", name: question, choices: answer, ask: "choice" });
      say(answer, x + box * 1.45, y + 0.4, w, 10 * z);
      x += box * 1.45 + w + 20;
    });
    y += box + 14 * air;
  }
  if (has("own")) row([text(plan.own.trim() || words.own, "own")]);
  if (has("long")) row([{ ask: "long", kind: "Paragraph", name: words.long, h: 74 * z * Math.min(1, air) }]);
  if (has("consent")) {
    fields.push({ x: edge, y, w: box, h: box, kind: "Checkbox", name: words.consent, required: true, ask: "consent" });
    y += Math.max(box, say(`${words.consent} *`, edge + box * 1.6, y + 0.4, wide - box * 1.6, 10 * z)) + 14 * air;
  }
  if (has("signature")) row([{ ask: "signature", kind: "Signature", name: words.signature, h: 46 * z, required: true }, text(words.signedOn, "signedOn")], [0.66, 0.34]);

  // The foot of the page tells where the form goes, and who made it.
  const low = Math.min(z, 1.25);
  const back = { text: words.back, w: wide * 0.56, size: 10 * low };
  const tall = Math.max(58 * low, heightOf(back, measure) + 20);
  const top = page.height - edge - tall;
  bars.push({ x: edge, y: top, w: wide, h: 1, faint: true });
  say(back.text, edge, top + 11, back.w, back.size);
  const seal = { x: edge + wide * 0.62, y: top + 4, w: wide * 0.38, h: tall - 23 * low };
  if (plan.signed) {
    bars.push({ x: seal.x, y: top + tall - 18 * low, w: seal.w, h: 0.8 });
    say(words.issued, seal.x, top + tall - 15 * low, seal.w, 8 * low);
  }
  return { prints, bars, fields, seal, free: { x: edge, y, w: wide, h: Math.max(0, top - y) }, foot: { x: edge, y: top + 8, w: back.w, h: tall - 16 }, full: y > top - 4, font: Math.round(11 * Math.min(z, 1.3)) };
}

/** A text as part of an address. A PDF puts addresses between brackets, so that those are spelled out too. */
const coded = (text: string) => encodeURIComponent(text.replace(/\p{Cs}/gu, "")).replace(/[()]/g, (one) => (one === "(" ? "%28" : "%29"));

export function compose(plan: Plan, words: Words, measure: Measure, rtl = false): Composed {
  // Large and airy while there is room, and tighter with every part that is added.
  const fits: Fit[] = [...[1.6, 1.5, 1.4, 1.3, 1.2, 1.1].flatMap((z) => [{ z, air: 1.5 }, { z, air: 1.1 }]), ...[1, 0.85, 0.7, 0.55, 0.4].map((air) => ({ z: 1, air }))];
  let draft = layout(plan, words, measure, fits[0]);
  for (const fit of fits.slice(1)) if (draft.full) draft = layout(plan, words, measure, fit);
  const flip = <T extends Area>(area: T): T => (rtl ? { ...area, x: page.width - area.x - area.w } : area);
  const plainDrawing: Drawing = { ...page, prints: draft.prints, bars: draft.bars, boxes: [], rounds: [] };
  const drawing = rtl ? mirrored(plainDrawing) : plainDrawing;
  const g = shapeOf(page);
  const controls = labelsOf(drawing.prints, page, measure);
  // Buttons of one question share its name. Everything else gets a name of its own.
  const shared = new Map<string, string>();
  const asked: Composed["asked"] = {};
  for (const field of draft.fields) {
    const name = field.kind === "Radio" ? (shared.get(field.name) ?? unique(field.name, controls, [])) : unique(field.name, controls, []);
    if (field.kind === "Radio") shared.set(field.name, name);
    if (field.ask) asked[field.ask] = name;
    const place = toPercent(flip(field), g);
    // Answers look typed, which tells them from what is printed.
    controls.push({ ...newControl(controls.length + 1, 0, field.kind, g, controls, [], { name, place }), ...plain, name, choices: field.choices ?? "", required: field.required ?? false, align: rtl ? "right" : "left", typeface: "Courier", font: draft.font });
  }
  const to = plan.address.trim();
  return { ...drawing, controls, asked, seal: flip(draft.seal), free: draft.free, link: plan.back === "email" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to) ? { ...flip(draft.foot), to: `mailto:${coded(to).replace("%40", "@")}?subject=${coded(plan.title.trim() || words.untitled)}` } : undefined };
}
