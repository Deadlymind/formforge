// Ready-made files for people who want to look around first.
import { claim } from "@/engine/claim";
import { compose } from "@/engine/compose";
import { browserPen } from "@/engine/paint";
import { firstOrder, planOf } from "@/home/order";
import { answers } from "@/home/people";
import { locale, rtl, t } from "@/i18n";
import { claimWords, planWords } from "./words";

const options = (title: string) => ({ pen: browserPen, title, language: locale() });

async function entryForm() {
  const { issue } = await import("@/engine/issue");
  const plan = planOf(firstOrder());
  const composed = compose(plan, planWords(plan), browserPen.measure, rtl());
  const { bytes } = await issue(composed, undefined, options(plan.title));
  return { name: `${plan.title}.pdf`, bytes, composed };
}

/** The entry form of the home page, ready to be filled in. */
export async function exampleForm(): Promise<{ name: string; bytes: Uint8Array }> {
  const { name, bytes } = await entryForm();
  return { name, bytes };
}

/** Six copies of it that came back. */
export async function exampleReplies(): Promise<File[]> {
  const { fillCopies } = await import("./copies");
  return fillCopies(await entryForm(), answers());
}

/** A claim on paper: lines, boxes and words, and not a single field. */
export async function exampleClaim(): Promise<{ name: string; bytes: Uint8Array }> {
  const { printDrawing } = await import("@/engine/issue");
  const title = t("Claim for a lost umbrella");
  return { name: `${title}.pdf`, bytes: await printDrawing(claim(claimWords(), browserPen.measure, rtl()), options(title)) };
}
