import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { getApi } from "@/lib/api/api-client";
import { resetDemoData } from "@/lib/mock/db";
import { WorkspaceRoles } from "@/features/admin/workspace-roles";

beforeEach(async () => {
  window.localStorage.clear();
  resetDemoData();
  await getApi().auth.login({ email: "admin@smartocr.local", password: "password123" });
  render(<WorkspaceRoles />);
});

describe("workspace roles", () => {
  it("shows system roles read-only", async () => {
    fireEvent.click(await screen.findByRole("button", { name: "View Owner permissions" }));
    expect(await screen.findByText("Owner permissions")).toBeTruthy();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByRole("button", { name: "Save changes" })).toBeNull();
  });

  it("saves a custom role and updates its row", async () => {
    expect(await screen.findByText("7 permissions in 3 areas")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Edit Finance permissions" }));

    const save = await screen.findByRole<HTMLButtonElement>("button", { name: "Save changes" });
    expect(save.disabled).toBe(true);
    fireEvent.click(screen.getByRole("checkbox", { name: "Delete on Folder" }));
    await waitFor(() => expect(save.disabled).toBe(false));
    fireEvent.click(save);

    expect(await screen.findByText("8 permissions in 3 areas")).toBeTruthy();
    const finance = (await getApi().admin.listRoles()).find((r) => r.name === "Finance");
    expect(finance?.permissions.find((p) => p.doctype === "Folder")?.actions).toContain("delete");
  });
});
