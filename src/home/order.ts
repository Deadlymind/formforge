// What the visitor has filled in on the home page, and the form that comes of it.
import type { Ask, Plan } from "@/engine/compose";
import type { Signature } from "@/engine/fill";
import { locale, t } from "@/i18n";

export type Source = "idea" | "pdf" | "paper";
export type Order = {
  source: Source;
  title: string;
  asks: Ask[];
  question: string;
  answers: string;
  own: string;
  back: Plan["back"];
  address: string;
  /** Year, month and day, or nothing. */
  by: string;
  signature?: Signature;
};

/** Something to look at from the first moment, in the language of the visitor. */
export const firstOrder = (): Order => ({
  source: "idea",
  title: t("Giant vegetable show, entry form"),
  asks: ["name", "email", "choice", "consent", "signature"],
  question: t("What are you bringing?"),
  answers: t("Pumpkin, Marrow, Leek, Something else"),
  own: t("How many people does it take to lift it?"),
  back: "email",
  // Whoever overlooked an address that is not theirs would never see an answer.
  address: "",
  by: "",
});

const writtenDate = (iso: string): string => {
  const date = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? "" : new Intl.DateTimeFormat(locale(), { dateStyle: "long", timeZone: "UTC" }).format(date);
};

/** Answers are written with commas between them, as on paper. */
export const planOf = (order: Order): Plan => ({
  title: order.title,
  asks: order.asks,
  question: order.question,
  answers: order.answers.split(/[,،、，;\n]+/).join("\n"),
  own: order.own,
  back: order.back,
  address: order.address,
  by: order.by ? writtenDate(order.by) : "",
  signed: !!order.signature,
});
