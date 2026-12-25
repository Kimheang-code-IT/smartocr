import { expect, test, type Page } from "@playwright/test";

/**
 * Admin portal access, end to end, in demo (mock) mode. Each test starts in
 * a fresh browser context, and the in-memory demo data resets on reload.
 */

const PASSWORD = "password123";

async function signIn(page: Page, email: string, next?: string) {
  await page.goto(next ? `/login?next=${encodeURIComponent(next)}` : "/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

test("unauthenticated visitors are sent to login and come back after signing in", async ({ page }) => {
  await page.goto("/admin/users");
  await expect(page).toHaveURL(/\/login\?next=%2Fadmin%2Fusers/);
  // No admin chrome rendered before signing in.
  await expect(page.getByText("SmartOCR Admin")).toHaveCount(0);

  await page.getByLabel("Email").fill("admin@smartocr.local");
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/users$/);
  await expect(page.getByRole("heading", { name: /users/i }).first()).toBeVisible();
});

test("a workspace owner gets 403 on /admin and sees no Administration link", async ({ page }) => {
  await signIn(page, "demo@smartocr.local");
  await expect(page).toHaveURL(/\/dashboard/);
  await expect(page.getByRole("link", { name: "Administration" })).toHaveCount(0);

  await page.goto("/admin");
  await expect(page.getByText(/403/)).toBeVisible();
  await expect(page.getByText("You don't have access to this page")).toBeVisible();
});

test("signed-in visitors skip login and land on their role's home", async ({ page }) => {
  // Direct links to workspace pages come back after signing in.
  await page.goto("/billing");
  await expect(page).toHaveURL(/\/login\?next=%2Fbilling$/);

  // An owner sent to an admin page lands on the dashboard instead of a 403.
  await signIn(page, "demo@smartocr.local", "/admin/users");
  await expect(page).toHaveURL(/\/dashboard$/);
  for (const path of ["/login", "/signup", "/"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/dashboard$/);
  }
});

test("a platform admin is sent to the admin portal, and a stale role hint can't loop", async ({ page }) => {
  await signIn(page, "admin@smartocr.local");
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/login");
  await expect(page).toHaveURL(/\/admin$/);

  // The hint cookie survives but the session is gone: back to login, no admin UI.
  await page.evaluate(() => window.localStorage.clear());
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
});

test("the role hint cookie alone doesn't open the admin portal", async ({ page, context }) => {
  await signIn(page, "demo@smartocr.local");
  await expect(page).toHaveURL(/\/dashboard$/);
  await context.addCookies([{ name: "smartocr_role", value: "platform", url: new URL(page.url()).origin }]);
  await page.goto("/admin");
  await expect(page.getByText(/403/)).toBeVisible();
});

test("the eye button shows and hides the password", async ({ page }) => {
  await page.goto("/login");
  const password = page.getByLabel("Password", { exact: true });
  await password.fill("visible-check");
  await expect(password).toHaveAttribute("type", "password");
  await page.getByRole("button", { name: "Show password" }).click();
  await expect(password).toHaveAttribute("type", "text");
  await expect(password).toHaveValue("visible-check");
  await page.getByRole("button", { name: "Hide password" }).click();
  await expect(password).toHaveAttribute("type", "password");
});

test("a super admin can suspend and reactivate a user", async ({ page }) => {
  await signIn(page, "admin@smartocr.local", "/admin/users");
  await expect(page).toHaveURL(/\/admin\/users$/);

  await page.getByPlaceholder(/search/i).first().fill("sokha@");
  const actions = page.getByRole("button", { name: "Actions for sokha@smartocr.local" });
  const row = page.getByRole("row").filter({ hasText: "sokha@smartocr.local" });
  await actions.click();
  await page.getByRole("menuitem", { name: /suspend/i }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Suspend" }).click();
  await expect(row).toContainText("Suspended");

  await actions.click();
  await page.getByRole("menuitem", { name: /reactivate/i }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Reactivate" }).click();
  await expect(row).toContainText("Active");
});

test("an owner can't act on the platform admin from Members", async ({ page }) => {
  await signIn(page, "demo@smartocr.local", "/members");
  await expect(page.getByText("sokha@smartocr.local")).toBeVisible();
  await expect(page.getByRole("button", { name: "Actions for sokha@smartocr.local" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Actions for admin@smartocr.local" })).toHaveCount(0);
});
