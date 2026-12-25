import { expect, test, type Page } from "@playwright/test";

async function signIn(page: Page, next: string) {
  await page.goto(`/login?next=${encodeURIComponent(next)}`);
  await page.getByLabel("Email").fill("demo@smartocr.local");
  await page.getByLabel("Password", { exact: true }).fill("long-enough");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`${next}$`));
}

const switcher = (page: Page) => page.getByRole("button", { name: /^Workspace: / });

test("create a workspace, switch between workspaces and keep the choice after reload", async ({ page }) => {
  await signIn(page, "/members");
  await switcher(page).click();
  await page.getByRole("menuitem", { name: "New workspace" }).click();
  await page.getByRole("button", { name: "Create workspace" }).click();
  await expect(page.getByText("Enter a workspace name.")).toBeVisible();
  await page.getByLabel("Name", { exact: true }).fill("Accounting");
  await page.getByRole("button", { name: "Create workspace" }).click();

  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(switcher(page)).toHaveAccessibleName("Workspace: Accounting");
  await page.getByRole("link", { name: "Members" }).first().click();
  await expect(page.getByRole("heading", { name: /^Members\s*1$/ })).toBeVisible();

  await page.reload();
  await expect(switcher(page)).toHaveAccessibleName("Workspace: Accounting");

  await switcher(page).click();
  await page.getByRole("menuitem", { name: /Personal workspace/ }).click();
  await expect(switcher(page)).toHaveAccessibleName("Workspace: Personal workspace");
});

test("menu items respond to clicks: new folder and log out", async ({ page }) => {
  await signIn(page, "/documents");
  await page.getByRole("button", { name: "Actions for My documents" }).click();
  await page.getByRole("menuitem", { name: "New folder" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");

  await switcher(page).click();
  await page.getByRole("menuitem", { name: "Log out" }).click();
  await expect(page).toHaveURL(/\/login/);
});
