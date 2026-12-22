// Turns places that were found on a page into fields.
import { type Control, type Geometry, constrain, type Kind, newControl, toPercent, toPoints, unique } from "../model";
import type { Found } from "./suggest";

/** What a field is called when nothing is written beside it. */
export type KindNames = Readonly<Partial<Record<Kind, string>>>;

/** `found` is in percent of the page. The new fields are numbered on from the ones there are. */
export function fieldsFrom(found: readonly Found[], page: number, g: Geometry, controls: readonly Control[], reserved: readonly string[], names: KindNames): Control[] {
  const made: Control[] = [];
  const questions = new Map<number, string>();
  const first = Math.max(0, ...controls.map((one) => one.id)) + 1;
  for (const one of found) {
    const all = [...controls, ...made];
    const seed = one.name || names[one.kind] || "Field";
    const known = one.group === undefined ? undefined : questions.get(one.group);
    const name = known ?? unique(seed, all, reserved);
    if (one.group !== undefined) questions.set(one.group, name);
    const box = toPoints(one, g);
    // The printed line stays visible around the field.
    const edge = one.from === "box" ? 1 : 0;
    const place = constrain(toPercent({ x: box.x + edge, y: box.y + edge, w: box.w - 2 * edge, h: box.h - 2 * edge }, g), g);
    made.push({
      ...newControl(first + made.length, page, one.kind, g, all, reserved, { name, place }),
      name,
      choices: one.option ?? "",
      required: one.required,
      outline: false,
      font: one.cells ? Math.max(8, Math.min(16, Math.round(box.h * 0.62))) : Math.max(7, Math.min(11, Math.round(box.h * 0.6))),
      ...(one.cells ? { limit: one.cells, comb: true } : {}),
    });
  }
  return made;
}
