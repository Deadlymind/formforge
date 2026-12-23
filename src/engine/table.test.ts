import { expect, it } from "vitest";
import { collect, copiesIn, type Said, tally, titleOf, toCsv, twins } from "./table";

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

it("lets no answer become a formula in a CSV", () => {
  const line = (text: string) => toCsv(collect([{ id: 1, file: "a.pdf", fields: [field("Note", { value: [text] })] }], words), { file: "File" }).split("\r\n")[1].slice(6);
  for (const text of ["=1+1", "@SUM(A1)", "+49-30-123", "-1-1", "+A1", "-2+cmd|x", "＝1+1", "＋1", "\t=1"]) expect(line(text).replace(/^"/, "").startsWith("'"), text).toBe(true);

  for (const text of ["+49 (30) 123.45", "-5", "- 3", "1-1", "a=b"]) expect(line(text), text).toBe(text);
});

it("notices the same answers in two files", () => {
  const says = (id: number, name: string, more: Partial<Said> = {}) => ({ id, file: `${id}.pdf`, fields: [field("Name", { value: name ? [name] : [], ...more }), field("Boat", { kind: "Radio", value: ["Four"] })] });
  expect(twins([says(1, "Ida"), says(2, "Otto"), says(3, "Ida"), says(4, "Ida")])).toEqual([{ file: "3.pdf", same: "1.pdf" }, { file: "4.pdf", same: "1.pdf" }]);
  // Two people may well tick the same boat.
  expect(twins([says(1, ""), says(2, "")])).toEqual([]);
});

it("quotes what would break a table", () => {
  const table = collect([{ id: 1, file: "a.pdf", fields: [field("Note", { value: ['She said "no",\nthen left'] })] }], words);
  expect(toCsv(table, { file: "File", separator: ";" })).toBe('\uFEFFFile;Note\r\na.pdf;"She said ""no"",\nthen left"\r\n');
});
