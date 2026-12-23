// What people see when they open a finished form in another program.
import { degrees, PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, PDFString } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { fillPdf } from "./fill";
import { type Control, display, type Kind, plain } from "./model";
import { inspect, isSignedOver, loadPdf, readForm } from "./read";
import { drawn } from "./testing";
import { measureText, type PaintJob, type Pen } from "./text";
import { buildPdf } from "./write";

/** Pages from other programs: turned, cropped, and with a corner that is not at 0. */
const sheets: { turn: number; media: [number, number, number, number]; crop?: [number, number, number, number] }[] = [
  { turn: 0, media: [0, 0, 595, 842] },
  { turn: 90, media: [0, 0, 595, 842], crop: [50, 80, 500, 700] },
  { turn: 180, media: [-100, -200, 595, 842] },
  { turn: 270, media: [0, 0, 842, 595], crop: [20, 20, 800, 560] },
];
async function sheet({ turn, media, crop }: (typeof sheets)[number], drawing?: string): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage();
  page.setMediaBox(...media);
  if (crop) page.setCropBox(...crop);
  page.setRotation(degrees(turn));
  if (drawing) page.node.set(PDFName.of("Contents"), doc.context.register(doc.context.flateStream(drawing)));
  return doc.save();
}
const field = (kind: Kind, name: string, y: number, more: Partial<Control> = {}): Control => ({ ...plain, id: y, page: 0, kind, name, x: 12, y, w: 46, h: 5, ...more });
const everyKind = (outline: boolean): Control[] =>
  [
    field("Text", "Name", 8),
    field("Paragraph", "Story", 16, { h: 10 }),
    field("Dropdown", "Session", 30, { choices: "Morning\nAfternoon" }),
    field("Text", "Number", 38, { limit: 6, comb: true }),
    field("Checkbox", "Consent", 46, { w: 3, h: 3 }),
    field("Radio", "Size", 54, { w: 3, h: 3, choices: "Small" }),
    field("Radio", "Size", 54, { x: 30, w: 3, h: 3, choices: "Large" }),
  ].map((one, at) => ({ ...one, id: at + 1, outline }));
const answers = { Name: ["Ida Quill"], Story: ["It rained for most of the day, and then it did not."], Session: ["Afternoon"], Number: ["AB12"], Consent: ["Yes"], Size: ["Large"] };

describe("every answer can be seen", () => {
  for (const outline of [true, false])
    for (const kind of sheets)
      it(`on a page turned by ${kind.turn}, ${outline ? "with" : "without"} a border`, async () => {
        const controls = everyKind(outline);
        const blank = await buildPdf(await sheet(kind), controls);
        const empty = await drawn(blank);
        for (const flatten of [false, true]) {
          const full = await drawn(await fillPdf(blank, { answers, flatten }));
          for (const one of controls) {
            const added = full.ink(one) - empty.ink(one);
            if (one.kind === "Radio" && one.choices === "Small") expect(added, "the button that was not chosen").toBeCloseTo(0, 1);
            else expect(added, `${one.name}${flatten ? ", printed for good" : ""}`).toBeGreaterThan(4);
          }
        }
      });

  it("and so is the first text of a field", async () => {
    const seen = await drawn(await buildPdf(await sheet(sheets[0]), [field("Text", "Name", 8, { outline: false, value: "Ida Quill" })]));
    expect(seen.ink(field("Text", "Name", 8))).toBeGreaterThan(4);
  });
});

it("draws nothing around a box without a border", async () => {
  const controls = everyKind(false);
  const seen = await drawn(await buildPdf(await sheet(sheets[0]), controls));
  // One point more on each side, where a frame would stand.
  for (const one of controls) expect(seen.ink({ x: one.x - 0.6, y: one.y - 0.5, w: one.w + 1.2, h: one.h + 1 }), one.name).toBe(0);
});

it("makes a long answer smaller instead of cutting it off", async () => {
  const long = "Bartholomew Montgomery-Featherstonehaugh of Lower Slaughter in Gloucestershire";
  const controls = [field("Text", "Name", 8), field("Text", "Right", 16, { align: "right" }), field("Dropdown", "Pick", 24, { choices: `short\n${long}` }), field("Paragraph", "Story", 32, { h: 6 }), field("Text", "Low", 42, { h: 1.1 })];
  const bytes = await fillPdf(await buildPdf(await sheet(sheets[0]), controls), { answers: { Name: [long], Right: [long], Pick: [long], Story: [`${long}, ${long}, ${long}.`], Low: ["Ägypten"] } });
  const seen = await drawn(bytes);
  for (const one of controls) {
    const reach = seen.reach(one);
    expect(reach, one.name).toBeDefined();
    if (!reach) continue;
    // There is paper left at both ends, so no letter was cut.
    expect(reach.x, `${one.name}, start`).toBeGreaterThan(one.x + 0.3);
    expect(reach.x + reach.w, `${one.name}, end`).toBeLessThan(one.x + one.w - 0.3);
    expect(reach.y + reach.h, `${one.name}, below`).toBeLessThan(one.y + one.h - (one.name === "Low" ? 0 : 0.2));
  }
  const { fields } = readForm(await loadPdf(bytes));
  const style = (name: string) => fields.find((one) => one.name === name)?.dict.lookup(PDFName.of("DA"), PDFString).decodeText();
  // Other programs may write the answer anew. They are told to make it fit too, and the size that was meant is not forgotten.
  expect(style("Name")).toMatch(/ 0 Tf$/);
  expect(fields.find((one) => one.name === "Name")?.size).toBe(11);
  const again = readForm(await loadPdf(await fillPdf(bytes, { answers: { Name: ["Ida"] } }))).fields;
  expect(again.find((one) => one.name === "Name")?.dict.lookup(PDFName.of("DA"), PDFString).decodeText()).toMatch(/ 11 Tf$/);
});

