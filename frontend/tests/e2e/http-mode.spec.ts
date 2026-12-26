import { expect, test, type Page } from "@playwright/test";

/**
 * The main flow against the real API. It needs the backend, its worker and the
 * demo data (backend/README.md), and a dev server started with
 * NEXT_PUBLIC_SMARTOCR_API_BASE_URL. It changes data, so use a fresh database:
 *
 *   E2E_HTTP_PASSWORD=<SEED_PASSWORD> pnpm test:e2e http-mode
 */
const PASSWORD = process.env.E2E_HTTP_PASSWORD ?? "";
const API = process.env.E2E_API_URL ?? "http://localhost:8000";
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);
const run = Date.now().toString(36);

test.skip(!PASSWORD, "Set E2E_HTTP_PASSWORD to test against the real API.");

async function signIn(page: Page, email: string, next = "/dashboard", password = PASSWORD) {
  await page.goto(`/login?next=${encodeURIComponent(next)}`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

async function itemAction(page: Page, item: string, action: string) {
  const entry = page.getByRole("menuitem", { name: action });
  // The list may still be refreshing after the previous change, which closes the menu.
  await expect(async () => {
    await page.getByRole("button", { name: `More actions for ${item}` }).click({ timeout: 2000 });
    await expect(entry).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 15_000 });
  await entry.click();
}

test("a wrong password is refused, the right one stays signed in", async ({ page }) => {
  await signIn(page, "demo@smartocr.local", "/dashboard", "not-the-password");
  await expect(page.getByText(/email or password/i).first()).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
  await signIn(page, "demo@smartocr.local");
  await expect(page).toHaveURL(/\/dashboard/);
  await page.reload();
  await expect(page).toHaveURL(/\/dashboard/);
});

test("upload, OCR, correct the text, and find it again", async ({ page }) => {
  const name = `scan-${run}.png`;
  await signIn(page, "demo@smartocr.local", "/ocr");
  await expect(page.getByRole("button", { name: "Browse files" })).toBeVisible();
  await page.locator('input[type="file"]').setInputFiles({ name, mimeType: "image/png", buffer: PNG });
  await page.getByRole("button", { name: /^Start OCR \(1 file\)/ }).click();
  await page.getByRole("button", { name: /view/i }).last().click({ timeout: 45_000 });
  await expect(page.getByRole("tabpanel")).toContainText("NOT REAL OCR");
  await page.getByRole("tab", { name: "Corrected" }).click();
  await page.getByLabel("Corrected result").fill("line one\nទីពីរ");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved with the document.")).toBeVisible();

  await page.goto("/documents");
  await page.getByPlaceholder("Search documents").fill(name);
  await expect(page.getByText(name).first()).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent("download"), itemAction(page, name, "Download")]);
  const chunks: Buffer[] = [];
  for await (const chunk of await download.createReadStream()) chunks.push(chunk as Buffer);
  expect(Buffer.concat(chunks).equals(PNG)).toBe(true); // the file itself, not an error page
});

test("folders: create, refuse a duplicate, rename, trash and restore", async ({ page }) => {
  await signIn(page, "demo@smartocr.local", "/documents");
  const create = async (name: string) => {
    await page.getByRole("button", { name: "Actions for My documents" }).click();
    await page.getByRole("menuitem", { name: "New folder" }).click();
    await page.getByRole("dialog").getByRole("textbox").fill(name);
    await page.keyboard.press("Enter");
  };
  await create(`Tax ${run}`);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await create(`Tax ${run}`);
  await expect(page.getByRole("dialog").getByText(/already/i)).toBeVisible();
  await page.keyboard.press("Escape");
  await itemAction(page, `Tax ${run}`, "Rename");
  await page.getByRole("dialog").getByRole("textbox").fill(`Taxes ${run}`);
  await page.keyboard.press("Enter");
  await expect(page.getByText(`Taxes ${run}`).first()).toBeVisible();

  await itemAction(page, `Taxes ${run}`, "Move to trash");
  await page.getByRole("alertdialog").getByRole("button", { name: /trash/i }).click();
  await expect(page.getByText(`Taxes ${run}`)).toHaveCount(0);
  await page.getByRole("navigation", { name: "Documents location" }).getByText("Trash").click();
  await itemAction(page, `Taxes ${run}`, "Restore");
  await page.getByRole("navigation", { name: "Documents location" }).getByText("My documents").click();
  await expect(page.getByText(`Taxes ${run}`).first()).toBeVisible();
});

