import { describe, expect, it } from "vitest";

import { ADMIN_NAV } from "@/lib/admin-navigation";
import { ROUTES } from "@/lib/config/env";
import { homeRouteFor, visibleNavSections } from "@/lib/navigation";

// Sidebar and command palette both list exactly these links.
const hrefs = (user: Parameters<typeof visibleNavSections>[0]) =>
  visibleNavSections(user).flatMap((section) =>
    section.items.flatMap((item) =>
      item.kind === "link" ? [item.url] : item.kind === "group" ? item.items.map((child) => child.url) : [],
    ),
  );

describe("workspace navigation", () => {
  it("hides Administration from regular users, including owners", () => {
    for (const role of ["owner", "member", "viewer"] as const) {
      expect(hrefs({ role, platformRole: null })).not.toContain(ROUTES.admin);
    }
  });

  it("shows Administration to platform admins only", () => {
    expect(hrefs({ role: "member", platformRole: "admin" })).toContain(ROUTES.admin);
    expect(hrefs({ role: "viewer", platformRole: "super_admin" })).toContain(ROUTES.admin);
  });

  it("hides it from suspended admins and signed-out visitors", () => {
    expect(hrefs({ role: "member", platformRole: "admin", disabled: true })).not.toContain(ROUTES.admin);
    expect(hrefs(undefined)).not.toContain(ROUTES.admin);
  });
});

describe("landing page after sign-in", () => {
  it("sends platform admins to the admin portal and everyone else to the dashboard", () => {
    expect(homeRouteFor({ platformRole: "super_admin" })).toBe(ROUTES.admin);
    expect(homeRouteFor({ platformRole: "admin" })).toBe(ROUTES.admin);
    expect(homeRouteFor({ platformRole: null })).toBe(ROUTES.dashboard);
    expect(homeRouteFor({ platformRole: "admin", disabled: true })).toBe(ROUTES.dashboard);
  });
});

describe("admin navigation", () => {
  it("lists the 12 admin pages, all under /admin", () => {
    const items = ADMIN_NAV.flatMap((section) => section.items.map((item) => item.url));
    expect(items).toHaveLength(12);
    expect(new Set(items).size).toBe(12);
    for (const href of items) expect(href.startsWith(ROUTES.admin)).toBe(true);
  });
});
