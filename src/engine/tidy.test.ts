import { PDFDocument, PDFName } from "pdf-lib";
import { expect, it } from "vitest";
import { openStates, sweep } from "./tidy";

const states = (drawing: string) => openStates(Uint8Array.from(drawing, (letter) => letter.charCodeAt(0)));

it("counts the states that the drawing of a page leaves open", () => {
  expect(states("q 1 0 0 1 5 5 cm Q")).toEqual({ left: 0, surplus: [] });
  expect(states("q q 0.5 0 0 0.5 0 0 cm Q")).toEqual({ left: 1, surplus: [] });
  // One that was never saved cannot be taken back. Readers skip it, so it must not count either.
  expect(states("Q q Q Q")).toEqual({ left: 0, surplus: [0, 6] });
});

it("does not take letters for commands", () => {
  // In texts, names, comments, dictionaries and pictures a q means nothing.
  for (const drawing of ["(q \\) q (Q) q) Tj", "/q gs /Q Do", "% q q q\nn", "<71 51> Tj", "/x << /q 1 /Q 2 >> BDC EMC", "BI /W 1 /H 1 ID q Q q EIq q EI n", "qq QQ Qq"]) expect(states(drawing), drawing).toEqual({ left: 0, surplus: [] });
  expect(states("[(q) -20 (Q)]TJ q[1 2]0 d(q)Tj Q").left).toBe(0);
  expect(states("BI ID \u0000q EI q").left).toBe(1);
  // A text that never ends is no reason to search for ever.
  expect(states("q (").left).toBe(1);
  expect(states("q <").left).toBe(1);
});

it("keeps in a file only what something leads to", async () => {
  const doc = await PDFDocument.create();
  doc.addPage();
  const { context } = doc;
  const kept = context.register(context.obj({ Note: context.register(context.obj(["kept"])) }));
  doc.catalog.set(PDFName.of("PieceInfo"), kept);
  const lost = [context.register(context.obj({ Old: "answer" })), context.register(context.stream("old answer"))];
  sweep(doc);
  expect(context.lookup(kept)).toBeDefined();
  for (const one of lost) expect(context.lookup(one)).toBeUndefined();
  expect((await PDFDocument.load(await doc.save())).getPageCount()).toBe(1);
});
