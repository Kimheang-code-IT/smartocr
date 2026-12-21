import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getApi } from "@/lib/api/api-client";
import { resetDemoData } from "@/lib/mock/db";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/members",
}));

const { SessionProvider } = await import("@/lib/session");
const { MembersPage } = await import("@/features/members/members-page");

async function renderAs(email: string) {
  await getApi().auth.login({ email, password: "password123" });
  render(
    <SessionProvider>
      <MembersPage />
    </SessionProvider>,
  );
  // Wait for the member list (loaded through the mock API).
  await screen.findByText("sokha@smartocr.local");
}

beforeEach(() => {
  window.localStorage.clear();
  resetDemoData();
});

describe("Members page — UI matches API permissions", () => {
  it("owner: platform admin accounts get no role picker and no actions", async () => {
    await renderAs("demo@smartocr.local");
    await waitFor(() => expect(screen.getByLabelText("Actions for sokha@smartocr.local")).toBeTruthy());

    expect(screen.queryByLabelText("Actions for admin@smartocr.local")).toBeNull();
    expect(screen.queryByLabelText("Role for admin@smartocr.local")).toBeNull();
    expect(screen.getAllByText("Platform admin").length).toBeGreaterThan(0);

    // Own row: no self-service changes.
    expect(screen.queryByLabelText("Actions for demo@smartocr.local")).toBeNull();
    expect(screen.queryByLabelText("Role for demo@smartocr.local")).toBeNull();
    // A regular member can be managed.
    expect(screen.getByLabelText("Role for sokha@smartocr.local")).toBeTruthy();
  });

  it("member: read-only, no management controls at all", async () => {
    await renderAs("sokha@smartocr.local");
    expect(screen.queryByLabelText(/^Actions for /)).toBeNull();
    expect(screen.queryByLabelText(/^Role for /)).toBeNull();
  });
});
