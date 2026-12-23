import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { PLANS_KEY, SEED_PLANS } from "@/lib/plans";

vi.mock("@/lib/session", () => ({ useSession: () => ({ session: { user: { name: "Alex Chen" } } }) }));

const { SubscriptionPage } = await import("@/features/billing/subscription-page");

const card = (name: string) => screen.getByRole("heading", { name }).closest("li") as HTMLElement;

beforeEach(() => window.localStorage.clear());

describe("subscription page", () => {
  it("marks Free as current and never offers an undecided plan for sale", () => {
    const undecided = SEED_PLANS.map((p) => (p.id === "plan-demo" ? p : { ...p, priceMonthly: null, status: "draft" }));
    window.localStorage.setItem(PLANS_KEY, JSON.stringify(undecided));
    render(<SubscriptionPage />);
    expect(within(card("Free")).getByText("Current plan")).toBeTruthy();
    for (const name of ["Pro", "Team"]) {
      expect(within(card(name)).getByText("Price to be announced")).toBeTruthy();
      expect(within(card(name)).getByRole("button", { name: "Coming soon" }).hasAttribute("disabled")).toBe(true);
    }
  });

  it("shows what an admin saved in Admin › Plans", () => {
    const plans = SEED_PLANS.map((p) =>
      p.id === "plan-pro" ? { ...p, priceMonthly: 12, pagesPerMonth: 5000, features: ["Priority queue"] } : p,
    );
    window.localStorage.setItem(PLANS_KEY, JSON.stringify(plans));
    render(<SubscriptionPage />);
    expect(within(card("Pro")).getByText("$12")).toBeTruthy();
    expect(within(card("Pro")).getByText("Priority queue")).toBeTruthy();
    expect(screen.getByRole("cell", { name: "5,000" })).toBeTruthy();
  });
});
