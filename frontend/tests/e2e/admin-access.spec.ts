import { expect, test, type Page } from "@playwright/test";

/**
 * Admin portal access, end to end, in demo (mock) mode. Each test starts in
 * a fresh browser context, and the in-memory demo data resets on reload.
 */

const PASSWORD = "password123";

async function signIn(page: Page, email: string, next?: string) {
  await page.goto(next ? `/login?next=${encodeURIComponent(next)}` : "/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

test("unauthenticated visitors are sent to login and come back after signing in", async ({ page }) => {
  await page.goto("/admin/users");
  await expect(page).toHaveURL(/\/login\?next=%2Fadmin%2Fusers/);
  // No admin chrome rendered before signing in.
  await expect(page.getByText("Back to workspace")).toHaveCount(0);

  await page.getByLabel("Email").fill("admin@smartocr.local");
  await page.getByLabel("Password").fill(PASSWORD);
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

test("a super admin can suspend and reactivate a user", async ({ page }) => {
  await signIn(page, "admin@smartocr.local", "/admin/users");
  await expect(page).toHaveURL(/\/admin\/users$/);

  const actions = page.getByRole("button", { name: "Actions for sokha@smartocr.local" });
  await actions.click();
  await page.getByRole("menuitem", { name: /suspend/i }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Suspend" }).click();
  await expect(page.getByText("sokha@smartocr.local suspended")).toBeVisible();

  await actions.click();
  await page.getByRole("menuitem", { name: /reactivate/i }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Reactivate" }).click();
  await expect(page.getByText("sokha@smartocr.local reactivated")).toBeVisible();
});

test("an owner can't act on the platform admin from Members", async ({ page }) => {
  await signIn(page, "demo@smartocr.local", "/members");
  await expect(page.getByText("sokha@smartocr.local")).toBeVisible();
  await expect(page.getByRole("button", { name: "Actions for sokha@smartocr.local" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Actions for admin@smartocr.local" })).toHaveCount(0);
});