test("only the person deletes for good: a folder with its content, then the whole trash", async ({ page }) => {
  const [box, file, loose] = [`Box ${run}`, `in-${run}.png`, `loose-${run}.png`];
  await signIn(page, "demo@smartocr.local", "/documents");
  await expect(page).toHaveURL(/\/documents/);
  const post = async (path: string, options: object) => {
    const response = await page.request.post(`${API}/api/v1/${path}`, {
      headers: { Origin: new URL(page.url()).origin }, ...options,
    });
    expect(response.ok(), `${path}: ${response.status()}`).toBe(true);
    return response.json();
  };
  const upload = (name: string, parentId?: string) =>
    post("documents", { multipart: { file: { name, mimeType: "image/png", buffer: PNG }, ...(parentId ? { parent_id: parentId } : {}) } });
  const folder = await post("folders", { data: { parent_id: null, name: box } });
  await upload(file, folder.id);
  await upload(loose);
  await page.reload();
  for (const name of [box, loose]) {
    await itemAction(page, name, "Move to trash");
    await page.getByRole("alertdialog").getByRole("button", { name: /trash/i }).click();
    await expect(page.getByRole("button", { name: `More actions for ${name}` })).toBeHidden();
  }

  await page.goto("/documents?trashed=1");
  await itemAction(page, box, "Delete forever");
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete forever" }).click();
  await expect(page.getByRole("button", { name: `More actions for ${box}` })).toBeHidden();
  await expect(page.getByRole("button", { name: `More actions for ${loose}` })).toBeVisible();
  await expect(page.getByText(file)).toBeHidden();

  await page.getByRole("button", { name: "Empty trash" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Empty trash" }).click();
  await expect(page.getByRole("button", { name: `More actions for ${loose}` })).toBeHidden();
  await expect(page.getByRole("button", { name: "Empty trash" })).toBeHidden();
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Settings" }).click();
  await page.getByRole("dialog").getByRole("button", { name: /privacy/i }).click();
  await expect(page.getByText("Keep OCR history")).toBeVisible();
  await expect(page.getByText("Empty my trash after")).toBeHidden();
});

test("the assistant asks first, then does it", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, "demo@smartocr.local", "/documents");
  await page.getByRole("button", { name: "AI Assistant", exact: true }).click();
  const panel = page.getByRole("complementary", { name: "AI Assistant" });
  await panel.getByLabel("Message the AI assistant").fill(`Create a folder called Contracts ${run}`);
  await page.keyboard.press("Enter");
  await panel.getByRole("button", { name: "Confirm" }).click();
  await expect(panel.getByText("Done", { exact: true })).toBeVisible();
  await expect(page.getByRole("main").getByText(`Contracts ${run}`)).toBeVisible();
});

test("a new workspace is empty, and the choice survives a reload", async ({ page }) => {
  const switcher = page.getByRole("button", { name: /^Workspace: / });
  await signIn(page, "demo@smartocr.local", "/documents");
  await switcher.click();
  await page.getByRole("menuitem", { name: "New workspace" }).click();
  await page.getByLabel("Name", { exact: true }).fill(`Team ${run}`);
  await page.getByRole("button", { name: "Create workspace" }).click();
  await expect(switcher).toHaveAccessibleName(`Workspace: Team ${run}`);
  await page.goto("/documents");
  await expect(switcher).toHaveAccessibleName(`Workspace: Team ${run}`);
  await expect(page.getByText("Invoices")).toHaveCount(0);
});

test("an API key works for a program and its request is counted", async ({ page, playwright }) => {
  await signIn(page, "demo@smartocr.local", "/api-platform/keys");
  await page.getByRole("button", { name: "Create API key" }).first().click();
  await page.getByLabel("Name", { exact: true }).fill(`Server ${run}`);
  await page.getByRole("dialog").getByRole("button", { name: "Create API key" }).click();
  const dialog = page.getByRole("dialog", { name: "Copy your token now" });
  const secret = (await dialog.innerText()).match(/smartocr_sk_[\w-]+/)?.[0];
  expect(secret).toBeTruthy();

  // As in the example on the Help page.
  const program = await playwright.request.newContext({ extraHTTPHeaders: { Authorization: `Bearer ${secret}` } });
  const file = { name: `api-${run}.png`, mimeType: "image/png", buffer: PNG };
  const sent = await program.post(`${API}/api/v1/ocr/extract`, { multipart: { file, language: "en" } });
  expect(sent.status()).toBe(202);
  await page.goto("/documents");
  await page.getByPlaceholder("Search documents").fill(`api-${run}`);
  await expect(page.getByText(`api-${run}.png`).first()).toBeVisible();
});

test("settings are kept by the server", async ({ page }) => {
  await signIn(page, "admin@smartocr.local", "/admin/settings");
  const name = page.getByRole("textbox").first();
  await expect(name).toHaveValue(/SmartOCR/);
  await name.fill(`SmartOCR ${run}`);
  await Promise.all([
    page.waitForResponse((r) => r.url().endsWith("/platform-settings/settings") && r.request().method() === "PUT" && r.ok()),
    page.getByRole("button", { name: /save/i }).click(),
  ]);
  await page.reload();
  await expect(page.getByRole("textbox").first()).toHaveValue(`SmartOCR ${run}`);
});

test("a suspended person is signed out", async ({ page, browser }) => {
  await signIn(page, "sophy@smartocr.local");
  await expect(page).toHaveURL(/\/dashboard/);
  const context = await browser.newContext();
  const admin = await context.newPage();
  await signIn(admin, "admin@smartocr.local", "/admin/users");
  const row = admin.getByRole("row", { name: /sophy@smartocr\.local/ });
  for (const [action, status] of [["Suspend", "Suspended"], ["Reactivate", "Active"]] as const) {
    await row.getByRole("button").last().click();
    await admin.getByRole("menuitem", { name: new RegExp(action, "i") }).click();
    await admin.getByRole("alertdialog").getByRole("button", { name: new RegExp(action, "i") }).click();
    await expect(admin.getByRole("row", { name: new RegExp(`sophy.*${status}`, "i") })).toBeVisible();
    if (action === "Suspend") {
      await page.goto("/documents");
      await expect(page).toHaveURL(/\/login/);
    }
  }
  await context.close();
});
