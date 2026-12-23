import { describe, expect, it } from "vitest"

import robots from "@/app/robots"
import sitemap from "@/app/sitemap"
import { resolveRedirect } from "@/lib/auth-routing"
import { publicPageMetadata, SITE_URL } from "@/lib/seo"

describe("SEO", () => {
  it("lists only pages a signed-out visitor can open", () => {
    const paths = sitemap().map((entry) => new URL(entry.url).pathname)
    expect(paths).toEqual(["/login", "/signup"])
    for (const path of paths) expect(resolveRedirect(path, "", null)).toBeNull()
  })

  it("indexes sitemap pages only", () => {
    const robotsFor = (path: string) => publicPageMetadata({ path, title: "T", description: "D" }).robots
    expect(robotsFor("/login")).toMatchObject({ index: true })
    expect(robotsFor("/forgot-password")).toMatchObject({ index: false })
  })

  it("points crawlers to the sitemap", () => {
    expect(robots().sitemap).toBe(`${SITE_URL}/sitemap.xml`)
  })
})
