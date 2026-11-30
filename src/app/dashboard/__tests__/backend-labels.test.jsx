import { useState } from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import { PortfolioDashboard } from "../portfolio-dashboard";
import { DashboardControlsProvider } from "@/components/dashboard-controls";

vi.mock("@/lib/api", () => ({ apiRequest: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard", useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/useClientGroupsWithSeries", () => ({ useClientGroupsWithSeries: vi.fn() }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock("@/lib/pd-fonts", () => ({ pdFontClass: "" }));

import { apiRequest } from "@/lib/api";
import { useClientGroupsWithSeries } from "@/lib/useClientGroupsWithSeries";

// QA round 5, F1/F3 on Agency Ops' /dashboard: the lead total says which leads it counts (B5's `leads_source`), and the
// call insights say which clients they cover in the backend's counts (B1), never in a count of the groups on the page.

const GROUPS = [{
  id: "a", name: "Aura", client_status: "Active", call_log_provider: "hotprospector",
  facebook: { currency: "GBP", metrics: { insights: { spend: 400, results: 200 } }, daily_spend: [] },
  gohighlevel: { metrics: { opportunity_stats: { won: 16 } } },
  hotprospector: { call_stats: { total_calls: 200, answered_calls: 110, leads_with_calls: 90, total_leads: 150 } },
}];

function mockEndpoints() {
  apiRequest.mockImplementation((url) => {
    if (url.startsWith("/api/dashboard/summary")) return Promise.resolve({ ok: true, json: async () => ({ suggestions: [], wins: [], activity: [] }) });
    if (url.startsWith("/api/facebook-leads/series")) return Promise.resolve({ ok: true, json: async () => ({ series: [] }) });
    if (url.startsWith("/api/hotprospector/call-center")) return Promise.resolve({ ok: true, json: async () => ({ data: [] }) });
    return Promise.resolve({ ok: true, json: async () => ({ client_groups: [] }) });
  });
}

async function renderWith(meta) {
  useClientGroupsWithSeries.mockImplementation((initial) => {
    const [datePreset, setDatePreset] = useState(initial);
    return { clientGroups: GROUPS, meta, loading: false, error: null, datePreset, setDatePreset };
  });
  render(<DashboardControlsProvider><PortfolioDashboard /></DashboardControlsProvider>);
  await waitFor(() => expect(screen.getByText("Total ad spend")).toBeInTheDocument());
}

const insights = () => screen.getByRole("heading", { name: "Call insights" }).closest("section");

beforeEach(() => {
  vi.clearAllMocks();
  mockEndpoints();
});

describe("Agency Ops' dashboard, backend labels and counts", () => {
  it("labels the lead total 'Leads collected' and shows the backend's figure when it comes from GoHighLevel", async () => {
    await renderWith({ leads_source: "ghl_collected", leads_total: 783 });
    expect(screen.getAllByText("Leads collected").length).toBeGreaterThan(0);
    expect(screen.queryByText("Total leads")).not.toBeInTheDocument();
    expect(screen.getAllByText("783").length).toBeGreaterThan(0);
  });

  it("labels it 'Meta leads' when the backend says so", async () => {
    await renderWith({ leads_source: "meta" });
    expect(screen.getAllByText("Meta leads").length).toBeGreaterThan(0);
  });

  it("keeps 'Total leads' when the backend sends no source", async () => {
    await renderWith(null);
    expect(screen.getAllByText("Total leads").length).toBeGreaterThan(0);
  });

  it("says which clients the call insights cover, in the backend's counts", async () => {
    await renderWith({ clients_with_call_centre: 20, clients_with_calls: 19, clients_no_call_centre: 13 });
    expect(within(insights()).getByText("Across 20 active clients with a call centre, 19 with calls")).toBeInTheDocument();
  });

  it("keeps the old note when the backend sends no counts", async () => {
    await renderWith(null);
    expect(within(insights()).getByText("Across all client call centres")).toBeInTheDocument();
  });
});
