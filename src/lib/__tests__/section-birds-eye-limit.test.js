import { describe, it, expect } from "vitest";
import { buyerClientRows, cplBands, cplLimit, cplLimitOf, limitSourceLine } from "../section-birds-eye";

describe("cplLimit (QA round 2, D3)", () => {
  it("uses the server-resolved target, own or derived", () => {
    expect(cplLimit({ targets: { cpl: 50 }, cpl_target: { target: 4.71, trusted: false, implausible: false } })).toBe(4.71);
    expect(cplLimit({ cpl_target: { target: 12, trusted: true, implausible: false } })).toBe(12);
  });
  it("ignores a missing resolved target, never the stored default", () => {
    // An implausible target with no word on where it came from (an old payload) is still no limit.
    expect(cplLimit({ targets: { cpl: 50 }, cpl_target: { target: 50, implausible: true } })).toBeNull();
    expect(cplLimit({ targets: { cpl: 50 }, cpl_target: { target: null } })).toBeNull();
  });
  it("falls back to the stored value from an older server", () => {
    expect(cplLimit({ targets: { cpl: 8 } })).toBe(8);
  });
  it("counts a derived target even when the stored default it replaces is implausible (QA round 3, F3)", () => {
    // What /api/client-groups sends for 31 of Hadley's active clients.
    const g = { targets: { cpl: 50 }, cpl_target: { target: 5.88, source: "agency_default", source_used: "derived", trusted: false, implausible: true, stored_target: 50 } };
    expect(cplLimitOf(g)).toEqual({ value: 5.88, source: "derived" });
    expect(cplLimitOf({ cpl_target: { target: 12, source: "own", source_used: "own", trusted: true } })).toEqual({ value: 12, source: "own" });
    expect(cplLimitOf({ cpl_target: { target: null, source: "agency_default", source_used: "none" } })).toBeNull();
    // Without source_used: an untrusted agency-default resolution is the derived band.
    expect(cplLimitOf({ cpl_target: { target: 7, source: "agency_default", trusted: false, implausible: true } })).toEqual({ value: 7, source: "derived" });
  });
  it("drops 'No limit set' to the clients with no target at all, and says where limits came from", () => {
    const group = (id, cpl_target) => ({ id, name: id, client_status: "Active", targets: { cpl: 50 }, cpl_target, facebook: { metrics: { insights: { spend: 60, results: 10 } } } });
    const rows = buyerClientRows([
      group("a", { target: 5, source: "agency_default", source_used: "derived", implausible: true }),
      group("b", { target: 8, source: "own", source_used: "own", trusted: true }),
      group("c", { target: null, source: "agency_default", source_used: "none" }),
    ]);
    expect(Object.fromEntries(cplBands(rows).map((b) => [b.key, b.count]))).toEqual({ under: 1, over: 1, nolimit: 1, none: 0 });
    expect(limitSourceLine(rows)).toBe("Limits: 1 client target · 1 from the client’s own history (top of its usual cost per lead, last 30 days)");
    expect(limitSourceLine([])).toBeNull();
  });
});
