import { expect, test, type Page } from "@playwright/test";

/**
 * Every admin page and the main workspace pages render in a real browser
 * without a runtime error (an HTTP 200 alone doesn't prove that: the
 * client-side guard renders a spinner first).
 */

const ADMIN_ROUTES = [
  "/admin",
  "/admin/users",
  "/admin/workspaces",
  "/admin/roles",
  "/admin/plans",
  "/admin/subscriptions",
  "/admin/payments",
  "/admin/usage",
  "/admin/system",
  "/admin/audit-logs",
  "/admin/support",
  "/admin/settings",
];

const WORKSPACE_ROUTES = ["/dashboard", "/documents", "/ocr", "/members", "/audit", "/billing", "/subscription"];

async function signIn(page: Page, email: string, home: RegExp) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("password123");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(home);
}

async function expectRendered(page: Page, route: string, errors: string[]) {
  await page.goto(route);
  await expect(page.locator("main, [data-slot=sidebar-inset]").first()).toBeVisible();
  await expect(page.getByText(/checking access/i)).toHaveCount(0);
  await expect(page.getByRole("dialog", { name: /runtime error/i })).toHaveCount(0);
  expect(errors, `${route} logged errors`).toEqual([]);
}

function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
}

test("all 12 admin pages render for a super admin", async ({ page }) => {
  const errors = collectErrors(page);
  await signIn(page, "admin@smartocr.local", /\/admin$/);
  for (const route of ADMIN_ROUTES) {
    await expectRendered(page, route, errors);
    await expect(page.getByText("SmartOCR Admin").first()).toBeVisible();
    await expect(page.getByText("Back to workspace")).toHaveCount(0);
  }
});

test("workspace pages render for an owner", async ({ page }) => {
  const errors = collectErrors(page);
  await signIn(page, "demo@smartocr.local", /\/dashboard$/);
  for (const route of WORKSPACE_ROUTES) await expectRendered(page, route, errors);
});