it("puts a typed signature in the same place, whatever its letters", async () => {
  // Letters beyond Western Europe are painted. This stand-in fills its whole picture with ink.
  const ink = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAABHNCSVQICAgIfAhkiAAAAAFzUkdCAK7OHOkAAAANSURBVAiZYxCRj/kPAAJpAY/ZTM/LAAAAAElFTkSuQmCC"), (letter) => letter.charCodeAt(0));
  const asked: PaintJob[] = [];
  const pen: Pen = { measure: measureText, paint: (job) => Promise.resolve(ink).finally(() => asked.push(job)) };
  const box = field("Signature", "Signature", 8, { h: 8 });
  for (const kind of sheets) {
    const blank = await buildPdf(await sheet(kind), [box]);
    const start = async (typed: string) => (await drawn(await fillPdf(blank, { answers: {}, signatures: { Signature: { typed } }, pen }))).reach(box)?.x ?? 0;
    const [written, painted] = [await start("Ida Quill"), await start("Łucja Żak")];
    // It does not stick to the frame.
    expect(written, `turned by ${kind.turn}`).toBeGreaterThan(box.x + 1.5);
    expect(Math.abs(painted - written), `turned by ${kind.turn}`).toBeLessThan(0.7);
  }
  expect(asked[0]).toMatchObject({ lines: ["Łucja Żak"], bold: true, slanted: true });
});

describe("answers and names stand where they belong, whatever the page itself leaves behind", () => {
  const text = "BT /F1 9 Tf 40 40 Td (x) Tj ET";
  const drawings = { "a scale that is never taken back": `0.5 0 0 0.5 30 30 cm ${text}`, "a state too many": `q 0.5 0 0 0.5 0 0 cm ${text}`, "a scale and then a state too many": `0.5 0 0 0.5 0 0 cm q ${text}`, "a state that is taken back twice": `q ${text} Q Q 0.5 0 0 0.5 0 0 cm` };
  const controls = [field("Label", "", 8, { value: "Printed name", w: 30 }), field("Text", "Name", 16)];
  for (const [name, drawing] of Object.entries(drawings))
    it(name, async () => {
      const seen = await drawn(await fillPdf(await buildPdf(await sheet(sheets[0], drawing), controls), { answers: { Name: ["Ida Quill"] }, flatten: true }));
      for (const one of controls) expect(seen.ink(one), one.name || "label").toBeGreaterThan(4);
    });
});

/** A form as a simple program writes it: values, and no pictures of them. */
async function bare(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([400, 400]);
  const { context } = doc;
  const widget = (entries: Record<string, unknown>, box: number[]) => context.register(context.obj({ Type: "Annot", Subtype: "Widget", F: 4, Rect: box, MK: { BC: [0] }, ...entries } as Parameters<typeof context.obj>[0]));
  const fields = [
    widget({ FT: "Tx", T: PDFString.of("Name"), V: PDFString.of("Ida Quill"), DA: PDFString.of("/Helv 11 Tf 0 g") }, [40, 320, 240, 344]),
    widget({ FT: "Btn", T: PDFString.of("Member"), V: "On", AS: "On" }, [40, 280, 60, 300]),
    widget({ FT: "Btn", T: PDFString.of("Guest"), V: "Off" }, [80, 280, 100, 300]),
    widget({ FT: "Tx", T: PDFString.of("Town"), V: PDFString.of("\u00ef\u00bb\u00bfZo\u00c3\u00ab"), DA: PDFString.of("/Helv 11 Tf 0 g") }, [40, 240, 240, 264]),
  ];
  page.node.set(PDFName.of("Annots"), context.obj(fields));
  doc.catalog.set(PDFName.of("AcroForm"), context.obj({ Fields: fields, NeedAppearances: true }));
  return doc.save();
}
it("shows what another program filled in without drawing it", async () => {
  const bytes = await bare();
  const { fields } = inspect(await loadPdf(bytes));
  const named = (name: string) => fields.find((one) => one.name === name);
  expect(named("Member")).toMatchObject({ value: ["On"], options: [{ value: "On" }] });
  // This text is in UTF-8, as newer programs write it.
  expect(named("Town")?.value).toEqual(["Zoë"]);
  for (const flatten of [false, true]) {
    const filled = await fillPdf(bytes, { answers: {}, flatten });
    const seen = await drawn(filled);
    for (const one of fields) expect(seen.ink(one.places[0].rect) > 4, `${one.name}${flatten ? ", printed for good" : ""}`).toBe(one.name !== "Guest");
    if (!flatten) expect((await loadPdf(filled)).catalog.lookup(PDFName.of("AcroForm"), PDFDict).has(PDFName.of("NeedAppearances"))).toBe(false);
  }
});

