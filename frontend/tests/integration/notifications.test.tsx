import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getApi } from "@/lib/api/api-client";
import { resetDemoData } from "@/lib/mock/db";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push }),
  usePathname: () => "/",
}));

const { SessionProvider } = await import("@/lib/session");
const { PreferencesProvider } = await import("@/lib/preferences");
const { NotificationsDrawer } = await import("@/components/layout/notifications-drawer");
const { AdminNotificationsDrawer } = await import("@/components/admin/admin-notifications");

async function openAs(email: string, drawer: React.ReactNode) {
  await getApi().auth.login({ email, password: "password123" });
  render(
    <SessionProvider>
      <PreferencesProvider>{drawer}</PreferencesProvider>
    </SessionProvider>,
  );
  fireEvent.click(await screen.findByRole("button", { name: /^Notifications, \d+ unread$/ }));
}

beforeEach(() => {
  push.mockClear();
  window.localStorage.clear();
  resetDemoData();
});

describe("notifications per portal", () => {
  it("clients see document activity, not account administration", async () => {
    await openAs("demo@smartocr.local", <NotificationsDrawer />);
    expect((await screen.findAllByText("OCR completed")).length).toBeGreaterThan(0);
    expect(screen.queryByText("User suspended")).toBeNull();
  });

  it("admins see account changes and failed jobs, not client document activity", async () => {
    await openAs("admin@smartocr.local", <AdminNotificationsDrawer />);
    expect((await screen.findAllByText("OCR job failed")).length).toBeGreaterThan(0);
    expect(screen.queryByText("OCR completed")).toBeNull();
    expect(screen.queryByText("Document uploaded")).toBeNull();

    fireEvent.click(screen.getAllByText("User suspended")[0]);
    expect(push).toHaveBeenCalledWith("/admin/users");
  });

  it("reading admin notifications leaves the client ones unread", async () => {
    await openAs("admin@smartocr.local", <AdminNotificationsDrawer />);
    fireEvent.click(screen.getByRole("button", { name: "Mark all as read" }));
    expect(window.localStorage.getItem("smartocr.admin.notifications.readAt.v1")).toBeTruthy();
    expect(window.localStorage.getItem("smartocr.notifications.readAt.v1")).toBeNull();
  });
});
