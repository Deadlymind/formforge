// What the files are called: "Entry form-fillable.pdf" goes out, and
// "Entry form-filled.pdf" comes back.
import { t } from "@/i18n";
import { fileName } from "@/kit";

/** The name of a form, without its ending and without the marks that are put on it here. */
export function stemOf(name: string): string {
  const stem = name.replace(/\.pdf$/i, "");
  const mark = ["fillable", "filled", t("fillable"), t("filled")].find((one) => stem.toLowerCase().endsWith(`-${one.toLowerCase()}`));
  return (mark ? stem.slice(0, -mark.length - 1) : stem) || "form";
}
/** `mark` is a word in the language of the visitor. */
export const marked = (name: string, mark: string) => fileName(`${stemOf(name)}-${mark}`, "pdf", "form");
