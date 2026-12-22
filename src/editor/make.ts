// Makes new fields: from a tool, from a place that was found, or as a copy.
import { type Control, constrain, type Geometry, isField, isTick, type Kind, naturalSize, newControl, type Rect, toPercent, toPoints, transfer, unique } from "@/engine/model";
import { fieldsFrom } from "@/engine/find/take";
import { t } from "@/i18n";
import { kindNames } from "@/lib/words";
import type { Sketch } from "./use-finder";

export type Around = { controls: readonly Control[]; reserved: readonly string[]; pages: readonly Geometry[]; /** Which pages have no words of their own. */ wordless: readonly boolean[] };
export const nextId = (controls: readonly Control[]) => Math.max(0, ...controls.map((one) => one.id)) + 1;

/** An answer that no button of the question has yet: "Choice 3". */
export function freeChoice(controls: readonly Control[], name: string): string {
  const taken = new Set(controls.filter((one) => one.kind === "Radio" && one.name === name).map((one) => one.choices.trim()));
  for (let number = taken.size + 1; ; number += 1) {
    const choice = t("Choice {number}", { number });
    if (!taken.has(choice)) return choice;
  }
}

/** `place` is in percent of the page. Without one the field goes where there is room. */
export function makeField(kind: Kind, page: number, { controls, reserved, pages, wordless }: Around, place?: Rect, beside?: Control): Control {
  const names = kindNames();
  const words = {
    name: kind === "Label" ? t("New text") : (names[kind] ?? kind),
    choices: kind === "Dropdown" ? `${t("First option")}\n${t("Second option")}` : kind === "Radio" ? t("Choice {number}", { number: 1 }) : undefined,
    place,
  };
  const made: Control = { ...newControl(nextId(controls), page, kind, pages[page], controls, reserved, words), caption: kind !== "Label" && wordless[page] };
  // A button that is added next to a chosen one belongs to the same question.
  if (kind === "Radio" && beside?.kind === "Radio") return { ...made, name: beside.name, choices: freeChoice(controls, beside.name), required: beside.required, w: beside.w, h: beside.h, outline: beside.outline, caption: beside.caption };
  return made;
}

/** Another button for the same question, below the last one of them. */
export function anotherButton(button: Control, around: Around): Control {
  const group = around.controls.filter((one) => one.kind === "Radio" && one.name === button.name && one.page === button.page);
  const last = group.at(-1) ?? button;
  const before = group.at(-2);
  // It keeps the rhythm of the buttons there are, across or down.
  const step = before ? { x: last.x - before.x, y: last.y - before.y } : { x: 0, y: last.h * 1.7 };
  const place = constrain({ x: last.x + step.x, y: last.y + step.y, w: last.w, h: last.h }, around.pages[button.page]);
  return { ...makeField("Radio", button.page, around, place, button), ...place };
}

/**
 * Copies stand a little lower. Buttons of a question that is copied as a whole get
 * a new question. `from` are the pages that the originals were on.
 */
export function copied(chosen: readonly Control[], { controls, reserved, pages }: Around, page?: number, from = pages): Control[] {
  const made: Control[] = [];
  const questions = new Map<string, string>();
  const ids = new Set(chosen.map((one) => one.id));
  for (const one of chosen) {
    const all = [...controls, ...made];
    const size = page === undefined ? one : transfer(one, page, pages, from);
    const g = pages[size.page];
    const shift = page === undefined || (page === one.page && from === pages) ? toPercent({ x: 12, y: 14, w: 0, h: 0 }, g) : { x: 0, y: 0 };
    const place = constrain({ x: size.x + shift.x, y: size.y + shift.y, w: size.w, h: size.h }, g);
    const base = { ...size, ...place, id: nextId(all) };
    if (!isField(one)) made.push(base);
    else if (one.kind === "Radio") {
      const group = controls.filter((other) => other.kind === "Radio" && other.name === one.name);
      if (group.every((other) => ids.has(other.id)) && (chosen.length > 1 || !group.length)) {
        const name = questions.get(one.name) ?? unique(one.name, all, reserved);
        questions.set(one.name, name);
        made.push({ ...base, name });
      } else made.push({ ...base, value: "", choices: freeChoice(all, one.name) });
    } else made.push({ ...base, name: unique(one.name, all, reserved) });
  }
  return made;
}

export function takeSketches(sketches: readonly Sketch[], { controls, reserved, pages }: Around): Control[] {
  const made: Control[] = [];
  for (const page of [...new Set(sketches.map((one) => one.page))]) made.push(...fieldsFrom(sketches.filter((one) => one.page === page), page, pages[page], [...controls, ...made], reserved, kindNames()));
  return made;
}

/** Turns a field into one of another kind, in a size that suits it. */
export function asKind(one: Control, kind: Kind, { controls, reserved, pages }: Around): Control {
  if (kind === one.kind) return one;
  const g = pages[one.page];
  const box = toPoints(one, g);
  const natural = naturalSize[kind];
  const was = isTick(one);
  const size = isTick({ ...one, kind }) ? { w: Math.min(box.w, box.h, 22), h: Math.min(box.w, box.h, 22) } : was ? natural : { w: box.w, h: kind === "Paragraph" || kind === "Signature" ? Math.max(box.h, natural.h * 0.75) : box.h };
  const place = constrain(toPercent({ x: box.x, y: box.y, ...size }, g), g);
  const others = controls.filter((other) => other.id !== one.id);
  return {
    ...one,
    ...place,
    kind,
    // A button that leaves its question needs a name of its own.
    name: one.kind === "Radio" || kind === "Radio" ? unique(one.name, others, reserved) : one.name,
    value: was || isTick({ ...one, kind }) || kind === "Signature" ? "" : one.value,
    choices: kind === "Dropdown" ? `${t("First option")}\n${t("Second option")}` : kind === "Radio" ? t("Choice {number}", { number: 1 }) : "",
    ...(kind === "Text" || kind === "Paragraph" ? {} : { limit: undefined }),
    comb: kind === "Text" && one.comb,
  };
}

/** A new field in the size that suits its kind, with its upper left corner near a point. */
export const placeAt = (kind: Kind, point: { x: number; y: number }, g: Geometry): Rect => {
  const { w, h } = naturalSize[kind];
  const small = kind === "Checkbox" || kind === "Radio";
  return constrain(toPercent({ x: point.x - (small ? w / 2 : 0), y: point.y - h / 2, w, h }, g), g);
};
