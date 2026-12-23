import { crc32 } from "node:zlib";
import { expect, it } from "vitest";
import { collect, type Said } from "./table";
import { letterOf, toXlsx } from "./xlsx";

/** The files in a zip that is not squeezed, by the list at its end. */
function unzip(bytes: Uint8Array): Map<string, string> {
  const view = new DataView(bytes.buffer, bytes.byteOffset);
  const read = new TextDecoder();
  const end = bytes.length - 22;
  expect(view.getUint32(end, true)).toBe(0x06054b50);
  const files = new Map<string, string>();
  let at = view.getUint32(end + 16, true);
  for (let left = view.getUint16(end + 10, true); left > 0; left -= 1) {
    expect(view.getUint32(at, true)).toBe(0x02014b50);
    const [sum, size, long, start] = [view.getUint32(at + 16, true), view.getUint32(at + 24, true), view.getUint16(at + 28, true), view.getUint32(at + 42, true)];
    const name = read.decode(bytes.subarray(at + 46, at + 46 + long));
    expect(view.getUint32(start, true)).toBe(0x04034b50);
    const from = start + 30 + view.getUint16(start + 26, true) + view.getUint16(start + 28, true);
    const own = bytes.subarray(from, from + size);
    expect(crc32(own), name).toBe(sum);
    files.set(name, read.decode(own));
    at += 46 + long;
  }
  expect(at).toBe(end);
  return files;
}
const sheetOf = (...answers: string[]) => {
  const fields = answers.map((one, at): Said => ({ name: `Q${at + 1}`, label: "", kind: "Text", value: one ? [one] : [], options: [], required: false }));
  const files = unzip(toXlsx(collect([{ id: 1, file: "a.pdf", fields }], { yes: "Yes", no: "No", signed: "Signed" }), { file: "File", missing: "missing", sheet: "Answers: 2026/27" }));
  return { files, sheet: files.get("xl/worksheets/sheet1.xml") ?? "" };
};

it("counts columns the way a spreadsheet does", () => {
  expect([0, 25, 26, 51, 52, 701, 702].map(letterOf)).toEqual(["A", "Z", "AA", "AZ", "BA", "ZZ", "AAA"]);
});

it("keeps every answer as it was written", () => {
  const written = ["01067", "+4930123456", "1/2", "5.12", "1e5", "12345678901234567890", "=SUM(A1)", "true", "4 5"];
  const { sheet } = sheetOf(...written);
  for (const [at, one] of written.entries()) expect(sheet).toContain(`<c r="${letterOf(at + 1)}2" s="1" t="inlineStr"><is><t xml:space="preserve">${one}</t></is></c>`);
  // Nothing in it can be worked out, so nothing in it can do harm.
  expect(sheet).not.toMatch(/<f[ >]/);
});

it("writes whole numbers as numbers, so that they can be added up", () => {
  const { sheet } = sheetOf("4", "0", "-12", "2026");
  for (const [at, one] of ["4", "0", "-12", "2026"].entries()) expect(sheet).toContain(`<c r="${letterOf(at + 1)}2"><v>${one}</v></c>`);
});

it("survives every letter that somebody may type", () => {
  const { files, sheet } = sheetOf('<b>&"', "a\r\nb\u0007c", "_x0041_", "سعيد 🎃", "x".repeat(40_000), "");
  expect(sheet).toContain('preserve">&lt;b&gt;&amp;&quot;</t>');
  expect(sheet).toContain('preserve">a\nbc</t>');
  expect(sheet).toContain('preserve">_x005F_x0041_</t>');
  expect(sheet).toContain('preserve">سعيد 🎃</t>');
  expect(sheet).toContain(`preserve">${"x".repeat(32_766)}…</t>`);
  expect(sheet).toContain('preserve">missing</t>');
  expect([...files.keys()]).toEqual(["[Content_Types].xml", "_rels/.rels", "xl/workbook.xml", "xl/_rels/workbook.xml.rels", "xl/styles.xml", "xl/worksheets/sheet1.xml"]);
  // Some signs may not stand in the name of a sheet.
  expect(files.get("xl/workbook.xml")).toContain('name="Answers  2026 27"');
});
