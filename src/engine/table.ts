// Forms that came back, as one table: a row for every file, a column for every
// question. Nothing is guessed: an answer that is missing is marked as missing.
import type { FieldKind, FormField } from "./read";
import { keyOf } from "./model";

/** What a filled field says, without the parts of the PDF it came from. */
export type Said = Pick<FormField, "name" | "label" | "kind" | "value" | "options" | "required">;
export type Reply = { id: number; file: string; fields: readonly Said[] };

/** One answer out of several. Some programs make round buttons for that, others boxes of which only one can be ticked. */
export const isChoice = ({ kind, options }: Pick<Said, "kind" | "options">): boolean => kind === "Radio" || (kind === "Checkbox" && options.length > 1);

/** The fields that people fill in. Buttons only do something, and what was printed for them to read is no answer. */
export function saidIn(fields: readonly FormField[]): Said[] {
  return fields
    .filter((field) => field.kind !== "Button" && field.places.length + field.value.length > 0 && (!field.readOnly || field.value.length > 0))
    .map(({ name, label, kind, value, options, required }) => ({ name, label, kind, value, options, required }));
}
/** The copies of a form in one file. When filled forms are joined, all their fields are there again for every person. */
export function copiesIn(said: readonly Said[]): Said[][] {
  const again = new Map<string, Said[]>();
  for (const field of said) again.set(field.name, [...(again.get(field.name) ?? []), field]);
  const several = [...again.values()].filter((one) => one.length > 1).length;
  if (several * 2 > again.size) {
    const copies: Said[][] = [];
    const times = new Map<string, number>();
    for (const field of said) {
      const at = times.get(field.name) ?? 0;
      times.set(field.name, at + 1);
      copies[at] ??= [];
      copies[at].push(field);
    }
    return copies;
  }
  // Here and there a name is used twice in a single form. Then both answers belong to it.
  return [[...again.values()].map(([first, ...more]) => (more.length ? { ...first, value: [...new Set([first, ...more].flatMap((one) => one.value))] } : first))];
}

export type Column = {
  /** The full name of the field in the PDF. */
  key: string;
  title: string;
  kind: FieldKind;
  required: boolean;
  /** The answers one could choose from. A single box to tick is no choice. */
  options: string[];
};
export type Cell = { text: string; /** One by one, where several answers were chosen. */ each?: string[]; state: "given" | "missing" | "absent" };
export type Row = { id: number; file: string; cells: Cell[]; missing: number };
export type Table = { columns: Column[]; rows: Row[] };
export type TableWords = { yes: string; no: string; signed: string };

