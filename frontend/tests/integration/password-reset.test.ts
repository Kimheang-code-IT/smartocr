import { beforeEach, describe, expect, it, vi } from "vitest";

import { createMockApi } from "@/lib/api/adapters/mock-adapter";
import * as db from "@/lib/mock/db";

const { auth } = createMockApi();
const email = "demo@smartocr.local";
const newPassword = "a-new-one-1";
const wrong = (code: string) => (code === "000000" ? "111111" : "000000");

beforeEach(() => {
  window.localStorage.clear();
  db.resetDemoData();
});

describe("password reset", () => {
  it("needs the code, works once and signs the account out", async () => {
    await auth.login({ email, password: newPassword });
    const code = (await auth.requestPasswordReset(email)).demoCode!;
    await expect(auth.resetPassword({ email, code: wrong(code), newPassword })).rejects.toMatchObject({ status: 422 });
    await expect(auth.resetPassword({ email, code, newPassword: "short" })).rejects.toMatchObject({ status: 422 });
    await auth.resetPassword({ email, code, newPassword });
    expect(await auth.getSession()).toBeNull();
    await expect(auth.resetPassword({ email, code, newPassword })).rejects.toMatchObject({ status: 422 });
  });

  it("stops accepting a code after 5 wrong tries or 15 minutes", async () => {
    const first = (await auth.requestPasswordReset(email)).demoCode!;
    for (let i = 0; i < 5; i++) await expect(auth.resetPassword({ email, code: wrong(first), newPassword })).rejects.toBeTruthy();
    await expect(auth.resetPassword({ email, code: first, newPassword })).rejects.toMatchObject({ status: 422 });

    const second = (await auth.requestPasswordReset(email)).demoCode!;
    const later = Date.now() + 16 * 60_000;
    const clock = vi.spyOn(Date, "now").mockReturnValue(later);
    await expect(auth.resetPassword({ email, code: second, newPassword })).rejects.toMatchObject({ status: 422 });
    clock.mockRestore();
  });
});
