import { expect, test, type Page } from "@playwright/test"

/** Every page of each role: one heading, no sideways page scroll, no script errors. */

const PAGES = {
  "demo@smartocr.local": [
    "/dashboard", "/ocr", "/documents", "/documents/doc-inv-001", "/extraction", "/subscription", "/billing",
    "/api-platform/usage", "/api-platform/keys", "/api-platform/models", "/system-logs", "/audit", "/members",
    "/rules", "/help", "/help?section=api-documentation",
  ],
  "admin@smartocr.local": [
    "/admin", "/admin/users", "/admin/workspaces", "/admin/roles", "/admin/plans", "/admin/subscriptions",
    "/admin/payments", "/admin/usage", "/admin/system", "/admin/audit-logs", "/admin/support", "/admin/settings",
  ],
}
const SIZES = { phone: { width: 360, height: 740 }, tablet: { width: 768, height: 1024 } }

async function signIn(page: Page, email: string) {
  await page.goto("/login")
  await page.getByLabel("Email").fill(email)
  await page.getByLabel("Password", { exact: true }).fill("long-enough")
  await page.keyboard.press("Enter")
  await page.waitForURL(/dashboard|admin/)
}

for (const [size, viewport] of Object.entries(SIZES)) {
  for (const [email, paths] of Object.entries(PAGES)) {
    test(`${email.split("@")[0]} pages fit a ${size}`, async ({ page }) => {
      test.setTimeout(90_000)
      const errors: string[] = []
      page.on("pageerror", (error) => errors.push(error.message))
      await page.setViewportSize(viewport)
      await signIn(page, email)
      for (const path of paths) {
        await page.goto(path)
        await expect(page.getByRole("heading", { level: 1 }), path).toHaveCount(1)
        // Controls in the page header are the first thing cut off on small screens.
        const account = await page.getByRole("button", { name: "Account menu" }).boundingBox()
        expect(account!.x + account!.width, path).toBeLessThanOrEqual(viewport.width)
        const sideways = await page.evaluate(() =>
          [document.documentElement, ...document.querySelectorAll("main, main > div, main > div > div > div")]
            .filter((el) => el.scrollWidth > el.clientWidth + 1).length)
        expect(sideways, path).toBe(0)
      }
      expect(errors).toEqual([])
    })
  }
}

test("OCR: choose a model, open a document, correct it and find the correction again", async ({ page }) => {
  await signIn(page, "demo@smartocr.local")
  await page.goto("/ocr")
  await page.getByRole("combobox", { name: "Model" }).click()
  await expect(page.getByRole("option", { name: "dots.mOCR" })).toBeVisible()
  await page.keyboard.press("Escape")

  await page.goto("/ocr?documentId=doc-inv-001")
  await expect(page.getByRole("heading", { level: 1 })).toContainText("invoice_mekong")
  await page.getByRole("tab", { name: "Corrected" }).click()
  await page.getByLabel("Corrected result").fill("Corrected by the e2e test")
  await page.getByRole("button", { name: "Save", exact: true }).click()
  await expect(page.getByText("Saved with the document.")).toBeVisible()
  await page.reload()
  await page.getByRole("tab", { name: "Corrected" }).click()
  await expect(page.getByLabel("Corrected result")).toHaveValue("Corrected by the e2e test")
})

test("OCR: a real file goes through upload, OCR and the document list", async ({ page }) => {
  await signIn(page, "demo@smartocr.local")
  await page.goto("/ocr")
  await page.locator("input[type=file]").setInputFiles([
    { name: "scan-e2e.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgo=", "base64") },
    { name: "notes.exe", mimeType: "application/octet-stream", buffer: Buffer.from("x") },
  ])
  await expect(page.getByText("Rejected").first()).toBeVisible()
  await page.getByRole("button", { name: "Start OCR (1 file)" }).click()
  await expect(page.getByRole("tab", { name: "Corrected" })).toBeVisible({ timeout: 45_000 })
  await page.goto("/documents")
  await expect(page.getByText("scan-e2e.png")).toBeVisible()
})

test("OCR jobs show their documents, and a document shows its jobs", async ({ page }) => {
  await signIn(page, "demo@smartocr.local")
  await page.goto("/extraction")
  await expect(page.getByRole("link", { name: /\.(pdf|jpg|png)$/ }).first()).toBeVisible()
  await expect(page.getByText("document deleted")).toHaveCount(0)
  await page.goto("/documents/doc-inv-001")
  await expect(page.getByText(/^job-/).first()).toBeVisible()
  await expect(page.getByRole("navigation", { name: "Folder path" }).getByRole("link")).toHaveCount(2)
})

test("unknown addresses show the not-found page", async ({ page }) => {
  // Signed-out visitors go to login instead.
  await signIn(page, "demo@smartocr.local")
  const response = await page.goto("/no-such-page")
  expect(response?.status()).toBe(404)
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible()
})