/** Names such as "Text1" or "topmostSubform[0].Page1[0].f1_01[0]" come from a program, not a person. */
const isMachineMade = (name: string) => /[[\]#]|^(?:text|textfield|text field|check box|checkbox|dropdown|combo box|combobox|field|undefined|untitled|f\d|c\d|group|signature|radio button|feld|champ|campo)[\s_-]*\d*(?:_\d+)*$/i.test(name.split(".").at(-1) ?? name);

export function titleOf(field: Pick<Said, "name" | "label">): string {
  const label = field.label.trim();
  if (!label) return field.name;
  return keyOf(label) === field.name || isMachineMade(field.name) ? label : field.name;
}

export function answerOf(field: Said, words: TableWords): Cell {
  const { kind, value, options, required } = field;
  if (kind === "Checkbox" && !isChoice(field)) {
    // Leaving a box empty is an answer too, unless the form insists on the tick.
    if (value.length) return { text: words.yes, state: "given" };
    return required ? { text: "", state: "missing" } : { text: words.no, state: "given" };
  }
  if (kind === "Signature") return value.length ? { text: words.signed, state: "given" } : { text: "", state: "missing" };
  const each = value.map((one) => options.find((option) => option.value === one)?.label ?? one);
  const text = each.join("; ").trim();
  if (!text) return { text: "", state: "missing" };
  return each.length > 1 ? { text, each, state: "given" } : { text, state: "given" };
}

const offered = (field: Said): string[] => (field.kind === "Checkbox" && !isChoice(field) ? [] : field.options.map((one) => one.label));

export function collect(replies: readonly Reply[], words: TableWords): Table {
  const columns: Column[] = [];
  const byKey = new Map<string, Column>();
  for (const { fields } of replies) {
    let before = -1;
    for (const field of fields) {
      const known = byKey.get(field.name);
      if (known) {
        before = columns.indexOf(known);
        known.required ||= field.required;
        for (const option of offered(field)) if (!known.options.includes(option)) known.options.push(option);
        // A signature that has been drawn comes back as a text that says so.
        if (field.kind === "Signature") known.kind = "Signature";
        continue;
      }
      const column: Column = { key: field.name, title: titleOf(field), kind: field.kind, required: field.required, options: offered(field) };
      byKey.set(field.name, column);
      // A question that only some forms have stands behind the one before it.
      before += 1;
      columns.splice(before, 0, column);
    }
  }
  const rows = replies.map(({ id, file, fields }) => {
    const own = new Map(fields.map((field) => [field.name, field]));
    const cells = columns.map((column): Cell => {
      const field = own.get(column.key);
      return field ? answerOf(field, words) : { text: "", state: "absent" };
    });
    return { id, file, cells, missing: cells.filter((cell) => cell.state === "missing").length };
  });
  return { columns, rows };
}

/** How often each answer was given, also those that nobody chose. */
export function tally(table: Table, column: number): { text: string; count: number }[] {
  const counts = new Map<string, number>(table.columns[column].options.map((one) => [one, 0]));
  for (const row of table.rows) {
    const cell = row.cells[column];
    if (cell.state !== "given") continue;
    for (const text of cell.each ?? [cell.text]) counts.set(text, (counts.get(text) ?? 0) + 1);
  }
  return [...counts].map(([text, count]) => ({ text, count }));
}
/** Whether counting the answers of a column says something. */
export const isCountable = (column: Column) => ["Checkbox", "Radio", "Dropdown", "List"].includes(column.kind);

/**
 * Forms that say the same as one before them, although their files differ.
 * Something in them must have been typed: the same ticks are often no accident.
 */
export function twins(replies: readonly Reply[]): { file: string; same: string }[] {
  const first = new Map<string, string>();
  const found: { file: string; same: string }[] = [];
  for (const { file, fields } of replies) {
    if (!fields.some((one) => (one.kind === "Text" || one.kind === "Paragraph") && one.value.length)) continue;
    const says = JSON.stringify(fields.map(({ name, value }) => [name, value]));
    const same = first.get(says);
    if (same === undefined) first.set(says, file);
    else found.push({ file, same });
  }
  return found;
}

export type CsvOptions = { separator?: "," | ";" | "\t"; /** What stands in place of an answer that is missing. */ missing?: string; file: string };
/** The table as CSV, the way spreadsheets read it: with a mark for UTF-8 and quotes where needed. */
export function toCsv({ columns, rows }: Table, { separator = ",", missing = "", file }: CsvOptions): string {
  const cell = (text: string) => {
    // Spreadsheets run a text that starts like a formula, and work out +49-30-123. Plain numbers are harmless.
    const safe = /^[=@\t\r\n＝＠＋－]|^[+-](?![\d\s().,]*$)/.test(text) ? `'${text}` : text;
    return /["\r\n]/.test(safe) || safe.includes(separator) || safe !== safe.trim() ? `"${safe.replaceAll('"', '""')}"` : safe;
  };
  const lines = [[file, ...columns.map((one) => one.title)], ...rows.map((row) => [row.file, ...row.cells.map((one) => (one.state === "missing" ? missing : one.text))])];
  return `\uFEFF${lines.map((line) => line.map(cell).join(separator)).join("\r\n")}\r\n`;
}
