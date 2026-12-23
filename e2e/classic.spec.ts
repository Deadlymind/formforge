// A form that is begun in one design of the app and goes on in the other. Runs with both behind the real web server.
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { cookie, listen, open, press, shows, stored } from "./both/steps";

test("a form made in the classic design goes on in the new one, and waits there while the design changes", async ({ page }) => {
  test.setTimeout(120_000);
  const faults = listen(page);
  const make = page.getByRole("button", { name: "Export fillable PDF" });
  await open(page, "/editor/", "classic");
  await expect(make).toBeEnabled({ timeout: 25_000 });
  await page.getByRole("button", { name: "Paragraph", exact: true }).click();
  await page.getByRole("textbox", { name: "Field name" }).fill("Allergies");
  const [made] = await Promise.all([page.waitForEvent("download"), make.click()]);
  // The classic design keeps no work, so there is nothing that the new one could lose or mix up.
  expect(await stored(page)).toEqual({});

  await open(page, "/editor/", "new");
  await expect(page.getByTestId("field-count")).toHaveText("5", { timeout: 25_000 });
  await page.locator('main input[type="file"]').setInputFiles({ name: "Registration.pdf", mimeType: "application/pdf", buffer: readFileSync(await made.path()) });
  await expect(page.getByRole("heading", { name: /^This PDF has \d+ fields already$/ })).toBeVisible({ timeout: 25_000 });
  await page.getByRole("button", { name: "Edit them too" }).click();
  await page.getByRole("button", { name: "Edit Allergies", exact: true }).click();
  await page.getByTestId("slip").getByLabel("Field name").fill("What must you not eat?");
  await expect(page.getByText(/^Kept in this browser at/)).toBeVisible();

  // A visit to the classic design changes nothing about it.
  await press(page, "new");
  await expect(make).toBeEnabled({ timeout: 25_000 });
  await press(page, "classic");
  await expect(page.getByRole("button", { name: "Edit What must you not eat?", exact: true })).toBeVisible({ timeout: 25_000 });
  await expect(page.locator(".file-button")).toContainText("Registration.pdf");
  await page.goto("/privacy/");
  await expect(page.locator(".kept")).toContainText("Registration.pdf");
  expect(faults).toEqual([]);
});

test("a link to a form page opens it, and what is written there stays", async ({ page, context }) => {
  test.setTimeout(120_000);
  const faults = listen(page);
  // The links that people share are plain: only the new design has these two pages.
  for (const route of ["/fill/", "/fill/?look=new", "/collect/"]) {
    await context.clearCookies();
    await page.goto(route);
    await shows(page, "new");
    await expect(page).toHaveURL((address) => address.pathname === route.split("?")[0] && !address.searchParams.has("look"));
    await expect(page.getByRole("textbox", { name: "Full name" }).or(page.locator(".answers tbody tr")).first()).toBeVisible({ timeout: 25_000 });
    expect((await cookie(context)).map((one) => one.value)).toEqual(["new-visit"]);
  }
  await page.goto("/fill/");
  const name = page.getByRole("textbox", { name: "Full name" });
  await name.fill("Ada Finch", { timeout: 25_000 });
  await expect(page.getByText(/^Kept in this browser at/)).toBeVisible();
  // The classic design has no such page, so its home page opens. The way back leads to the answers.
  await press(page, "new");
  await expect(page).toHaveURL((address) => address.pathname === "/");
  await page.goto("/fill/");
  await shows(page, "new");
  await expect(name).toHaveValue("Ada Finch", { timeout: 25_000 });
  // From here on the visit stays in this design.
  await page.goto("/");
  await shows(page, "new");
  expect(faults).toEqual([]);
});
