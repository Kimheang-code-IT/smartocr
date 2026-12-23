import { beforeEach, describe, expect, it, vi } from "vitest";

import { clearApiCache, createCachedApi } from "@/lib/api/cached-api";
import type { Api } from "@/lib/api/contracts";
import { bumpVersion } from "@/lib/api/data-version";

function setup() {
  const listUsers = vi.fn(async () => ["a"]);
  const getJob = vi.fn(async () => ({ status: "processing" }));
  const createUser = vi.fn(async () => "b");
  const getSession = vi.fn(async () => null);
  const load = vi.fn(
    async () => ({ admin: { listUsers, createUser }, ocr: { getJob }, auth: { getSession } }) as unknown as Api,
  );
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- a small stand-in, not the full contract
  const api = createCachedApi("http", load) as any;
  return { api, load, listUsers, getJob, createUser, getSession };
}

beforeEach(() => clearApiCache());

describe("API request cache", () => {
  it("sends one request for the same read, and a separate one for other arguments", async () => {
    const { api, listUsers, load } = setup();
    await Promise.all([api.admin.listUsers(), api.admin.listUsers()]);
    await api.admin.listUsers();
    expect(listUsers).toHaveBeenCalledTimes(1);
    await api.admin.listUsers({ page: 2 });
    expect(listUsers).toHaveBeenCalledTimes(2);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("asks again after a change, a refresh or a sign-in change", async () => {
    const { api, listUsers } = setup();
    await api.admin.listUsers();
    await api.admin.createUser({});
    await api.admin.listUsers();
    expect(listUsers).toHaveBeenCalledTimes(2);
    bumpVersion();
    await api.admin.listUsers();
    expect(listUsers).toHaveBeenCalledTimes(3);
    clearApiCache();
    await api.admin.listUsers();
    expect(listUsers).toHaveBeenCalledTimes(4);
  });

  it("does not remember errors", async () => {
    const { api, listUsers } = setup();
    listUsers.mockRejectedValueOnce(new Error("offline"));
    await expect(api.admin.listUsers()).rejects.toThrow("offline");
    await expect(api.admin.listUsers()).resolves.toEqual(["a"]);
  });

  it("never caches the session or job progress", async () => {
    const { api, getJob, getSession } = setup();
    await api.ocr.getJob("1");
    await api.ocr.getJob("1");
    await api.auth.getSession();
    await api.auth.getSession();
    expect(getJob).toHaveBeenCalledTimes(2);
    expect(getSession).toHaveBeenCalledTimes(2);
  });
});
