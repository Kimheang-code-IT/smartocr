import { expect, test } from "@playwright/test";

test("forgot password: email, then code and new password, then sign in", async ({ page }) => {
  const newPassword = "new-password-1";
  await page.goto("/forgot-password");

  await page.getByLabel("Email").fill("nobody@example.test");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("We couldn't find an account with this email")).toBeVisible();

  await page.getByLabel("Email").fill("demo@smartocr.local");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Choose a new password" })).toBeVisible();
  const code = (await page.getByText("Use this code:").innerText()).match(/\d{6}/)![0];

  await page.getByLabel("New password", { exact: true }).fill(newPassword);
  await page.getByLabel("Confirm new password").fill(newPassword);
  await page.getByLabel("6-digit code").fill(code === "000000" ? "111111" : "000000");
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByText("That code isn't right")).toBeVisible();

  await page.getByLabel("6-digit code").fill(code);
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByRole("heading", { name: "Password changed" })).toBeVisible();
  await page.getByText("Go to sign in").click();
  await page.waitForURL("**/login");
  await page.getByLabel("Email").fill("demo@smartocr.local");
  await page.locator("#password").fill(newPassword);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL("**/dashboard");
});
