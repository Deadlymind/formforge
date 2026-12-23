// The journeys of FormForge from beginning to end, checked in the files that
// come out of them: make a form, find its boxes, set it up, fill it in, sign
// it and collect the answers.
import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { decodePDFRawStream, PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFRawStream, PDFString, rgb, StandardFonts } from "pdf-lib";
import { png, type Sample } from "./samples";
import { overflow, settle, shoot, sizes, watch } from "./site";

type Saved = { name: string; bytes: Uint8Array };
/** The file that is saved while something is done. */
async function saved(page: Page, act: () => Promise<unknown>): Promise<Saved> {
  const [download] = await Promise.all([page.waitForEvent("download"), act()]);
  return { name: download.suggestedFilename(), bytes: new Uint8Array(readFileSync(await download.path())) };
}
const textOf = (value: unknown) => (value instanceof PDFHexString || value instanceof PDFString ? value.decodeText() : "");
const fieldsOf = async (bytes: Uint8Array) => (await PDFDocument.load(bytes)).getForm().getFields().map((field) => field.getName());
/** What stands on the first page in the order of the Tab key. */
async function visited(bytes: Uint8Array): Promise<string[]> {
  const page = (await PDFDocument.load(bytes)).getPage(0);
  expect(page.node.get(PDFName.of("Tabs"))).toBe(PDFName.of("W"));
  const annotations = page.node.lookup(PDFName.of("Annots"), PDFArray);
  return Array.from({ length: annotations.size() }, (_, at) => {
    const dict = annotations.lookup(at, PDFDict);
    const parent = dict.lookup(PDFName.of("Parent"));
    return textOf(dict.lookup(PDFName.of("T"))) || (parent instanceof PDFDict ? textOf(parent.lookup(PDFName.of("T"))) : "");
  });
}
/** Every text that a PDF draws in plain letters. */
async function printed(bytes: Uint8Array): Promise<string> {
  const texts: string[] = [];
  for (const [, object] of (await PDFDocument.load(bytes)).context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFRawStream) || object.dict.get(PDFName.of("Subtype")) === PDFName.of("Image")) continue;
    const content = Buffer.from(decodePDFRawStream(object).decode()).toString("latin1");
    for (const [, hex] of content.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g)) texts.push(Buffer.from(hex, "hex").toString("latin1"));
  }
  return texts.join("\n");
}

/** What stands in the cells of a spreadsheet, row by row. This app does not squeeze its files, so they can be read as they are. */
const cellsOf = (bytes: Uint8Array): string[][] =>
  [...Buffer.from(bytes).toString("utf8").matchAll(/<row [^>]*>(.*?)<\/row>/gs)].map(([, row]) => [...row.matchAll(/<c [^>]*>(?:<v>|<is><t[^>]*>)(.*?)<\/(?:v|t)>/gs)].map(([, text]) => text));

const asPdf = (name: string, bytes: Uint8Array): Sample => ({ name, mimeType: "application/pdf", buffer: Buffer.from(bytes) });
type Rower = { name?: string; boat?: string; swims?: boolean; /** Something that is only different in the file. */ title?: string };
/** A form from another program, blank or filled in. */
async function rowing(file: string, { name, boat, swims, title }: Rower = {}): Promise<Sample> {
  const doc = await PDFDocument.create();
  if (title) doc.setTitle(title);
  const page = doc.addPage([420, 300]);
  page.drawText("Rowing club, first outing", { x: 40, y: 250, size: 18, font: await doc.embedFont(StandardFonts.Helvetica) });
  const form = doc.getForm();
  const who = form.createTextField("Rower");
  who.addToPage(page, { x: 40, y: 190, width: 220, height: 24 });
  if (name) who.setText(name);
  const what = form.createDropdown("Size of boat");
  what.addOptions(["Two", "Four", "Eight"]);
  what.addToPage(page, { x: 40, y: 140, width: 220, height: 24 });
  if (boat) what.select(boat);
  const swim = form.createCheckBox("Can swim");
  swim.addToPage(page, { x: 40, y: 100, width: 16, height: 16 });
  if (swims) swim.check();
  // Most programs leave the size of the letters to the box.
  form.updateFieldAppearances();
  who.acroField.setDefaultAppearance((who.acroField.getDefaultAppearance() ?? "").replace(/[\d.]+ Tf/, "0 Tf"));
  return asPdf(file, await doc.save({ updateFieldAppearances: false }));
}
/** A photo of a page with two boxes and a line to write on. */
const photo = () =>
  png(
    1200,
    900,
    (x, y) => {
      const on = (at: number, line: number) => at >= line && at < line + 3;
      const box = (left: number, top: number, right: number, bottom: number) => x >= left && x < right + 3 && y >= top && y < bottom + 3 && (on(x, left) || on(x, right) || on(y, top) || on(y, bottom));
      const ink = box(120, 150, 760, 220) || box(120, 300, 760, 370) || (on(y, 560) && x >= 120 && x < 700);
      const tone = ink ? 40 : 236 - Math.round(x / 60);
      return [tone, tone, tone, 255];
    },
    "page.png",
  );

const pick = (page: Page, ...files: Sample[]) => page.locator('main input[type="file"]').setInputFiles(files);
const toasts = (page: Page) => page.getByRole("region", { name: "Messages" });
const countOf = (page: Page) => page.getByTestId("field-count");
const inEditor = async (page: Page, count: number) => expect(countOf(page)).toHaveText(String(count), { timeout: 25_000 });
/** The name of the file that is open now, on the button that leads to its menu. */
const openNow = (page: Page, name: string) => page.locator(".file-button").filter({ hasText: name });
/** Does something from the menu of the open file. */
async function fromMenu(page: Page, name: string): Promise<void> {
  await page.locator(".file-button").click();
  await page.locator(".file-menu").getByRole("button", { name }).click();
}
/** Opens the photo in the editor and makes fields of its two boxes and its line. */
async function takePhoto(page: Page): Promise<void> {
  await pick(page, photo());
  await expect(page.getByText("The finder sees 3 places to fill in.")).toBeVisible({ timeout: 25_000 });
  await page.getByRole("button", { name: "Take them all" }).click();
  await inEditor(page, 3);
}
/** Presses Tab until something has the focus, the way people without a mouse get there. */
async function tabTo(page: Page, target: Locator, most = 70): Promise<void> {
  for (let step = 0; step <= most; step += 1) {
    if (await target.evaluate((one) => one === document.activeElement)) return;
    await page.keyboard.press("Tab");
  }
  throw new Error("The Tab key does not lead there.");
}
/** Another app that takes its time, as on a slow line. A tab that is closed in the very moment its page arrives can stay open in Chrome. */
const slowNeighbours = (page: Page) =>
  page.context().route(/^http:\/\/pdfkit\.localhost/, async (route) => {
    await new Promise((next) => setTimeout(next, 700));
    await route.continue().catch(() => undefined);
  });
const serious = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  return violations.filter((found) => found.impact === "serious" || found.impact === "critical").map((found) => `${found.id}: ${found.nodes.slice(0, 3).map((node) => `${node.target.join(" ")} ${node.any[0]?.message ?? ""}`).join(" | ")}`);
};
type Spot = [number, number];
/** Fingers on the screen: where they come down, where they are now, and that they are gone. */
async function fingers(page: Page): Promise<(type: "touchStart" | "touchMove" | "touchEnd", ...spots: Spot[]) => Promise<unknown>> {
  const line = await page.context().newCDPSession(page);
  return (type, ...spots) => line.send("Input.dispatchTouchEvent", { type, touchPoints: spots.map(([x, y], id) => ({ x, y, id })) });
}
/** Pulls the mouse from one point of an element to another. */
async function drag(page: Page, target: Locator, from: [number, number], to: [number, number]): Promise<void> {
  const box = await target.boundingBox();
  if (!box) throw new Error("There is nothing to pull at.");
  await page.mouse.move(box.x + from[0], box.y + from[1]);
  await page.mouse.down();
  await page.mouse.move(box.x + (from[0] + to[0]) / 2, box.y + (from[1] + to[1]) / 2, { steps: 4 });
  await page.mouse.move(box.x + to[0], box.y + to[1], { steps: 4 });
  await page.mouse.up();
}

