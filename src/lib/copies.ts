// Fills in real copies of a form, the way a handful of people would.
import type { Composed } from "@/engine/compose";
import { keyOf } from "@/engine/model";
import { browserPen } from "@/engine/paint";
import { t } from "@/i18n";
import type { Answered } from "@/home/people";

export async function fillCopies(form: { bytes: Uint8Array; composed: Composed }, crowd: readonly Answered[]): Promise<File[]> {
  const [{ fillPdf }, { loadPdf, readForm }] = await Promise.all([import("@/engine/fill"), import("@/engine/read")]);
  const { fields } = readForm(await loadPdf(form.bytes));
  const { asked } = form.composed;
  const files: File[] = [];
  for (const person of crowd) {
    const answers: Record<string, string[]> = {};
    for (const [ask, name] of Object.entries(asked)) {
      const said = person.says[ask as keyof Answered["says"]];
      const field = fields.find((one) => one.name === keyOf(name));
      if (!said || !field || ask === "signature") continue;
      answers[field.name] = [ask === "choice" ? field.options[person.choice % field.options.length].value : ask === "consent" ? field.options[0].value : said];
    }
    const signatures = asked.signature && person.says.signature ? { [keyOf(asked.signature)]: { typed: person.name } } : undefined;
    const bytes = await fillPdf(form.bytes, { answers, signatures, signedText: t("Signed"), pen: browserPen });
    files.push(new File([bytes as Uint8Array<ArrayBuffer>], person.file, { type: "application/pdf" }));
  }
  return files;
}
