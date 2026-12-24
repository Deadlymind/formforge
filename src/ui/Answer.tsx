// One cell in a table of answers.
import type { Cell } from "@/engine/table";
import { t } from "@/i18n";

/** A date such as “19 de dez. de 2026”. It stays on one line. */
const isDate = (text: string) => text.length < 20 && /^\p{Nd}.*\p{Nd}{4}\P{Nd}*$/u.test(text);

/** How much room a text asks for in a table that has little of it. */
export const lengthOf = (text: string) => (text.length < 14 || isDate(text) ? "short" : text.length > 60 ? "long" : text.length > 24 ? "line" : undefined);

/** Without a cell the place stays white: nobody has read its form yet. */
export function Answer({ cell }: { cell?: Cell }) {
  const given = cell?.state === "given" ? cell.text : undefined;
  return (
    <td data-state={cell?.state} data-length={given === undefined ? undefined : lengthOf(given)}>
      {cell ? <span>{given === undefined ? cell.state === "missing" ? t("missing") : t("not asked") : <bdi>{given}</bdi>}</span> : null}
    </td>
  );
}