test.describe("the form on the home page", () => {
  test("is filled in, signed and downloaded with the keyboard alone", async ({ page }) => {
    const problems = watch(page);
    await page.goto("/");
    const fields = page.getByTestId("made-fields");
    await expect(fields).toHaveText("6", { timeout: 20_000 });

    await tabTo(page, page.getByLabel("What is the form called?"));
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("Lighthouse sleepover");
    await tabTo(page, page.getByRole("checkbox", { name: "Phone" }));
    await page.keyboard.press("Space");
    await expect(fields).toHaveText("7");
    await expect(page.locator(".order-paper svg")).toContainText("Lighthouse sleepover");
    await tabTo(page, page.getByRole("button", { name: "Type it instead" }));
    await page.keyboard.press("Enter");
    await page.keyboard.type("Ada Finch");
    await expect(page.locator(".order-paper .paper-ink")).toHaveText("Ada Finch");

    await tabTo(page, page.getByRole("button", { name: "Download the form you just made" }));
    const { name, bytes } = await saved(page, () => page.keyboard.press("Enter"));
    expect(name).toBe("Lighthouse sleepover.pdf");
    expect((await fieldsOf(bytes)).sort()).toEqual(["Date", "Email address", "Full name", "I have read the rules and will keep to them", "Phone", "Signature", "What are you bringing?"]);
    expect((await PDFDocument.load(bytes)).getTitle()).toBe("Lighthouse sleepover");
    expect(await printed(bytes)).toContain("Lighthouse sleepover");
    await expect(page.locator(".stamp")).toContainText("Issued");
    await shoot(page, "app-home-issued");

    // It is still there after a reload, and the draft can be cleared.
    await page.waitForTimeout(900);
    await page.reload();
    await expect(page.getByLabel("What is the form called?")).toHaveValue("Lighthouse sleepover");
    expect(problems).toEqual([]);
  });

  test("is signed with the mouse and goes on in the editor", async ({ page }) => {
    await page.goto("/");
    await settle(page);
    const pad = page.locator(".order-sign .sign-ink");
    await pad.scrollIntoViewIfNeeded();
    await drag(page, pad, [30, 40], [140, 20]);
    await drag(page, pad, [120, 20], [220, 50]);
    await expect(page.locator(".order-paper path.paper-ink")).toHaveCount(1);
    await page.getByRole("radio", { name: "On paper", exact: true }).check();
    await page.getByLabel("Where to?").fill("the harbour office");
    // The line may break anywhere between the words.
    await expect(page.locator(".order-paper svg")).toContainText(/the\s*harbour\s*office/);
    await shoot(page, "app-home-signed");
    await page.getByRole("button", { name: "Open it in the editor" }).click();
    await page.waitForURL("**/editor/");
    await inEditor(page, 6);
    await expect(page.getByRole("button", { name: "Edit Full name", exact: true })).toBeVisible();
    await shoot(page, "app-editor-from-home");
  });

  test("asks for something before it hands a form out", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByTestId("made-fields")).toHaveText("6", { timeout: 20_000 });
    for (const name of ["Full name", "Email address", "Pick one", "A promise", "Signature"]) await page.getByRole("checkbox", { name, exact: true }).uncheck();
    await expect(page.getByTestId("made-fields")).toHaveText("0");
    await expect(page.locator(".returns-none")).toBeVisible();
    await page.getByRole("button", { name: "Download the form you just made" }).click();
    await expect(toasts(page)).toContainText("The form asks for nothing yet.");
  });

  test("finds the boxes of a scan under the lamp", async ({ page }) => {
    await page.goto("/");
    const lamp = page.getByRole("slider", { name: "Move the lamp across the page" });
    await lamp.scrollIntoViewIfNeeded();
    const count = page.locator(".lamp-count");
    await expect(count).toHaveText(/ of 12 fields found$/, { timeout: 25_000 });
    await lamp.focus();
    await page.keyboard.press("Home");
    await expect(count).toHaveText("0 of 12 fields found");
    await page.keyboard.press("End");
    await expect(count).toHaveText("12 of 12 fields found");
    await expect(page.locator(".lamp-names li")).toHaveText(["Claim number", "Your name", "Email address", "Where did you last see it?", "On what day?", "black", "another colour", "already broken", "Was it raining?", "How did you two part?", "Signature of the owner", "Date"]);
    await shoot(page, "app-lamp-all");
    await page.getByRole("button", { name: "Open this page in the editor" }).click();
    await page.waitForURL("**/editor/");
    await inEditor(page, 12);
    await shoot(page, "app-editor-from-lamp");
  });

  test("comes back six times and turns into a table", async ({ page }) => {
    await page.goto("/");
    const returns = page.locator(".returns");
    const read = returns.locator('tbody tr[data-in="true"]');
    await expect(read).toHaveCount(2);
    await expect(read.first()).toContainText("Ida Quill");
    await returns.getByRole("button", { name: "Collect the other four" }).click();
    await expect(read).toHaveCount(6);
    await expect(returns.getByRole("status")).toHaveText(/answers are missing$/);
    await returns.scrollIntoViewIfNeeded();
    await shoot(page, "app-returns-all");
    const { name, bytes } = await saved(page, () => returns.getByRole("button", { name: "Download the table" }).click());
    expect(name).toBe("answers.xlsx");
    const lines = cellsOf(bytes);
    expect(lines).toHaveLength(7);
    expect(lines[1].slice(0, 4)).toEqual(["ida-quill.pdf", "Ida Quill", "ida@example.com", "Pumpkin"]);
    expect(lines[2].slice(0, 3)).toEqual(["otto-brandt.pdf", "Otto Brandt", "missing"]);
    await returns.getByRole("button", { name: "Open the pile in Collect" }).click();
    await page.waitForURL("**/collect/");
    await expect(page.locator(".answers tbody tr")).toHaveCount(6, { timeout: 25_000 });
  });
});

test("keeps the buttons of the home page in sight in a low window, and clear of the footer on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 640 });
  await page.goto("/");
  await expect(page.getByTestId("made-fields")).toHaveText("6", { timeout: 20_000 });
  for (const name of ["Download the form you just made", "Open it in the editor"]) await expect(page.getByRole("button", { name })).toBeInViewport({ ratio: 1 });
  await shoot(page, "app-home-low");
  await page.setViewportSize(sizes.phone);
  const dock = page.locator(".order-dock");
  await expect(dock).toBeVisible();
  // To the end of the page in one jump, over the form that hides the bar otherwise.
  await page.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: "instant" }));
  await expect(page.locator("footer")).toBeInViewport();
  await expect(dock).toBeHidden();
  await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
  await expect(dock).toBeVisible();
});

