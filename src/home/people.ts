// Six people who do not exist. They fill in whatever form the visitor has made,
// and some of them forget things.
import type { Ask, Composed } from "@/engine/compose";
import { isField, keyOf } from "@/engine/model";
import type { Said } from "@/engine/table";
import { locale, t } from "@/i18n";

type Asked = Ask | "signedOn";
type Person = { name: string; mail: string; phone: string; born: string; choice: number; own: () => string; long: () => string; forgets: readonly Asked[] };
const people: readonly Person[] = [
  { name: "Ida Quill", mail: "ida@example.com", phone: "020 7946 0018", born: "1961-05-04", choice: 0, own: () => t("Four, and a wheelbarrow"), long: () => t("Please keep it away from the geese."), forgets: [] },
  { name: "Otto Brandt", mail: "otto@example.com", phone: "020 7946 0143", born: "1978-11-19", choice: 2, own: () => t("Just me"), long: () => t("I will need two chairs."), forgets: ["email", "phone"] },
  { name: "Meera Patel", mail: "meera@example.com", phone: "020 7946 0527", born: "1990-02-28", choice: 1, own: () => t("Ask me again in October"), long: () => "", forgets: ["consent"] },
  { name: "Luis Ferro", mail: "luis@example.com", phone: "020 7946 0361", born: "1954-08-12", choice: 0, own: () => t("It depends on the weather"), long: () => t("It has a name, and answers to it."), forgets: ["date"] },
  { name: "Aiko Mori", mail: "aiko@example.com", phone: "020 7946 0719", born: "1987-07-30", choice: 3, own: () => "", long: () => t("No photographs before noon."), forgets: ["signature", "signedOn"] },
  { name: "Samuel Oakes", mail: "samuel@example.com", phone: "020 7946 0275", born: "1969-12-06", choice: 1, own: () => t("Two, if they are careful"), long: () => "", forgets: ["choice"] },
];

export type Answered = { name: string; file: string; /** By what was asked. */ says: Partial<Record<Asked, string>>; choice: number };
/** They sign one after the other, and the last of them does it on this day. */
export const answers = (today = Date.now()): Answered[] => {
  const date = new Intl.DateTimeFormat(locale(), { dateStyle: "medium", timeZone: "UTC" });
  return people.map((one, at) => {
    const signedOn = date.format(new Date(today - (people.length - 1 - at) * 86_400_000));
    const says: Answered["says"] = { name: one.name, email: one.mail, phone: one.phone, date: date.format(new Date(one.born)), own: one.own(), long: one.long(), consent: "x", signature: one.name, signedOn, choice: "x" };
    for (const forgotten of one.forgets) delete says[forgotten];
    return { name: one.name, file: `${one.name.toLowerCase().replace(" ", "-")}.pdf`, says, choice: one.choice };
  });
};

/** What the fields of a form say once one of them has filled it in, field by field. */
export function saidBy({ controls, asked }: Composed, person: Answered): Said[] {
  const fields: Said[] = [];
  const askOf = new Map(Object.entries(asked).map(([ask, name]) => [name, ask as Asked]));
  for (const { kind, name, choices, required } of controls.filter(isField)) {
    const known = fields.find((one) => one.name === keyOf(name));
    if (known) {
      known.options.push({ value: String(known.options.length), label: choices });
      continue;
    }
    const options = kind === "Radio" ? [{ value: "0", label: choices }] : kind === "Checkbox" ? [{ value: "Yes", label: "Yes" }] : [];
    fields.push({ name: keyOf(name), label: name, kind: kind as Said["kind"], value: [], options, required });
  }
  return fields.map((field) => {
    const said = person.says[askOf.get(field.label) as Asked];
    return said ? { ...field, value: [field.kind === "Radio" ? String(person.choice % field.options.length) : said] } : field;
  });
}
