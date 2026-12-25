import { expect, test } from "@playwright/test";

test("ask the assistant to do something, confirm it, and close the panel", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/login?next=/documents");
  await page.getByLabel("Email").fill("demo@smartocr.local");
  await page.getByLabel("Password", { exact: true }).fill("long-enough");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/documents$/);

  const toggle = page.getByRole("button", { name: "AI Assistant", exact: true });
  await toggle.click();
  const panel = page.getByRole("complementary", { name: "AI Assistant" });
  await expect(panel.getByRole("button", { name: "Summarize this workspace" })).toBeVisible();

  const input = panel.getByLabel("Message the AI assistant");
  await input.fill("Create a folder called Contracts 2026");
  await input.press("Enter");
  // Stopping puts the question back, so it can be changed.
  await panel.getByRole("button", { name: "Stop and edit the question" }).click();
  await expect(input).toHaveValue("Create a folder called Contracts 2026");
  await input.press("Enter");
  await expect(panel.getByRole("button", { name: /^Thinking/ })).toBeVisible();
  await panel.getByRole("button", { name: /^Thought for/ }).click();
  await expect(panel.getByText("Prepared the action for you to confirm")).toBeVisible();
  await panel.getByRole("button", { name: "Confirm" }).click();
  await expect(panel.getByText("Done", { exact: true })).toBeVisible();
  // The page beside the panel shows the new folder.
  await expect(page.getByRole("main").getByText("Contracts 2026")).toBeVisible();

  // The answer links to it, and can be rated and followed up.
  await expect(panel.getByRole("link", { name: "Contracts 2026" })).toBeVisible();
  await expect(panel.getByRole("button", { name: "Ask again" })).toBeVisible(); // the answer is complete
  await panel.getByRole("button", { name: "Good answer" }).last().click();
  await expect(panel.getByRole("button", { name: "Good answer" }).last()).toHaveAttribute("aria-pressed", "true");
  await input.fill("Summarize this workspace");
  await input.press("Enter");
  await panel.getByRole("list", { name: "Ask next" }).getByRole("button", { name: "Which documents need review?" }).click();
  await expect(panel.getByRole("button", { name: /^Ask about / }).first()).toBeVisible();

  await panel.getByRole("button", { name: "Close AI Assistant" }).click();
  await expect(panel).toHaveCount(0);
});