test("shows people who come back their own work, and no words for newcomers", async ({ page }) => {
  // Looks at every picture that the browser draws from the first one on.
  await page.addInitScript(() => {
    const seen = window as { welcome?: boolean };
    const look = () => {
      const strip = document.querySelector(".work-strip h1");
      if (strip?.getClientRects().length && document.documentElement.dataset.arriving === undefined) seen.welcome = true;
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  const welcomed = () => page.evaluate(() => !!(window as { welcome?: boolean }).welcome);
  const kept = page.getByText(/^Kept in this browser at/);
  const own = { "/collect/": page.getByRole("rowheader", { name: "own.pdf" }), "/fill/": openNow(page, "own.pdf"), "/editor/": openNow(page, "own.pdf") };
  for (const [route, work] of Object.entries(own)) {
    await page.goto(route);
    await expect(page.locator(".work-strip h1"), route).toBeVisible();
    await expect.poll(welcomed, `${route} at first`).toBe(true);
    await expect(page.locator(".answers tbody tr, .fill-sheet canvas, .sheet canvas").first()).toBeVisible({ timeout: 25_000 });
    await pick(page, await rowing("own.pdf", { name: "Ada" }));
    await expect(work).toBeVisible({ timeout: 25_000 });
    await expect(kept).toBeVisible();
    await page.reload();
    await expect(work).toBeVisible({ timeout: 25_000 });
    await expect(page.locator("html")).not.toHaveAttribute("data-returning");
    expect(await welcomed(), `${route} the second time`).toBe(false);
  }
  // Without any work the words are there again, on the next visit and on all others.
  await page.goto("/privacy/");
  await page.getByRole("button", { name: "Clear saved work" }).click();
  await expect(page.getByText("Nothing is saved at the moment.")).toBeVisible();
  await page.goto("/collect/");
  await expect(page.locator(".work-strip h1")).toBeVisible();
});

test.describe("the editor", () => {
  test("turns the example into a form, step by step and back", async ({ page }) => {
    const problems = watch(page);
    await page.goto("/editor/");
    await inEditor(page, 5);
    await expect(page.getByText("The finder sees 8 more places to fill in.")).toBeVisible();
    await shoot(page, "app-editor-example");
    // One of the pencil marks alone.
    await page.getByRole("button", { name: "Make a field here: How did you two part?" }).click();
    await inEditor(page, 6);
    await page.getByRole("button", { name: "Take them all" }).click();
    await inEditor(page, 12);
    await expect(toasts(page)).toContainText("fields added");
    await page.keyboard.press("ControlOrMeta+z");
    await inEditor(page, 6);
    // The message goes with it, or its own Undo would take back something else.
    await expect(toasts(page)).not.toContainText("fields added");
    await page.keyboard.press("ControlOrMeta+Shift+z");
    await inEditor(page, 12);

    // A click on the page opens the slip, and typing there changes the page.
    const slip = page.getByTestId("slip");
    await page.getByRole("button", { name: "Edit Your name" }).click();
    await slip.getByLabel("Field name").fill("Owner of the umbrella");
    await slip.getByRole("checkbox", { name: "Required" }).check();
    await slip.getByLabel("Field name").press("Enter");
    const field = page.getByRole("button", { name: "Edit Owner of the umbrella" });
    await expect(field).toBeFocused();
    // The same key leads to the name again, and back to the page.
    await page.keyboard.press("Enter");
    await expect(slip.getByLabel("Field name")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(field).toBeFocused();
    const left = slip.getByLabel("From the left");
    const before = Number(await left.inputValue());
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Shift+ArrowRight");
    await expect(left).toHaveValue(String(Math.round((before + 11) * 10) / 10));
    await page.waitForTimeout(1000);
    await page.keyboard.press("ControlOrMeta+z");
    await expect(left).toHaveValue(String(before));
    await shoot(page, "app-editor-chosen");

    const { name, bytes } = await saved(page, () => page.keyboard.press("ControlOrMeta+s"));
    expect(name).toBe("Claim for a lost umbrella-fillable.pdf");
    const names = await visited(bytes);
    expect(names.slice(0, 4)).toEqual(["Claim number", "Owner of the umbrella", "Email address", "Where did you last see it?"]);
    const form = (await PDFDocument.load(bytes)).getForm();
    expect(form.getTextField("Owner of the umbrella").isRequired()).toBe(true);
    expect(form.getTextField("Claim number").getMaxLength()).toBe(6);
    expect(form.getRadioGroup("Was it raining?").getOptions()).toEqual(["Yes", "No"]);
    await expect(toasts(page)).toContainText("Saved Claim for a lost umbrella-fillable.pdf");

    // The work is there again after a reload.
    await expect(page.getByText(/^Kept in this browser at/)).toBeVisible();
    await page.reload();
    await inEditor(page, 12);
    await expect(page.getByRole("button", { name: "Edit Owner of the umbrella" })).toBeVisible();

    // What was saved opens again with its fields ready to change.
    await pick(page, asPdf("again.pdf", bytes));
    await expect(page.getByRole("button", { name: /^again\.pdf/ })).toBeVisible({ timeout: 25_000 });
    await inEditor(page, 12);
    await page.getByRole("button", { name: "Edit Owner of the umbrella" }).click();
    await expect(slip.getByRole("checkbox", { name: "Required" })).toBeChecked();
    // And the form before it is one click away.
    await toasts(page).getByRole("button", { name: "Go back to Claim for a lost umbrella.pdf" }).click();
    await expect(page.getByRole("button", { name: /^Claim for a lost umbrella\.pdf/ })).toBeVisible();
    expect(problems).toEqual([]);
  });

  test("draws fields, groups answers and sets the order of the Tab key", async ({ page }) => {
    await page.goto("/editor/");
    await inEditor(page, 5);
    const files = page.getByRole("button", { name: /What to do with this file/ });
    await files.click();
    await expect(page.locator(".file-menu")).toBeVisible();
    // In a window of another width the menu would hang in the wrong place.
    await page.setViewportSize({ width: 1180, height: 720 });
    await expect(page.locator(".file-menu")).toBeHidden();
    await page.setViewportSize({ width: 1280, height: 720 });
    await files.click();
    await page.getByRole("button", { name: "Start with an empty page" }).click();
    await inEditor(page, 0);
    await shoot(page, "app-editor-blank");

    // Without a field there is nothing to download, and the editor says so.
    await page.getByRole("button", { name: "Download fillable PDF" }).click();
    await expect(toasts(page)).toContainText("There is no field on this form yet.");

    const sheet = page.getByTestId("sheet");
    const slip = page.getByTestId("slip");
    await page.getByRole("button", { name: "Text", exact: true }).click();
    await expect(page.getByText("Draw a box on the page, or press where it should go.")).toBeVisible();
    await drag(page, sheet, [80, 90], [380, 124]);
    await expect(slip.getByLabel("Field name")).toBeFocused();
    await page.keyboard.type("Name of your ship");
    await page.getByRole("button", { name: "Pick one", exact: true }).click();
    await sheet.click({ position: { x: 100, y: 200 } });
    await slip.getByLabel("The question").fill("Are you seasick?");
    await slip.getByLabel("Answer 1").fill("Always");
    await slip.getByRole("button", { name: "Add an answer" }).click();
    await slip.getByLabel("Answer 2").fill("Only on land");
    await inEditor(page, 2);
    await shoot(page, "app-editor-question");
    await page.getByRole("button", { name: "Signature", exact: true }).click();
    await drag(page, sheet, [80, 320], [360, 380]);
    await page.keyboard.type("The captain");
    await inEditor(page, 3);
    // Two buttons of one question may not stand for the same answer.
    await page.getByRole("button", { name: "Edit Are you seasick?: Only on land" }).click();
    await slip.getByLabel("Answer 2").fill("Always");
    await page.getByRole("button", { name: "Download fillable PDF" }).click();
    await expect(slip.getByRole("alert")).toHaveText("Two buttons of “Are you seasick?” stand for the same answer.");
    await shoot(page, "app-editor-problem");
    // Another app gets nothing either, and the reason is given only once.
    await slowNeighbours(page);
    await page.getByRole("button", { name: "Send to…" }).click();
    const [tab] = await Promise.all([page.waitForEvent("popup"), page.locator(".k-menu").getByRole("button", { name: /Merge, split or rotate it/ }).click()]);
    await expect.poll(() => tab.isClosed()).toBe(true);
    await expect(toasts(page)).toContainText("stand for the same answer.");
    await expect(toasts(page)).not.toContainText("The file could not be made.");
    await slip.getByLabel("Answer 2").fill("Only on land");
    await expect(slip.getByRole("alert")).toHaveCount(0);

    // The list is the order of the Tab key. The signature goes to its top, by keys and by hand.
    const list = page.getByRole("region", { name: "Fields in the order of the Tab key" });
    await list.getByRole("button", { name: /The captain/ }).click();
    for (let step = 0; step < 3; step += 1) await page.keyboard.press("Alt+ArrowUp");
    const first = (await saved(page, () => page.getByRole("button", { name: "Download fillable PDF" }).click())).bytes;
    expect(await visited(first)).toEqual(["The captain", "Name of your ship", "Are you seasick?", "Are you seasick?"]);
    // Nothing was written on this page, so the names of the fields are printed beside them, as long as that is wanted.
    expect((await printed(first)).split("\n").sort()).toEqual(["Always", "Are you seasick?", "Name of your ship", "Only on land", "The captain"]);
    await slip.getByRole("checkbox", { name: "Name printed on the page" }).uncheck();
    const grip = list.locator("li").first().locator(".list-grip");
    const end = await list.locator("li").last().boundingBox();
    const start = await grip.boundingBox();
    if (!end || !start) throw new Error("The list is not on screen.");
    await drag(page, grip, [8, 8], [8, end.y + end.height - start.y + 4]);
    const second = (await saved(page, () => page.getByRole("button", { name: "Download fillable PDF" }).click())).bytes;
    expect(await visited(second)).toEqual(["Name of your ship", "Are you seasick?", "Are you seasick?", "The captain"]);
    expect(await printed(second)).not.toContain("The captain");
  });

  test("moves, pulls, copies and deletes with the mouse and the keyboard", async ({ page }) => {
    await page.goto("/editor/");
    await inEditor(page, 5);
    const slip = page.getByTestId("slip");
    const field = page.getByRole("button", { name: "Edit Email address" });
    await field.click();
    const [x, w] = [slip.getByLabel("From the left"), slip.getByLabel("Width")];
    const before = { x: Number(await x.inputValue()), w: Number(await w.inputValue()) };
    // Alt keeps it from jumping into line with its neighbours.
    await page.keyboard.down("Alt");
    await drag(page, field, [30, 8], [-20, 12]);
    await page.keyboard.up("Alt");
    await expect.poll(async () => Number(await x.inputValue())).toBeLessThan(before.x - 10);
    await page.keyboard.press("ControlOrMeta+z");
    await expect(x).toHaveValue(String(before.x));
    await drag(page, page.locator('.field-handle[data-at="se"]'), [4, 4], [-60, 4]);
    await expect.poll(async () => Number(await w.inputValue())).toBeLessThan(before.w - 20);
    // Escape in the middle of it puts the field back.
    const box = await field.boundingBox();
    if (!box) throw new Error("The field is gone.");
    const kept = await x.inputValue();
    await page.mouse.move(box.x + 20, box.y + 8);
    await page.mouse.down();
    await page.mouse.move(box.x + 90, box.y + 70, { steps: 5 });
    await expect(x).not.toHaveValue(kept);
    await page.keyboard.press("Escape");
    await page.mouse.up();
    await expect(x).toHaveValue(kept);

    await page.keyboard.press("ControlOrMeta+d");
    await inEditor(page, 6);
    await expect(slip.getByLabel("Field name")).toHaveValue("Email address 2");
    await page.keyboard.press("Delete");
    await inEditor(page, 5);
    await page.locator(".work-desk").focus();
    await page.keyboard.press("ControlOrMeta+a");
    await expect(page.getByRole("heading", { name: "5 fields chosen" })).toBeVisible();
    await shoot(page, "app-editor-several");
    await page.getByRole("button", { name: "Line up on the left" }).click();
    // Escape closes an open menu first, and lets go of the fields the next time.
    const menu = page.locator(".file-menu");
    await page.locator(".file-button").click();
    await expect(menu).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(page.getByRole("heading", { name: "5 fields chosen" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("heading", { name: "5 fields on this form" })).toBeVisible();

    // What was copied can be put into another file, in the same size.
    await field.click();
    const size = await w.inputValue();
    await page.keyboard.press("ControlOrMeta+c");
    await fromMenu(page, "Start with an empty page");
    await expect(openNow(page, "Untitled form.pdf")).toBeVisible({ timeout: 25_000 });
    await page.locator(".work-desk").focus();
    await page.keyboard.press("ControlOrMeta+v");
    await inEditor(page, 1);
    await expect(slip.getByLabel("Field name")).toHaveValue("Email address");
    await expect(w).toHaveValue(size);
  });

  test("opens scans and forms from other programs, and refuses what it cannot read", async ({ page }) => {
    await page.goto("/editor/");
    await inEditor(page, 5);
    await pick(page, photo());
    await expect(page.getByText("The finder sees 3 places to fill in.")).toBeVisible({ timeout: 25_000 });
    await shoot(page, "app-editor-photo");
    await page.getByRole("button", { name: "Take them all" }).click();
    await inEditor(page, 3);
    await expect(toasts(page)).toContainText("fields added");

    // Broken and empty files change nothing.
    await pick(page, { name: "notes.pdf", mimeType: "application/pdf", buffer: Buffer.from("These are notes, not a PDF.") });
    await expect(toasts(page)).toContainText("Could not open this PDF. Choose an intact, unencrypted document.");
    await shoot(page, "app-editor-refused");
    await pick(page, { name: "nothing.pdf", mimeType: "application/pdf", buffer: Buffer.alloc(0) });
    await pick(page, { name: "nothing.png", mimeType: "image/png", buffer: Buffer.from("no picture") });
    await inEditor(page, 3);

    await pick(page, await rowing("rowing.pdf"));
    await expect(page.getByRole("heading", { name: "This PDF has 3 fields already" })).toBeVisible({ timeout: 25_000 });
    // The Undo in that message would now take back something in this file.
    await expect(toasts(page)).not.toContainText("fields added");
    await shoot(page, "app-editor-foreign");
    await page.getByRole("button", { name: "Edit them too" }).click();
    await inEditor(page, 3);
    await page.getByRole("button", { name: "Edit Rower" }).click();
    const slip = page.getByTestId("slip");
    await slip.getByLabel("Field name").fill("Name of the rower");
    // This form leaves the size of its letters to the box, and goes on doing so.
    const size = slip.getByLabel("Text size");
    await expect(size).toHaveValue("");
    await expect(size).toHaveAttribute("placeholder", "fits the box");
    await size.fill("14");
    await size.fill("");
    const { bytes } = await saved(page, () => page.keyboard.press("ControlOrMeta+s"));
    expect((await fieldsOf(bytes)).sort()).toEqual(["Can swim", "Name of the rower", "Size of boat"]);
    expect((await PDFDocument.load(bytes)).getForm().getTextField("Name of the rower").acroField.getDefaultAppearance()).toMatch(/ 0 Tf/);
    await page.keyboard.press("ControlOrMeta+z");
    await page.keyboard.press("ControlOrMeta+z");
    await page.keyboard.press("ControlOrMeta+z");
    await expect(page.getByRole("heading", { name: "This PDF has 3 fields already" })).toBeVisible();
    // The photo is still within reach, long after the message about it has gone.
    await fromMenu(page, "Go back to page.pdf");
    await expect(openNow(page, "page.pdf")).toBeVisible();
    await inEditor(page, 3);
  });

  test("keeps the work of two tabs apart, and gives both back", async ({ page, context }) => {
    await page.goto("/editor/");
    await inEditor(page, 5);
    await takePhoto(page);
    await expect(page.getByText(/^Kept in this browser at/)).toBeVisible();

    // A second tab begins with the same work, and goes on to something else.
    const second = await context.newPage();
    await second.goto("/editor/");
    await expect(openNow(second, "page.pdf")).toBeVisible({ timeout: 25_000 });
    await inEditor(second, 3);
    // What happens in the first second counts as part of opening, and not as work.
    await second.waitForTimeout(1500);
    await fromMenu(second, "Start with an empty page");
    await expect(openNow(second, "Untitled form.pdf")).toBeVisible({ timeout: 25_000 });
    await second.getByRole("button", { name: "Text", exact: true }).press("Enter");
    await second.keyboard.type("Written in the second tab");
    await inEditor(second, 1);
    await second.waitForTimeout(1200);

    // Meanwhile the first one is not finished either.
    await page.getByRole("button", { name: /^Edit / }).first().click();
    await page.keyboard.press("Delete");
    await inEditor(page, 2);
    await page.waitForTimeout(1200);

    // The later work counts, and the other one is offered.
    await second.reload();
    await expect(openNow(second, "page.pdf")).toBeVisible({ timeout: 25_000 });
    await inEditor(second, 2);
    await toasts(second).getByRole("button", { name: "Show the other one" }).click();
    await expect(openNow(second, "Untitled form.pdf")).toBeVisible();
    await expect(second.getByRole("button", { name: "Edit Written in the second tab" })).toBeVisible();
    await toasts(second).getByRole("button", { name: "Switch back" }).click();
    await expect(openNow(second, "page.pdf")).toBeVisible();
    await inEditor(second, 2);
    await second.goto("/privacy/");
    await expect(second.locator(".kept li")).toHaveCount(2);
    await expect(second.locator(".kept")).toContainText("Untitled form.pdf");
  });

  test("tries the form out, signs it and prints the answers onto the page", async ({ page }) => {
    await page.goto("/editor/");
    await inEditor(page, 5);
    await page.getByRole("button", { name: "Take them all" }).click();
    await inEditor(page, 12);
    await page.getByRole("button", { name: "Fill in", exact: true }).click();
    await page.getByRole("textbox", { name: "Your name" }).fill("Ida Quill");
    await page.getByRole("textbox", { name: "Claim number" }).fill("0042179");
    // The boxes hold six digits and no more.
    await expect(page.getByRole("textbox", { name: "Claim number" })).toHaveValue("004217");
    await expect(toasts(page)).toContainText("This box takes 6 letters, and no more");
    await page.getByRole("radio", { name: "Was it raining?: Yes" }).check();
    await page.getByRole("button", { name: "Sign here: Signature of the owner" }).click();
    const dialog = page.getByRole("dialog", { name: "Signature of the owner" });
    await drag(page, dialog.locator(".sign-ink"), [60, 60], [260, 40]);
    await shoot(page, "app-sign");
    await dialog.getByRole("button", { name: "Put it on the form" }).click();
    await expect(page.getByRole("button", { name: "Signature of the owner: signed" })).toBeFocused();
    await shoot(page, "app-editor-try");
    await page.getByRole("checkbox", { name: "Print the answers onto the page" }).check();
    const { name, bytes } = await saved(page, () => page.getByRole("button", { name: "Save the filled form" }).click());
    expect(name).toBe("Claim for a lost umbrella-filled.pdf");
    expect(await fieldsOf(bytes)).toEqual([]);
    expect(await printed(bytes)).toContain("Ida Quill");
    await page.getByRole("button", { name: "Build", exact: true }).click();
    await inEditor(page, 12);
  });

  test("lists what it keeps on the privacy page, and clears it", async ({ page }) => {
    await page.goto("/editor/");
    await inEditor(page, 5);
    await page.getByRole("button", { name: "Take them all" }).click();
    await expect(page.getByText(/^Kept in this browser at/)).toBeVisible();
    await page.goto("/privacy/");
    await expect(page.locator(".kept")).toContainText("The PDF in the editor");
    await shoot(page, "app-privacy-kept");
    const clear = page.getByRole("button", { name: "Clear saved work" });
    await clear.click();
    await expect(page.getByText("Nothing is saved at the moment.")).toBeVisible();
    await toasts(page).getByRole("button", { name: "Undo" }).click();
    await expect(page.locator(".kept")).toContainText("Claim for a lost umbrella.pdf");
    await clear.click();
    await expect(page.getByText("Nothing is saved at the moment.")).toBeVisible();
    await page.goto("/editor/");
    await inEditor(page, 5);
  });
});

test("fills in a form with the keyboard alone, and keeps it over a reload", async ({ page }) => {
  await page.goto("/fill/");
  const name = page.getByRole("textbox", { name: "Full name" });
  await expect(name).toBeVisible({ timeout: 25_000 });
  await tabTo(page, name);
  await page.keyboard.type("Ada Finch");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(name).toHaveValue("");
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expect(name).toHaveValue("Ada Finch");
  await page.keyboard.press("ControlOrMeta+s");
  await expect(toasts(page)).toContainText("3 required boxes are still empty");
  await shoot(page, "app-fill-gaps");
  // Another app gets such a form only when somebody asks for it a second time.
  await slowNeighbours(page);
  await toasts(page).getByRole("button", { name: "Close" }).first().click();
  for (const isSent of [false, true]) {
    await page.getByRole("button", { name: "Send to…" }).click();
    const [tab] = await Promise.all([page.waitForEvent("popup"), page.locator(".k-menu").getByRole("button", { name: /Merge, split or rotate it/ }).click()]);
    if (isSent) {
      await page.waitForTimeout(1500);
      expect(tab.isClosed()).toBe(false);
      await tab.close();
    } else {
      await expect.poll(() => tab.isClosed()).toBe(true);
      await expect(toasts(page)).toContainText("3 required boxes are still empty");
      await expect(toasts(page)).toContainText("choose the app once more");
    }
  }
  await page.getByRole("textbox", { name: "Email address" }).focus();
  // The first of them has the focus already.
  await expect(page.getByRole("textbox", { name: "Email address" })).toBeFocused();
  await page.keyboard.type("ada@example.com");
  await expect(toasts(page)).not.toContainText("still empty");
  await tabTo(page, page.getByRole("radio", { name: "What are you bringing?: Pumpkin" }));
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio", { name: "What are you bringing?: Marrow" })).toBeChecked();
  await tabTo(page, page.getByRole("checkbox", { name: /I have read the rules/ }));
  await page.keyboard.press("Space");
  await tabTo(page, page.getByRole("button", { name: "Sign here: Signature" }));
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Signature" });
  await tabTo(page, dialog.getByRole("button", { name: "Type it instead" }), 8);
  await page.keyboard.press("Enter");
  await page.keyboard.type("Ada Finch");
  await tabTo(page, dialog.getByRole("button", { name: "Put it on the form" }), 8);
  await page.keyboard.press("Enter");
  await expect(dialog).toHaveCount(0);
  await shoot(page, "app-fill-done");

  // Even what was typed last is still there when the page goes away in the middle of it.
  await page.getByRole("textbox", { name: "Email address" }).fill("ada.finch@example.com");
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Full name" })).toHaveValue("Ada Finch", { timeout: 25_000 });
  await expect(page.getByRole("textbox", { name: "Email address" })).toHaveValue("ada.finch@example.com");
  await expect(page.getByRole("button", { name: "Signature: signed" })).toBeVisible();
  const { name: file, bytes } = await saved(page, () => page.keyboard.press("ControlOrMeta+s"));
  expect(file).toBe("Giant vegetable show, entry form-filled.pdf");
  const form = (await PDFDocument.load(bytes)).getForm();
  expect(form.getTextField("Full name").getText()).toBe("Ada Finch");
  expect(form.getRadioGroup("What are you bringing?").getSelected()).toBe("Marrow");
  expect(form.getCheckBox("I have read the rules and will keep to them").isChecked()).toBe(true);
  expect(form.getTextField("Signature").isReadOnly()).toBe(true);
});

test("writes a long answer smaller, and says when even that does not help", async ({ page }) => {
  await page.goto("/fill/");
  const name = page.getByRole("textbox", { name: "Full name" });
  await expect(name).toBeVisible({ timeout: 25_000 });
  const size = () => name.evaluate((one) => Number.parseFloat(getComputedStyle(one).fontSize));
  await name.fill("Ida Quill");
  const usual = await size();
  await name.fill(`Bartholomew ${"Montgomery-".repeat(9)}Featherstonehaugh`);
  await expect.poll(size).toBeLessThan(usual * 0.75);
  // All of it can be seen in its box, as in the file that is saved.
  expect(await name.evaluate((one) => one.scrollWidth - one.clientWidth)).toBeLessThanOrEqual(1);
  await shoot(page, "app-fill-long");
  await name.fill("Montgomery ".repeat(60));
  await page.getByRole("button", { name: "Save the filled form" }).click();
  await expect(toasts(page)).toContainText("required boxes are still empty");
  await toasts(page).getByRole("button", { name: "Save it anyway" }).click();
  await expect(toasts(page)).toContainText("The answer to “Full name” is too long for its box. The end of it would be cut off.");
  await expect(name).toBeFocused();
  await expect(name).toHaveAttribute("aria-invalid", "true");
  const { bytes } = await saved(page, () => toasts(page).getByRole("button", { name: "Save it anyway" }).click());
  expect((await PDFDocument.load(bytes)).getForm().getTextField("Full name").getText()?.trim()).toHaveLength(659);
  // What a message offers belongs to the form it was about.
  await fromMenu(page, "Clear all answers");
  await expect(toasts(page)).toContainText("All answers are cleared.");
  await pick(page, await rowing("rowing.pdf"));
  await expect(page.getByRole("textbox", { name: "Rower" })).toBeVisible({ timeout: 25_000 });
  await expect(toasts(page)).not.toContainText("All answers are cleared.");
});

test("goes back to the last form when another one cannot be filled in", async ({ page }) => {
  await page.goto("/fill/");
  await expect(page.getByRole("textbox", { name: "Full name" })).toBeVisible({ timeout: 25_000 });
  await pick(page, await rowing("rowing.pdf"));
  const rower = page.getByRole("textbox", { name: "Rower" });
  await rower.fill("Ada Finch");
  await page.getByRole("combobox", { name: "Size of boat" }).selectOption("Four");
  await pick(page, { name: "notes.pdf", mimeType: "application/pdf", buffer: Buffer.from("These are notes, not a PDF.") });
  await expect(toasts(page)).toContainText("Could not open this PDF. Choose an intact, unencrypted document.");
  await expect(rower).toHaveValue("Ada Finch");
  // Another form takes its place, and gives it back.
  await pick(page, await rowing("second.pdf", { name: "Ben" }));
  await expect(rower).toHaveValue("Ben");
  await toasts(page).getByRole("button", { name: "Go back to rowing.pdf" }).click();
  await expect(rower).toHaveValue("Ada Finch");
  // The menu of the file leads there and back as well, for as long as someone likes.
  await pick(page, await rowing("third.pdf"));
  await expect(rower).toHaveValue("");
  await rower.fill("Cy");
  await fromMenu(page, "Go back to rowing.pdf");
  await expect(rower).toHaveValue("Ada Finch");
  await fromMenu(page, "Go back to third.pdf");
  await expect(rower).toHaveValue("Cy");
  await fromMenu(page, "Go back to rowing.pdf");
  await expect(rower).toHaveValue("Ada Finch");
  // The page is made larger and smaller, and fits again.
  const sheet = page.locator(".fill-sheet");
  const wide = async () => (await sheet.boundingBox())?.width ?? 0;
  const before = await wide();
  await page.getByRole("button", { name: "Zoom in" }).click();
  await expect.poll(wide).toBeGreaterThan(before);
  await page.getByRole("button", { name: "Fit", exact: true }).click();
  await expect.poll(wide).toBe(before);
  // Its answers stay when it goes on to the editor, and a page without fields leads there as well.
  const letter = await PDFDocument.create();
  letter.addPage([300, 300]).drawRectangle({ x: 40, y: 200, width: 200, height: 26, borderWidth: 1, borderColor: rgb(0, 0, 0) });
  await pick(page, asPdf("letter.pdf", await letter.save()));
  await expect(page.getByText(/^This PDF has no boxes to fill in\./)).toBeVisible();
  await expect(page.getByRole("button", { name: "Zoom in" })).toHaveCount(0);
  await shoot(page, "app-fill-none");
  await page.getByRole("button", { name: "Open it in the editor" }).click();
  await page.waitForURL("**/editor/");
  await expect(page.getByText("The finder sees 1 place to fill in.")).toBeVisible({ timeout: 25_000 });
});

test.describe("collecting", () => {
  test("turns filled forms into a table and marks what is missing", async ({ page }) => {
    const problems = watch(page);
    await page.goto("/collect/");
    const rows = page.locator(".answers tbody tr");
    // Six made-up people to begin with. All of their answers can be seen at once.
    await expect(rows).toHaveCount(6, { timeout: 25_000 });
    expect(await page.locator(".sheet-scroll").evaluate((table) => table.scrollWidth - table.clientWidth)).toBe(0);
    await expect(page.getByText("“Signed” only means that there is a signature. Nobody has checked whose it is.")).toBeVisible();
    const anna = await rowing("anna.pdf", { name: "Anna, the elder", boat: "Four", swims: true });
    const bare = await PDFDocument.create();
    bare.addPage([200, 200]);
    await pick(page, anna, await rowing("ben.pdf", { boat: "Eight" }), await rowing("cleo.pdf", { name: "Cleo", swims: true }), { ...anna, name: "anna again.pdf" }, asPdf("letter.pdf", await bare.save()), { name: "broken.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7 and then nothing") });
    await expect(rows).toHaveCount(3, { timeout: 25_000 });
    await expect(page.getByRole("heading", { name: "3 files were left out" })).toBeVisible();
    await expect(page.locator(".collect-troubles")).toContainText("The same file is in the table already.");
    await expect(page.locator('.answers td[data-state="missing"]')).toHaveCount(2);
    await shoot(page, "app-collect-table");

    const onlyGaps = page.getByRole("checkbox", { name: "Only forms with gaps" });
    await onlyGaps.check();
    await expect(rows).toHaveCount(2);
    // That is only a way to look at the table. The file has everybody in it, in either form.
    const table = await saved(page, () => page.getByRole("button", { name: "Download the table" }).click());
    expect(table.name).toBe("answers.xlsx");
    expect(cellsOf(table.bytes)).toEqual([["File", "Rower", "Size of boat", "Can swim"], ["anna.pdf", "Anna, the elder", "Four", "Yes"], ["ben.pdf", "missing", "Eight", "No"], ["cleo.pdf", "Cleo", "missing", "Yes"]]);
    await page.getByLabel("Download the table as").selectOption("text with commas (CSV)");
    const { name, bytes } = await saved(page, () => page.getByRole("button", { name: "Download the table" }).click());
    expect(name).toBe("answers.csv");
    expect(Buffer.from(bytes).toString("utf8")).toBe('\uFEFFFile,Rower,Size of boat,Can swim\r\nanna.pdf,"Anna, the elder",Four,Yes\r\nben.pdf,missing,Eight,No\r\ncleo.pdf,Cleo,missing,Yes\r\n');
    // Without a gap nothing is left to show, which does not mean that the table is empty.
    for (const left of [1, 0]) {
      await page.getByRole("button", { name: /^Remove / }).first().click();
      await expect(rows).toHaveCount(left);
    }
    await expect(page.getByText("None of the forms has a gap.")).toBeVisible();
    await onlyGaps.uncheck();
    for (const back of [1, 2, 3]) {
      await expect(rows).toHaveCount(back);
      if (back < 3) await page.keyboard.press("ControlOrMeta+z");
    }
    await page.getByRole("button", { name: "Copy the table" }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("ben.pdf\tmissing\tEight\tNo");
    // The same answers in another file may be a form that came twice.
    await pick(page, await rowing("anna by post.pdf", { name: "Anna, the elder", boat: "Four", swims: true, title: "Sent once more" }));
    await expect(rows).toHaveCount(4, { timeout: 25_000 });
    await expect(page.getByText("anna by post.pdf says the same as anna.pdf. Both are in the table.")).toBeVisible();
    await shoot(page, "app-collect-twice");
    await page.getByRole("button", { name: "Remove anna by post.pdf" }).click();
    await expect(rows).toHaveCount(3);
    await expect(page.getByText(/says the same as/)).toHaveCount(0);

    await page.getByRole("button", { name: "Remove ben.pdf" }).click();
    await expect(rows).toHaveCount(2);
    await page.keyboard.press("ControlOrMeta+z");
    await expect(rows).toHaveCount(3);
    await page.waitForTimeout(900);
    // The table is stored once, and not again and again while nothing happens.
    const written = await page.evaluate(async () => {
      let count = 0;
      const original = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (value: unknown, key?: IDBValidKey) {
        count += 1;
        return original.call(this, value, key);
      };
      await new Promise((next) => setTimeout(next, 1800));
      return count;
    });
    expect(written).toBe(0);
    await page.reload();
    await expect(rows).toHaveCount(3);
    // What is taken out by hand stays out.
    for (const left of [2, 1, 0]) {
      await page.getByRole("button", { name: /^Remove / }).first().click();
      await expect(rows).toHaveCount(left);
    }
    await expect(page.getByText("No forms yet.")).toBeVisible();
    await page.waitForTimeout(300);
    await page.reload();
    await expect(rows).toHaveCount(6, { timeout: 25_000 });
    await expect(page.locator(".answers")).toContainText("Ida Quill");
    expect(problems).toEqual([]);
  });

  test("reads two tall piles at once without losing a form", async ({ page }) => {
    await page.goto("/collect/");
    const rows = page.locator(".answers tbody tr");
    await expect(rows).toHaveCount(6, { timeout: 25_000 });
    const many = await Promise.all(Array.from({ length: 80 }, (_, at) => rowing(`form ${at + 1}.pdf`, { name: `Rower ${at + 1}`, boat: at % 3 ? "Two" : undefined, swims: at % 2 === 0 })));
    const copies = await Promise.all([1, 2].map((at) => rowing(`rowing-club-first-outing-of-the-year-filled (${at}).pdf`, { name: `Late rower ${at}`, boat: "Four" })));
    await pick(page, ...many);
    await pick(page, ...copies);
    await expect(rows).toHaveCount(82, { timeout: 40_000 });
    await expect(page.locator('.answers td[data-state="missing"]')).toHaveCount(27);
    // Two names that differ at their end can be told apart.
    const names = page.getByRole("rowheader", { name: /^rowing-club/ });
    await expect(names).toHaveCount(2);
    for (const name of await names.all()) expect(await name.evaluate((cell) => (cell.querySelector("span > :last-child")?.getBoundingClientRect().right ?? Number.POSITIVE_INFINITY) <= cell.getBoundingClientRect().right)).toBe(true);
    await names.last().scrollIntoViewIfNeeded();
    await shoot(page, "app-collect-pile", true);

    // Forms that someone joined into one file are taken apart again.
    const club = await PDFDocument.create();
    for (const name of ["Dora", "Emil"]) {
      const [own] = await club.copyPages(await PDFDocument.load((await rowing("one.pdf", { name })).buffer), [0]);
      club.addPage(own);
    }
    await pick(page, asPdf("club.pdf", await club.save()));
    await expect(rows).toHaveCount(84, { timeout: 25_000 });
    await expect(page.getByRole("rowheader", { name: /^club/ })).toHaveText(["club (1).pdf", "club (2).pdf"]);
    await expect(rows.last()).toContainText("Emil");
  });
});

test.describe("on a phone", () => {
  test.use({ viewport: sizes.phone, hasTouch: true, isMobile: true });

  test("makes a form with a thumb", async ({ page }) => {
    await page.goto("/");
    await settle(page);
    await page.getByLabel("What is the form called?").fill("A form with a name that is much too long for one line on a small phone");
    await page.getByRole("checkbox", { name: "Phone" }).tap();
    await shoot(page, "app-phone-home");
    const { bytes } = await saved(page, () => page.getByRole("button", { name: "Download the form", exact: true }).tap());
    expect(await fieldsOf(bytes)).toContain("Phone");
    expect(await overflow(page)).toEqual([]);
  });

  test("has the same header as every app, and a menu that is easy to read", async ({ page }) => {
    await page.goto("/faq/");
    await settle(page);
    const bar = page.locator("header.top");
    const seen = await bar.evaluate((top) =>
      [...top.querySelectorAll<HTMLElement>("a, button, select")]
        .filter((one) => one.getClientRects().length)
        .map((one) => ({ name: one.getAttribute("aria-label") ?? one.textContent?.trim(), box: one.getBoundingClientRect() }))
        .sort((a, b) => a.box.left - b.box.left)
        .map(({ name, box }) => `${name} ${box.width >= 44 && box.height >= 40 ? "large" : `${Math.round(box.width)}x${Math.round(box.height)}`}`),
    );
    expect(seen).toEqual(["FormForge large", "Language large", "Toggle theme large", "Menu large", "All Loadout apps large"]);
    // The smallest phones show the whole name as well.
    for (const width of [360, 320]) {
      await page.setViewportSize({ width, height: 640 });
      expect(await page.locator(".brand").evaluate((name) => name.scrollWidth - name.clientWidth), `the name at ${width}`).toBeLessThanOrEqual(0);
      expect(await overflow(page)).toEqual([]);
    }
    await shoot(page, "app-phone-small");
    await page.setViewportSize(sizes.phone);
    await page.getByRole("button", { name: "Menu" }).tap();
    const rows = page.locator("#page-menu a");
    await expect(rows).toHaveText(["Editor", "Fill in", "Collect", "How it works", "FAQ", "Classic design"]);
    // One size and one line for all of them.
    const looks = await rows.evaluateAll((all) => all.map((one) => `${Math.round(Number.parseFloat(getComputedStyle(one).fontSize))} ${Math.round((one.lastElementChild as Element).getBoundingClientRect().left)}`));
    expect(new Set(looks).size, looks.join(", ")).toBe(1);
    expect(Number.parseFloat(looks[0])).toBeGreaterThanOrEqual(15);
    await shoot(page, "app-phone-menu");
  });

  test("sets a form up in the editor", async ({ page }) => {
    const problems = watch(page);
    await page.goto("/editor/");
    await inEditor(page, 5);
    await shoot(page, "app-phone-editor");
    const wide = async () => (await page.getByTestId("sheet").boundingBox())?.width ?? 0;
    const before = await wide();
    await page.getByRole("button", { name: "Zoom in" }).tap();
    await expect.poll(wide).toBeGreaterThan(before);
    await page.getByRole("button", { name: "Fit", exact: true }).tap();
    await expect.poll(wide).toBe(before);
    await page.getByRole("button", { name: "Take them all" }).tap();
    await inEditor(page, 12);
    for (const [tab, name] of [["Add", "add"], ["Fields", "fields"], ["Set up", "setup"]] as const) {
      await page.getByRole("button", { name: tab, exact: true }).tap();
      await expect(page.getByRole("button", { name: tab, exact: true })).toHaveAttribute("aria-expanded", "true");
      expect(await overflow(page)).toEqual([]);
      await shoot(page, `app-phone-editor-${name}`);
    }
    // From the list to the slip, and from there to the finished file.
    await page.getByRole("button", { name: "Fields", exact: true }).tap();
    await page.getByRole("region", { name: "Fields in the order of the Tab key" }).getByRole("button", { name: /Your name/ }).tap();
    await page.getByRole("button", { name: "Set up", exact: true }).tap();
    await page.getByTestId("slip").getByLabel("Field name").fill("Owner");
    await shoot(page, "app-phone-editor-slip");
    await page.getByRole("button", { name: "Set up", exact: true }).tap();
    // A new field: choose its kind, then tap the page.
    await page.getByRole("button", { name: "Add", exact: true }).tap();
    await page.getByRole("button", { name: "Checkbox", exact: true }).tap();
    const sheet = page.getByTestId("sheet");
    const box = await sheet.boundingBox();
    if (!box) throw new Error("There is no page.");
    await page.touchscreen.tap(box.x + box.width * 0.93, box.y + box.height * 0.06);
    await inEditor(page, 13);
    const { bytes } = await saved(page, () => page.getByRole("button", { name: "Download fillable PDF" }).tap());
    const names = await fieldsOf(bytes);
    expect(names).toContain("Owner");
    expect(names).toHaveLength(13);
    await page.waitForTimeout(900);
    await page.reload();
    await inEditor(page, 13);
    expect(problems).toEqual([]);
  });

  test("moves a field with one finger and zooms with two", async ({ page }) => {
    await page.goto("/editor/");
    await inEditor(page, 5);
    const touch = await fingers(page);
    const field = page.getByRole("button", { name: /^Edit / }).first();
    const place = () => field.evaluate((one) => one.parentElement?.style.cssText);
    const middle = async (): Promise<Spot> => {
      const box = await field.boundingBox();
      if (!box) throw new Error("There is no field.");
      return [box.x + box.width / 2, box.y + box.height / 2];
    };
    const sheet = page.getByTestId("sheet");
    const wide = async () => (await sheet.boundingBox())?.width ?? 0;
    const before = { place: await place(), wide: await wide() };
    await field.tap();
    await expect(field).toHaveAttribute("aria-pressed", "true");

    // Two fingers that part, one of them on the chosen field: the page grows, and nothing moves on it.
    const [x, y] = await middle();
    await touch("touchStart", [x, y]);
    await touch("touchStart", [x, y], [x - 40, y + 120]);
    for (const step of [1, 2, 3, 4]) await touch("touchMove", [x, y - step * 10], [x - 40, y + 120 + step * 20]);
    await touch("touchEnd");
    await expect.poll(wide).toBeGreaterThan(before.wide * 1.2);
    expect(await place()).toBe(before.place);
    await expect(field).toHaveAttribute("aria-pressed", "true");

    // One finger takes the field along. After such a quick pull the next tap still counts.
    await page.getByRole("button", { name: "Fit", exact: true }).tap();
    await expect.poll(wide).toBe(before.wide);
    const [left, top] = await middle();
    await touch("touchStart", [left, top]);
    for (const step of [1, 2, 3, 4]) await touch("touchMove", [left - step * 8, top + step * 6]);
    await touch("touchEnd");
    await expect.poll(place).not.toBe(before.place);
    await expect(field).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "Undo", exact: true }).tap();
    await expect(page.getByRole("button", { name: "Redo", exact: true })).toBeEnabled();
    await expect.poll(place).toBe(before.place);
  });

  test("fills in a form question by question", async ({ page }) => {
    await page.goto("/fill/");
    await expect(page.getByRole("button", { name: "As a list" })).toHaveAttribute("aria-pressed", "true", { timeout: 25_000 });
    await page.getByRole("textbox", { name: "Full name" }).fill("Ada Finch");
    await page.getByRole("button", { name: "Sign here: Signature" }).tap();
    const dialog = page.getByRole("dialog", { name: "Signature" });
    const pad = await dialog.locator(".sign-ink").boundingBox();
    if (!pad) throw new Error("There is nothing to sign on.");
    // A signature ends in a flourish, and the button is pressed at once.
    const touch = await fingers(page);
    await touch("touchStart", [pad.x + 30, pad.y + 70]);
    for (const step of [1, 2, 3, 4, 5, 6]) await touch("touchMove", [pad.x + 30 + step * 38, pad.y + 70 + (step % 2 ? -28 : 16)]);
    await touch("touchEnd");
    await dialog.getByRole("button", { name: "Put it on the form" }).tap();
    await expect(dialog).toHaveCount(0);
    await page.getByRole("button", { name: "Signature: signed" }).tap();
    await shoot(page, "app-phone-sign");
    await dialog.getByRole("button", { name: "Type it instead" }).tap();
    await dialog.getByRole("textbox", { name: "Your signature" }).fill("Ada Finch");
    await dialog.getByRole("button", { name: "Put it on the form" }).tap();
    await shoot(page, "app-phone-fill", true);
    expect(await overflow(page)).toEqual([]);
    await page.getByRole("button", { name: "Save the filled form" }).tap();
    const { bytes } = await saved(page, () => toasts(page).getByRole("button", { name: "Save it anyway" }).tap());
    expect((await PDFDocument.load(bytes)).getForm().getTextField("Full name").getText()).toBe("Ada Finch");
    await page.goto("/collect/");
    await expect(page.locator(".answers tbody tr")).toHaveCount(6, { timeout: 25_000 });
    expect(await overflow(page)).toEqual([]);
    await shoot(page, "app-phone-collect");
  });
});

test("finds the same boxes on a page that is read from the right", async ({ page }) => {
  const problems = watch(page);
  await page.goto("/editor/?lang=ar");
  await inEditor(page, 5);
  await expect(page.locator(".sketch")).toHaveCount(8);
  await shoot(page, "app-editor-arabic");
  await page.goto("/?lang=ar");
  await settle(page, 800);
  // Names and numbers between the Arabic words keep the typefaces of this site.
  const faces = await page.evaluate(() => ["h1", ".cell textarea"].map((one) => getComputedStyle(document.querySelector(one) as Element).fontFamily));
  expect(faces[0]).toMatch(/commissioner/i);
  expect(faces[1]).toMatch(/courier/i);
  expect(await page.locator("h1").evaluate((title) => Number.parseFloat(getComputedStyle(title).lineHeight) / Number.parseFloat(getComputedStyle(title).fontSize))).toBeLessThan(1.4);
  await shoot(page, "app-home-arabic");
  // Where a table has more columns than room, the names and the crosses stay in sight on their sides.
  await page.setViewportSize(sizes.tablet);
  await page.goto("/collect/?lang=ar");
  await expect(page.locator(".answers tbody tr")).toHaveCount(6, { timeout: 25_000 });
  await expect(page.locator(".sheet-scroll")).toHaveAttribute("data-after", "");
  await page.locator(".sheet-scroll").evaluate((table) => table.scrollBy(-60, 0));
  await expect(page.locator(".sheet-scroll")).toHaveAttribute("data-before", "");
  await shoot(page, "app-collect-arabic");
  await page.setViewportSize({ width: 1280, height: 720 });
  // Every character stands in a box of its own, in this language too.
  await page.goto("/guide/?lang=ar");
  const comb = page.locator(".kind-comb input");
  await comb.scrollIntoViewIfNeeded();
  expect(await comb.evaluate((one) => Number.parseFloat(getComputedStyle(one).letterSpacing))).toBeGreaterThan(20);
  await shoot(page, "app-guide-arabic");
  await page.goto("/editor/?lang=de");
  await inEditor(page, 5);
  await shoot(page, "app-editor-german");
  expect((await saved(page, () => page.keyboard.press("ControlOrMeta+s"))).name).toMatch(/-ausfüllbar\.pdf$/);
  expect(problems).toEqual([]);
});

for (const theme of ["light", "dark"] as const) {
  test(`stays readable while it is used, in ${theme}`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    await page.goto("/editor/");
    await inEditor(page, 5);
    await page.getByRole("button", { name: "Take them all" }).click();
    await page.getByRole("button", { name: "Edit Was it raining?: Yes" }).click();
    expect(await serious(page), "with a question chosen").toEqual([]);
    await shoot(page, `app-editor-radio-${theme}`);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Text", exact: true }).click();
    expect(await serious(page), "with a tool in hand").toEqual([]);
    await page.getByRole("button", { name: "Fill in", exact: true }).click();
    await page.getByRole("textbox", { name: "Your name" }).fill("Ida Quill");
    await page.getByRole("button", { name: "Sign here: Signature of the owner" }).click();
    expect(await serious(page), "while signing").toEqual([]);
    await shoot(page, `app-sign-${theme}`);
    await page.goto("/collect/");
    await expect(page.locator(".answers tbody tr")).toHaveCount(6, { timeout: 25_000 });
    await pick(page, await rowing("ben.pdf", { boat: "Eight" }), { name: "broken.pdf", mimeType: "application/pdf", buffer: Buffer.from("nothing") });
    await expect(page.locator(".answers tbody tr")).toHaveCount(1);
    expect(await serious(page), "with a table and a file that was left out").toEqual([]);
    await shoot(page, `app-collect-${theme}`);
  });
}

test("fits every window from a wide screen to a small phone", async ({ page }) => {
  test.setTimeout(120_000);
  const wide: string[] = [];
  for (const width of [1200, 1024, 768, 640, 360]) {
    await page.setViewportSize({ width, height: 800 });
    for (const [route, name] of [["/", "home"], ["/editor/", "editor"], ["/fill/", "fill"], ["/collect/", "collect"]] as const) {
      await page.goto(route);
      if (name === "editor") await inEditor(page, 5);
      if (name === "fill") await expect(page.locator(".fill-sheet canvas, .fill-list").first()).toBeVisible({ timeout: 25_000 });
      if (name === "collect") await expect(page.locator(".answers tbody tr")).toHaveCount(6, { timeout: 25_000 });
      await settle(page, 500);
      for (const found of await overflow(page)) wide.push(`${width} ${route}: ${found}`);
      // The names of the pages stand in the header wherever they have room, and no tool runs into the footer.
      if (width >= 1024) await expect(page.getByRole("navigation", { name: "Pages" }), `the pages at ${width}`).toBeVisible();
      else await expect(page.getByRole("button", { name: "Menu" }), `the menu at ${width}`).toBeVisible();
      const over = await page.evaluate(() => {
        const tool = document.querySelector(".work")?.getBoundingClientRect();
        const foot = document.querySelector("footer")?.getBoundingClientRect();
        return tool && foot ? Math.round(tool.bottom - foot.top) : 0;
      });
      if (over > 1) wide.push(`${width} ${route}: the tool lies ${over} pixels over the footer`);
      await shoot(page, `app-${width}-${name}`);
    }
  }
  expect(wide).toEqual([]);
});

test.describe("without a connection", () => {
  test.use({ serviceWorkers: "allow" });
  test("still finds the boxes of a scan and makes a form of them", async ({ page, context }) => {
    test.setTimeout(120_000);
    // Everything is kept as soon as the tool itself was opened once.
    await page.goto("/editor/");
    await page.waitForFunction(() => document.documentElement.dataset.offline === "ready", undefined, { timeout: 60_000 });
    await context.setOffline(true);
    await page.goto("/");
    await page.getByRole("slider", { name: "Move the lamp across the page" }).scrollIntoViewIfNeeded();
    await expect(page.locator(".lamp-count")).toHaveText(/ of 12 fields found$/, { timeout: 25_000 });
    await page.goto("/editor/");
    await inEditor(page, 5);
    await takePhoto(page);
    const { bytes } = await saved(page, () => page.getByRole("button", { name: "Download fillable PDF" }).click());
    expect(await fieldsOf(bytes)).toHaveLength(3);
  });
});
