import { expect, test, type Page } from "@playwright/test";

/**
 * Personal settings, end to end, in demo (mock) mode: changes apply to the
 * page at once and are still there after a reload and after signing in again.
 */

const PASSWORD = "password123";

async function signIn(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard/);
}

async function openAppearance(page: Page) {
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: /^(Settings|ការកំណត់)$/ }).click();
  return page.getByRole("dialog");
}

test("all 8 settings categories open, and the dialog closes", async ({ page }) => {
  await signIn(page, "demo@smartocr.local");
  const dialog = await openAppearance(page);
  for (const name of [
    "Profile",
    "Account & Security",
    "Appearance",
    "Language & Region",
    "Notifications",
    "Document Preferences",
    "Developer & API",
    "Privacy & Data",
  ]) {
    await dialog.getByRole("button", { name, exact: true }).click();
    await expect(dialog.getByRole("heading", { level: 2, name })).toBeVisible();
  }
  await expect(dialog.getByText(/Loading preferences/i)).toHaveCount(0);
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("appearance and language persist across reload and sign-in, per user", async ({ page }) => {
  await signIn(page, "demo@smartocr.local");
  const dialog = await openAppearance(page);
  await dialog.getByRole("switch", { name: "Reduce animations" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-reduce-motion", "true");
  await dialog.getByRole("button", { name: "Close" }).click();

  // Interface language from the header menu.
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: /Language/ }).click();
  await page.getByRole("menuitemradio", { name: "ភាសាខ្មែរ" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "km");

  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-reduce-motion", "true");
  await expect(page.locator("html")).toHaveAttribute("lang", "km");

  // Another user on the same browser keeps their own defaults.
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "ចាកចេញ" }).click();
  await expect(page).toHaveURL(/\/login/); // sign-out has finished
  await signIn(page, "sokha@smartocr.local");
  await expect(page.locator("html")).toHaveAttribute("data-reduce-motion", "false");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
});
