import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getApi } from "@/lib/api/api-client";
import { resetDemoData } from "@/lib/mock/db";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/dashboard",
  useSearchParams: () => new URLSearchParams(),
}));

const { SessionProvider } = await import("@/lib/session");
const { PreferencesProvider, usePreferences } = await import("@/lib/preferences");
const { SettingsProvider, useSettings } = await import("@/components/layout/settings");
// Loaded on demand in the app; ready up front here so tests don't time the download.
await import("@/components/layout/settings-dialog");

const SECTIONS = [
  "Profile",
  "Account & Security",
  "Appearance",
  "Language & Region",
  "Notifications",
  "Document Preferences",
  "Developer & API",
  "Privacy & Data",
];

/** Like the (app) layout, only offers Settings once the session and preferences have settled. */
function OpenButton() {
  const { openSettings } = useSettings();
  const { status } = usePreferences();
  if (status !== "ready" && status !== "error") return null;
  return <button onClick={() => openSettings()}>open settings</button>;
}

async function renderSettings() {
  await getApi().auth.login({ email: "demo@smartocr.local", password: "password123" });
  render(
    <SessionProvider>
      <PreferencesProvider>
        <SettingsProvider>
          <OpenButton />
        </SettingsProvider>
      </PreferencesProvider>
    </SessionProvider>,
  );
  fireEvent.click(await screen.findByText("open settings"));
  return screen.findByRole("dialog");
}

beforeEach(async () => {
  window.localStorage.clear();
  resetDemoData();
  await getApi().auth.logout();
  vi.restoreAllMocks();
});

describe("Settings dialog", () => {
  it("lists all 8 categories and renders each one (no endless loading)", async () => {
    const dialog = await renderSettings();
    const menu = within(dialog).getByRole("list", { name: "Settings section" });
    for (const name of SECTIONS) {
      fireEvent.click(within(menu).getByRole("button", { name }));
      expect(await within(dialog).findByRole("heading", { level: 2, name }, { timeout: 4000 })).toBeTruthy();
    }
    expect(within(dialog).queryByText(/Loading preferences/i)).toBeNull();
  });

  it("shows an error with retry when preferences fail to load, and can still close", async () => {
    const spy = vi.spyOn(getApi().preferences, "get").mockRejectedValueOnce(new Error("Network down"));
    const dialog = await renderSettings();
    fireEvent.click(within(dialog).getByRole("button", { name: "Appearance" }));
    expect(await within(dialog).findByRole("alert")).toBeTruthy();

    fireEvent.click(within(dialog).getByRole("button", { name: "Try again" }));
    expect(await within(dialog).findByRole("heading", { level: 2, name: "Appearance" }, { timeout: 4000 })).toBeTruthy();
    expect(within(dialog).queryByRole("alert")).toBeNull();
    expect(spy).toHaveBeenCalledTimes(2);

    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("saves an appearance change for the signed-in user and applies it to the page", async () => {
    const dialog = await renderSettings();
    fireEvent.click(within(dialog).getByRole("button", { name: "Appearance" }));
    const toggle = await within(dialog).findByRole("switch", { name: /reduce/i }, { timeout: 4000 });
    expect(document.documentElement.dataset.reduceMotion).toBe("false");
    fireEvent.click(toggle);
    await waitFor(() => expect(toggle.getAttribute("aria-checked")).toBe("true"));
    // Applied to the page immediately (optimistic) …
    await waitFor(() => expect(document.documentElement.dataset.reduceMotion).toBe("true"));
    // … and stored for this user through the API.
    await waitFor(async () => expect((await getApi().preferences.get()).appearance.reduceMotion).toBe(true));
  });
});