it("sees a signature that another program put over the field", async () => {
  for (const kind of sheets) {
    const doc = await loadPdf(await buildPdf(await sheet(kind), [field("Signature", "Signature", 60, { h: 8 }), field("Text", "Name", 20)]));
    const page = doc.getPage(0);
    const { fields } = readForm(doc);
    const [signature] = fields;
    const box = signature.places[0].dict.lookup(PDFName.of("Rect"), PDFArray).asRectangle();
    const add = (Subtype: string, x: number, y: number, width: number, height: number) => page.node.addAnnot(doc.context.register(doc.context.obj({ Type: "Annot", Subtype, Rect: [x, y, x + width, y + height] })));
    expect(isSignedOver(doc, signature)).toBe(false);
    // A link, and a pen at the other end of the page, are no signature.
    add("Link", box.x, box.y, box.width, box.height);
    const name = fields[1].places[0].dict.lookup(PDFName.of("Rect"), PDFArray).asRectangle();
    add("Ink", name.x, name.y, name.width, name.height);
    expect(isSignedOver(doc, signature), `turned by ${kind.turn}`).toBe(false);
    add("Ink", box.x + 4, box.y + 3, box.width * 0.6, box.height * 0.9);
    expect(isSignedOver(doc, signature), `turned by ${kind.turn}`).toBe(true);
  }
});

it("calls the answers of a question by their names", async () => {
  const states = async (...choices: string[]) => {
    const bytes = await buildPdf(await sheet(sheets[0]), choices.map((one, at) => field("Radio", "Size", 10 + at * 5, { id: at + 1, w: 3, h: 3, choices: one, value: at ? "" : "checked" })));
    const [group] = readForm(await loadPdf(bytes)).fields;
    return { value: group.value, states: group.places.map((one) => one.state), labels: group.options.map((one) => one.label), listed: group.dict.has(PDFName.of("Opt")) };
  };
  expect(await states("Very good", "Poor")).toEqual({ value: ["Very good"], states: ["Very good", "Poor"], labels: ["Very good", "Poor"], listed: false });
  // Other letters are not safe in such a name. A list beside the numbers says what they stand for.
  expect(await states("Größe 5", "Größe 6")).toEqual({ value: ["0"], states: ["0", "1"], labels: ["Größe 5", "Größe 6"], listed: true });
  expect((await states("Room #12", "Off")).labels).toEqual(["Room #12", "Off"]);
});

it("leaves nothing in the file of an answer that was changed, cleared or taken away", async () => {
  const holds = async (bytes: Uint8Array, word: string) => {
    const hex = [...word].map((letter) => letter.charCodeAt(0).toString(16).padStart(2, "0")).join("").toUpperCase();
    return (await loadPdf(bytes)).context.enumerateIndirectObjects().some(([, one]) => {
      if (one instanceof PDFRawStream) return new TextDecoder("latin1").decode(one.dict.has(PDFName.of("Filter")) ? new Uint8Array((process.getBuiltinModule("zlib") as typeof import("node:zlib")).inflateSync(one.contents)) : one.contents).toUpperCase().includes(hex);
      return (one instanceof PDFDict || one instanceof PDFArray) && one.toString().replace(/00/g, "").toUpperCase().includes(hex);
    });
  };
  const first = await fillPdf(await buildPdf(await sheet(sheets[0]), [field("Text", "Name", 8), field("Text", "Town", 16)]), { answers: { Name: ["Topsecret"], Town: ["Ulm"] } });
  expect(await holds(first, "Topsecret")).toBe(true);
  for (const flatten of [false, true])
    for (const next of [[], ["Somebody else"]]) {
      const second = await fillPdf(first, { answers: { Name: next }, flatten });
      expect(await holds(second, "Topsecret"), `${next}, ${flatten}`).toBe(false);
      expect(await holds(second, "Ulm")).toBe(true);
    }
});

it("gives upright fields a size that readers agree on", () => {
  expect(display({ left: 0, bottom: 0, width: 595, height: 842, rotation: 90 })).toEqual({ width: 842, height: 595 });
});
