import { describe, expect, it, vi } from "vitest";

import { ApiHttpError, type HttpClient } from "@/lib/api/http-client";
import { createRemoteState, settingOf } from "@/lib/api/remote-state";

const KEY = "smartocr.demo.rules.v1";
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function setup(...answers: unknown[]) {
  const client = vi.fn(async () => {
    const next = answers.shift();
    if (next instanceof Error) throw next;
    return next;
  });
  const onError = vi.fn();
  return { client, onError, state: createRemoteState(client as unknown as HttpClient, onError) };
}

describe("settings kept by the API", () => {
  it("names each setting and its scope", () => {
    expect(settingOf(KEY)).toEqual({ scope: "workspace", name: "rules" });
    expect(settingOf("smartocr.demo.billing.spendLimit.v1")).toEqual({ scope: "workspace", name: "billing-spend-limit" });
    expect(settingOf("smartocr.admin.support.tickets.v1")).toEqual({ scope: "platform", name: "support-tickets" });
  });

  it("loads once, then saves with the version it read", async () => {
    const { client, state } = setup({ value: ["a"], version: 3 }, { value: ["b"], version: 4 }, { value: ["c"], version: 5 });
    state.ensure(KEY);
    state.ensure(KEY);
    await flush();
    expect(state.read(KEY)).toEqual(["a"]);
    void state.write(KEY, ["b"]);
    await state.write(KEY, ["c"]);
    expect(client).toHaveBeenCalledTimes(3);
    expect(client).toHaveBeenNthCalledWith(2, "/api/v1/workspace-settings/rules", { method: "PUT", body: { value: ["b"], version: 3 } });
    expect(client).toHaveBeenNthCalledWith(3, "/api/v1/workspace-settings/rules", { method: "PUT", body: { value: ["c"], version: 4 } });
    expect(state.read(KEY)).toEqual(["c"]);
  });

  it("puts the stored value back when someone else changed it", async () => {
    const { state, onError } = setup({ value: 1, version: 1 }, new ApiHttpError(409, "conflict", "x"), { value: 9, version: 2 });
    state.ensure(KEY);
    await flush();
    await state.write(KEY, 2);
    expect(state.read(KEY)).toBe(9);
    expect(onError).toHaveBeenCalledWith(expect.stringMatching(/someone else/i));
  });

  it("never writes over something it couldn't read", async () => {
    const { client, state, onError } = setup(new Error("down"), { value: 1, version: 1 });
    state.ensure(KEY);
    await flush();
    await state.write(KEY, 2);
    expect(client.mock.calls.every((call) => (call as unknown[])[1] === undefined)).toBe(true);
    expect(onError).toHaveBeenCalled();
  });

  it("forgets everything when the account or workspace changes", async () => {
    const { state } = setup({ value: "mine", version: 1 });
    state.ensure(KEY);
    await flush();
    state.reset();
    expect(state.read(KEY)).toBeNull();
  });
});
