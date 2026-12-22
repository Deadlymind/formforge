// The printed words of the samples, in the language of the visitor. Forms are
// written in it when they are made, because a PDF cannot be translated later.
import type { ClaimWords } from "@/engine/claim";
import type { Plan, Words } from "@/engine/compose";
import type { KindNames } from "@/engine/find/take";
import type { TableWords } from "@/engine/table";
import { t } from "@/i18n";

export const claimWords = (): ClaimWords => ({
  title: t("Claim for a lost umbrella"),
  number: t("Claim number"),
  name: t("Your name"),
  email: t("Email address"),
  place: t("Where did you last see it?"),
  day: t("On what day?"),
  look: t("It is"),
  black: t("black"),
  plain: t("another colour"),
  broken: t("already broken"),
  rain: t("Was it raining?"),
  yes: t("Yes"),
  no: t("No"),
  story: t("How did you two part?"),
  signature: t("Signature of the owner"),
  date: t("Date"),
});

export const kindNames = (): KindNames => ({
  Text: t("Text"),
  Paragraph: t("Paragraph"),
  Checkbox: t("Checkbox"),
  Radio: t("Pick one"),
  Dropdown: t("Dropdown"),
  Signature: t("Signature"),
});

export function planWords(plan: Pick<Plan, "back" | "address" | "by">): Words {
  const { back, by } = plan;
  const address = plan.address.trim();
  const sentence = () => {
    if (back === "email") {
      if (!address) return by ? t("Send this form back by {date}.", { date: by }) : t("Send this form back by email.");
      return by ? t("Send this form by email to {address} by {date}.", { address, date: by }) : t("Send this form by email to {address}.", { address });
    }
    if (!address) return by ? t("Print this form, sign it and bring it back by {date}.", { date: by }) : t("Print this form, sign it and bring it back.");
    return by ? t("Print this form, sign it and bring it to {address} by {date}.", { address, date: by }) : t("Print this form, sign it and bring it to {address}.", { address });
  };
  return {
    name: t("Full name"),
    email: t("Email address"),
    phone: t("Phone"),
    date: t("Date of birth"),
    own: t("Your own question"),
    long: t("Anything else we should know?"),
    consent: t("I have read the rules and will keep to them."),
    signature: t("Signature"),
    signedOn: t("Date"),
    untitled: t("Untitled form"),
    choice: t("Pick one"),
    answers: `${t("Yes")}\n${t("No")}`,
    needed: t("Boxes marked with * have to be filled in."),
    back: sentence(),
    issued: t("Issued by"),
  };
}

export const tableWords = (): TableWords => ({ yes: t("Yes"), no: t("No"), signed: t("Signed") });
