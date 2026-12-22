import { PDFArray, PDFDict, PDFDocument, PDFName, PDFString } from "pdf-lib";
import { expect, it } from "vitest";
import { asks, compose, type Plan, type Words } from "./compose";
import { issue } from "./issue";
import { measureText } from "./text";

const words: Words = { name: "Full name", email: "Email address", phone: "Phone", date: "Date of birth", own: "Your own question", long: "Anything else?", consent: "I have read the rules and will keep to them.", signature: "Signature", signedOn: "Date", untitled: "Untitled form", choice: "Pick one", answers: "One, two", needed: "Boxes marked with * have to be filled in.", back: "Send this form by email to show@example.com.", issued: "Issued by" };
const plan: Plan = { title: "Entry form", asks: ["name"], question: "", answers: "", own: "", back: "email", address: "show@example.com", by: "" };

it("writes a link that stays whole, whatever the form is called", async () => {
  for (const title of ["Smile :)", "1) Names (all of them", "C:\\forms", "50 % off?"]) {
    const { bytes } = await issue(compose({ ...plan, title }, words, measureText), undefined);
    const doc = await PDFDocument.load(bytes);
    const link = doc.getPage(0).node.lookup(PDFName.of("Annots"), PDFArray).lookup(0, PDFDict).lookup(PDFName.of("A"), PDFDict).lookup(PDFName.of("URI"), PDFString);
    const address = new URL(link.asString());
    expect(address.pathname).toBe("show@example.com");
    expect(address.searchParams.get("subject")).toBe(title);
    expect(doc.getForm().getFields()).toHaveLength(1);
  }
});

it("has room for everything that can be asked, above the foot of the page", () => {
  const many = Array.from({ length: 12 }, (_, at) => `Answer number ${at + 1}`).join("\n");
  const all: Plan = { ...plan, title: "A form with a name that is much too long for a single line, and goes on", asks, question: "Which of these, if any?", answers: many, own: "How did you hear about the show, and from whom?" };
  for (const rtl of [false, true]) {
    const { controls, height, seal } = compose(all, words, measureText, rtl);
    const fields = controls.filter((one) => one.kind !== "Label");
    expect(fields).toHaveLength(8 + 12 + 1);
    for (const one of fields) {
      expect(((one.y + one.h) * height) / 100).toBeLessThan(seal.y);
      expect(one.x).toBeGreaterThan(0);
      expect(one.x + one.w).toBeLessThan(100);
    }
  }
});
