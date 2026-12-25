import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Session, User } from "@/lib/types";

// ── Mocks: router, session and the heavy portal chrome ─────────────────────
const replace = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, push: vi.fn() }),
  usePathname: () => "/admin/users",
}));

let sessionState: { session: Session | null; loading: boolean } = { session: null, loading: true };
vi.mock("@/lib/session", () => ({ useSession: () => sessionState }));

vi.mock("@/components/admin/admin-shell", () => ({
  AdminSidebar: () => <nav>admin sidebar</nav>,
  AdminHeader: () => <header>admin header</header>,
}));
vi.mock("@/components/layout/settings", () => ({
  SettingsProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("@/components/ui/sidebar", () => ({
  SidebarProvider: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  SidebarInset: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

const { default: AdminLayout } = await import("@/app/(admin)/layout");

const as = (user: Partial<User>): Session => ({
  user: { id: "u1", name: "U", email: "u@example.test", role: "member", platformRole: null, ...user },
  signInAt: "2026-12-01T00:00:00Z",
  demo: true,
});

function renderLayout() {
  return render(
    <AdminLayout>
      <p>secret admin content</p>
    </AdminLayout>,
  );
}

beforeEach(() => {
  replace.mockClear();
});

describe("admin route guard", () => {
  it("shows no admin content while the session is loading", () => {
    sessionState = { session: null, loading: true };
    renderLayout();
    expect(screen.getByText(/checking access/i)).toBeTruthy();
    expect(screen.queryByText("secret admin content")).toBeNull();
    expect(replace).not.toHaveBeenCalled();
  });

  it("redirects signed-out visitors to login with a return path", () => {
    sessionState = { session: null, loading: false };
    renderLayout();
    expect(replace).toHaveBeenCalledWith("/login?next=%2Fadmin%2Fusers");
    expect(screen.queryByText("secret admin content")).toBeNull();
  });

  it.each([
    ["workspace owner", { role: "owner" as const }],
    ["member", { role: "member" as const }],
    ["suspended admin", { platformRole: "admin" as const, disabled: true }],
  ])("shows 403 to a %s", (_label, user) => {
    sessionState = { session: as(user), loading: false };
    renderLayout();
    expect(screen.getByText(/403/)).toBeTruthy();
    expect(screen.queryByText("secret admin content")).toBeNull();
    expect(screen.queryByText("admin sidebar")).toBeNull();
  });

  it.each(["admin", "super_admin"] as const)("renders the portal for %s", (platformRole) => {
    sessionState = { session: as({ platformRole }), loading: false };
    renderLayout();
    expect(screen.getByText("secret admin content")).toBeTruthy();
    expect(screen.getByText("admin sidebar")).toBeTruthy();
  });
});
