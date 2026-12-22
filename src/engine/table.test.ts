import { expect, it } from "vitest";
import { collect, copiesIn, type Said, tally, titleOf, toCsv } from "./table";

const field = (name: string, more: Partial<Said> = {}): Said => ({ name, label: "", kind: "Text", value: [], options: [], required: false, ...more });
const words = { yes: "Yes", no: "No", signed: "Signed" };

it("calls columns what people would call them", () => {
  expect(titleOf(field("No of guests", { label: "No. of guests" }))).toBe("No. of guests");
  expect(titleOf(field("topmostSubform[0].Page1[0].f1_01[0]", { label: "Family name" }))).toBe("Family name");
  expect(titleOf(field("Text12", { label: "Town" }))).toBe("Town");
  expect(titleOf(field("Town", { label: "The place where you live" }))).toBe("Town");
});

it("puts questions that only some forms have where they belong", () => {
  const table = collect(
    [
      { id: 1, file: "a.pdf", fields: [field("Name", { value: ["Ida"] }), field("Town")] },
      { id: 2, file: "b.pdf", fields: [field("Name", { value: ["Otto"] }), field("Phone", { value: ["+49 (30) 123"] }), field("Town", { value: ["Ulm"] })] },
    ],
    words,
  );
  expect(table.columns.map((one) => one.title)).toEqual(["Name", "Phone", "Town"]);
  expect(table.rows[0].cells.map((one) => one.state)).toEqual(["given", "absent", "missing"]);
  expect(table.rows[0].missing).toBe(1);
  // Phone numbers and minus signs are no formulas.
  expect(toCsv(table, { file: "File" })).toContain("Otto,+49 (30) 123,Ulm");
});

it("counts every answer of a list that takes several", () => {
  const options = ["Mon", "Tue", "Wed"].map((label, at) => ({ value: String(at), label }));
  const days = (id: number, ...value: string[]) => ({ id, file: `${id}.pdf`, fields: [field("Days", { kind: "List", options, value })] });
  const table = collect([days(1, "0", "2"), days(2, "2"), days(3)], words);
  expect(table.rows.map((row) => row.cells[0].text)).toEqual(["Mon; Wed", "Wed", ""]);
  expect(tally(table, 0)).toEqual([
    { text: "Mon", count: 1 },
    { text: "Tue", count: 0 },
    { text: "Wed", count: 2 },
  ]);
});

it("keeps both answers when a form uses a name twice", () => {
  const given = (name: string, ...value: string[]) => field(name, { value });
  const copies = copiesIn([given("Name", "Ida"), given("Town", "Ulm"), field("Email"), field("Day"), given("Town", "Ulm"), given("Name", "Quill")]);
  expect(copies.map((copy) => copy.map((one) => one.value))).toEqual([[["Ida", "Quill"], ["Ulm"], [], []]]);
});

it("quotes what would break a table", () => {
  const table = collect([{ id: 1, file: "a.pdf", fields: [field("Note", { value: ['She said "no",\nthen left'] })] }], words);
  expect(toCsv(table, { file: "File", separator: ";" })).toBe('\uFEFFFile;Note\r\na.pdf;"She said ""no"",\nthen left"\r\n');
});
