import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AffiliateHub } from "../affiliate-hub";
import { apiRequest } from "@/lib/api";

vi.mock("@/lib/api", () => ({ apiRequest: vi.fn() }));
// The chart measures its own width; jsdom has no ResizeObserver.
globalThis.ResizeObserver ??= class { observe() {} disconnect() {} };
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const reply = (body, ok = true) => apiRequest.mockResolvedValue({ ok, json: async () => body });
const day = (date, earned) => ({ date, earned, referrals: 1, still_paying: 1, monthly: 29.1 });

describe("AffiliateHub", () => {
  beforeEach(() => apiRequest.mockReset());

  it("shows the link, figures and plans of an affiliate", async () => {
    reply({
      affiliate: true, username: "jules", rate: 30, earned: 29.1, referrals: 1, still_paying: 1, monthly: 29.1,
      plans: [{ plan_id: "p1", name: "Starter" }], by_plan: { p1: { referrals: 1, still_paying: 1, earned: 29.1 } },
      history: [day("2026-12-05", 0), day("2026-12-06", 29.1)],
    });
    render(<AffiliateHub />);

    expect(await screen.findByText(/register\?ref=jules/)).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "Starter" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Referrals/ }));
    expect(screen.getByRole("button", { name: /Referrals/ })).toHaveAttribute("aria-pressed", "true");
  });

  it("tells someone who was not invited", async () => {
    reply({ affiliate: false });
    render(<AffiliateHub />);
    expect(await screen.findByText("You’re not an affiliate yet")).toBeInTheDocument();
  });

  it("offers a retry when the figures don't load", async () => {
    reply({}, false);
    render(<AffiliateHub />);
    expect(await screen.findByRole("button", { name: "Try again" })).toBeInTheDocument();
  });
});
