// Six people who do not exist. They fill in whatever form the visitor has made,
// and some of them forget things.
import type { Ask } from "@/engine/compose";
import { locale, t } from "@/i18n";

type Person = { name: string; mail: string; phone: string; born: string; choice: number; own: () => string; long: () => string; forgets: readonly Ask[] };
const people: readonly Person[] = [
  { name: "Ida Quill", mail: "ida@example.com", phone: "020 7946 0018", born: "1961-05-04", choice: 0, own: () => t("Four, and a wheelbarrow"), long: () => t("Please keep it away from the geese."), forgets: [] },
  { name: "Otto Brandt", mail: "otto@example.com", phone: "020 7946 0143", born: "1978-11-19", choice: 2, own: () => t("Just me"), long: () => t("I will need two chairs."), forgets: ["email", "phone"] },
  { name: "Meera Patel", mail: "meera@example.com", phone: "020 7946 0527", born: "1990-02-28", choice: 1, own: () => t("Ask me again in October"), long: () => "", forgets: ["consent"] },
  { name: "Luis Ferro", mail: "luis@example.com", phone: "020 7946 0361", born: "1954-08-12", choice: 0, own: () => t("It depends on the weather"), long: () => t("It has a name, and answers to it."), forgets: ["date"] },
  { name: "Aiko Mori", mail: "aiko@example.com", phone: "020 7946 0719", born: "1987-07-30", choice: 3, own: () => "", long: () => t("No photographs before noon."), forgets: ["signature"] },
  { name: "Samuel Oakes", mail: "samuel@example.com", phone: "020 7946 0275", born: "1969-12-06", choice: 1, own: () => t("Two, if they are careful"), long: () => "", forgets: ["choice"] },
];

export type Answered = { name: string; file: string; /** By what was asked. */ says: Partial<Record<Ask, string>>; choice: number };
export const answers = (): Answered[] => {
  const date = new Intl.DateTimeFormat(locale(), { dateStyle: "medium", timeZone: "UTC" });
  return people.map((one) => {
    const says: Answered["says"] = { name: one.name, email: one.mail, phone: one.phone, date: date.format(new Date(one.born)), own: one.own(), long: one.long(), consent: "x", signature: one.name, choice: "x" };
    for (const forgotten of one.forgets) delete says[forgotten];
    return { name: one.name, file: `${one.name.toLowerCase().replace(" ", "-")}.pdf`, says, choice: one.choice };
  });
};
