// The table as a file for spreadsheets. When they open a CSV they guess what each
// value might be: 01067 turns into 1067, and 1/2 into a day. Here every cell says
// for itself that it is text, and only whole numbers are numbers.
import type { Table } from "./table";
import { readsFromRight } from "./text";

const sums = Uint32Array.from({ length: 256 }, (_, at) => {
  let one = at;
  for (let bit = 0; bit < 8; bit += 1) one = one & 1 ? (one >>> 1) ^ 0xedb88320 : one >>> 1;
  return one;
});
const sumOf = (bytes: Uint8Array): number => {
  let sum = 0xffffffff;
  for (const byte of bytes) sum = (sum >>> 8) ^ sums[(sum ^ byte) & 255];
  return (sum ^ 0xffffffff) >>> 0;
};
/** Numbers, two or four bytes each, with the smallest byte first. */
function pack(...parts: readonly [size: 2 | 4, value: number][]): Uint8Array {
  const bytes = new Uint8Array(parts.reduce((all, [size]) => all + size, 0));
  const view = new DataView(bytes.buffer);
  let at = 0;
  for (const [size, value] of parts) {
    if (size === 2) view.setUint16(at, value, true);
    else view.setUint32(at, value, true);
    at += size;
  }
  return bytes;
}
/** Puts files into a zip as they are, without squeezing them. */
function zip(files: readonly (readonly [name: string, text: string])[]): Uint8Array<ArrayBuffer> {
  const letters = new TextEncoder();
  const parts: Uint8Array[] = [];
  const list: Uint8Array[] = [];
  let at = 0;
  for (const [title, text] of files) {
    const [name, bytes] = [letters.encode(title), letters.encode(text)];
    // Version, names in UTF-8, nothing squeezed, and the first day that a zip knows.
    const about = pack([2, 20], [2, 0x800], [2, 0], [2, 0], [2, 33], [4, sumOf(bytes)], [4, bytes.length], [4, bytes.length], [2, name.length], [2, 0]);
    parts.push(pack([4, 0x04034b50]), about, name, bytes);
    list.push(pack([4, 0x02014b50], [2, 20]), about, pack([2, 0], [2, 0], [2, 0], [4, 0], [4, at]), name);
    at += 4 + about.length + name.length + bytes.length;
  }
  const size = list.reduce((all, one) => all + one.length, 0);
  const every = [...parts, ...list, pack([4, 0x06054b50], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, size], [4, at], [2, 0])];
  const whole = new Uint8Array(every.reduce((all, one) => all + one.length, 0));
  let next = 0;
  for (const one of every) {
    whole.set(one, next);
    next += one.length;
  }
  return whole;
}

/** So many letters fit into one cell. A program that finds more calls the file damaged. */
const most = 32_767;
const xml = (text: string): string =>
  (text.length > most ? `${text.slice(0, most - 1)}…` : text)
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "")
    // This is how a spreadsheet writes letters that have no sign of their own.
    .replace(/_(?=x[0-9a-f]{4}_)/gi, "_x005F_")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

/** The letters over a column: A to Z, then AA, AB and so on. */
export const letterOf = (column: number): string => (column < 26 ? "" : letterOf(Math.floor(column / 26) - 1)) + String.fromCharCode(65 + (column % 26));
/** Whole numbers can be added up. Everything else stays as it was written, also 01067, 1/2 and 5.12. */
const isNumber = (text: string): boolean => /^(?:0|-?[1-9]\d{0,9})$/.test(text);

const [text, head] = [1, 2];
const open = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const relations = "http://schemas.openxmlformats.org/package/2006/relationships";
const office = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const kind = "application/vnd.openxmlformats-officedocument.spreadsheetml";

export const xlsxType = `${kind}.sheet`;
export function toXlsx({ columns, rows }: Table, { missing = "", file, sheet }: { /** What stands in place of an answer that is missing. */ missing?: string; file: string; sheet: string }): Uint8Array<ArrayBuffer> {
  const heads = [file, ...columns.map((one) => one.title)];
  const lines = rows.map((row) => [row.file, ...row.cells.map((one) => (one.state === "missing" ? missing : one.text))]);
  const cell = (value: string, column: number, row: number, look: number) => {
    const at = `${letterOf(column)}${row}`;
    if (!value) return "";
    if (look === text && column && isNumber(value)) return `<c r="${at}"><v>${value}</v></c>`;
    return `<c r="${at}" s="${look}" t="inlineStr"><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
  };
  const line = (values: readonly string[], at: number, look: number) => `<row r="${at}">${values.map((value, column) => cell(value, column, at, look)).join("")}</row>`;
  const wide = heads.map((title, column) => {
    const longest = [title, ...lines.map((values) => values[column])].reduce((sum, one) => Math.max(sum, ...one.split("\n").map((part) => part.length)), 0);
    return Math.min(60, Math.max(9, longest + 2));
  });
  // A name for a sheet may not have these signs in it, nor be longer than this.
  const name = sheet.replace(/[[\]:*?/\\']/g, " ").trim().slice(0, 31) || "1";
  return zip([
    ["[Content_Types].xml", `${open}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${kind}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${kind}.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${kind}.styles+xml"/></Types>`],
    ["_rels/.rels", `${open}<Relationships xmlns="${relations}"><Relationship Id="rId1" Type="${office}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", `${open}<workbook xmlns="${main}" xmlns:r="${office}"><sheets><sheet name="${xml(name)}" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ["xl/_rels/workbook.xml.rels", `${open}<Relationships xmlns="${relations}"><Relationship Id="rId1" Type="${office}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${office}/styles" Target="styles.xml"/></Relationships>`],
    ["xl/styles.xml", `${open}<styleSheet xmlns="${main}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top"/></xf><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf><xf numFmtId="49" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs></styleSheet>`],
    ["xl/worksheets/sheet1.xml", `${open}<worksheet xmlns="${main}"><sheetViews><sheetView workbookViewId="0"${readsFromRight(heads.slice(1)) ? ' rightToLeft="1"' : ""}><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${wide.map((width, at) => `<col min="${at + 1}" max="${at + 1}" width="${width}" customWidth="1"/>`).join("")}</cols><sheetData>${line(heads, 1, head)}${lines.map((values, at) => line(values, at + 2, text)).join("")}</sheetData></worksheet>`],
  ]);
}
