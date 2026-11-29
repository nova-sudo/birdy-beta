import { describe, it, expect } from "vitest";
import { cplLimit } from "../section-birds-eye";

describe("cplLimit (QA round 2, D3)", () => {
  it("uses the server-resolved target, own or derived", () => {
    expect(cplLimit({ targets: { cpl: 50 }, cpl_target: { target: 4.71, trusted: false, implausible: false } })).toBe(4.71);
    expect(cplLimit({ cpl_target: { target: 12, trusted: true, implausible: false } })).toBe(12);
  });
  it("ignores an implausible or missing resolved target, never the stored default", () => {
    expect(cplLimit({ targets: { cpl: 50 }, cpl_target: { target: 50, trusted: true, implausible: true } })).toBeNull();
    expect(cplLimit({ targets: { cpl: 50 }, cpl_target: { target: null } })).toBeNull();
  });
  it("falls back to the stored value from an older server", () => {
    expect(cplLimit({ targets: { cpl: 8 } })).toBe(8);
  });
});
