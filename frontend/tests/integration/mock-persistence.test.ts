import { beforeEach, describe, expect, it, vi } from "vitest";

/** Loads the mock API like a fresh page load; localStorage is kept. */
async function openPage() {
  vi.resetModules();
  const { createMockApi } = await import("@/lib/api/adapters/mock-adapter");
  return createMockApi();
}
const closePage = () => window.dispatchEvent(new Event("pagehide"));
const PASSWORD = "long-enough";

describe("sign-up and saved data", () => {
  beforeEach(() => window.localStorage.clear());

  it("gives a new account its own identity and an empty workspace", async () => {
    const api = await openPage();
    const session = await api.auth.signup({ name: "Dara", email: "Dara@example.test", password: PASSWORD });
    expect(session.user).toMatchObject({ name: "Dara", email: "dara@example.test", role: "owner" });
    expect((await api.reports.getDashboard()).totalFiles).toBe(0);
    expect(await api.workspaces.list()).toHaveLength(1);
  });

  it("refuses to sign up with an email that already has an account", async () => {
    const api = await openPage();
    await expect(
      api.auth.signup({ name: "X", email: "admin@smartocr.local", password: PASSWORD }),
    ).rejects.toMatchObject({ status: 409 });
    expect(await api.auth.getSession()).toBeNull();
  });

  it("keeps the account, its workspace and its work after a reload", async () => {
    const first = await openPage();
    await first.auth.signup({ name: "Dara", email: "dara@example.test", password: PASSWORD });
    await first.keys.create("My app");
    closePage();

    const second = await openPage();
    expect((await second.auth.getSession())?.user.email).toBe("dara@example.test");
    expect((await second.keys.list()).map((k) => k.label)).toEqual(["My app"]);
    expect(await second.workspaces.list()).toHaveLength(1);
  });
});
