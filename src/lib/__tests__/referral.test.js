import { describe, it, expect } from "vitest";
import { codeFromSearch, captureReferral, getReferral, REFERRAL_KEY, REFERRAL_DAYS } from "../referral";

function memory() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
}
const DAY = 24 * 60 * 60 * 1000;

describe("codeFromSearch", () => {
  it("reads ref and Whop's a parameter", () => {
    expect(codeFromSearch("?ref=terseallergy")).toBe("terseallergy");
    expect(codeFromSearch("?a=terse_allergy-2")).toBe("terse_allergy-2");
  });
  it("prefers ref over a", () => {
    expect(codeFromSearch("?a=one&ref=two")).toBe("two");
  });
  it("rejects missing and malformed codes", () => {
    expect(codeFromSearch("")).toBeNull();
    expect(codeFromSearch("?ref=")).toBeNull();
    expect(codeFromSearch("?ref=<script>")).toBeNull();
    expect(codeFromSearch(`?ref=${"x".repeat(65)}`)).toBeNull();
  });
});

describe("captureReferral / getReferral", () => {
  it("keeps a code for 30 days", () => {
    const s = memory();
    expect(captureReferral("?ref=abc", 1000, s)).toBe("abc");
    expect(getReferral(1000 + (REFERRAL_DAYS - 1) * DAY, s)).toBe("abc");
    expect(getReferral(1000 + REFERRAL_DAYS * DAY + 1, s)).toBeNull();
    expect(s.getItem(REFERRAL_KEY)).toBeNull();
  });
  it("lets the latest link win", () => {
    const s = memory();
    captureReferral("?ref=first", 1000, s);
    captureReferral("?ref=second", 2000, s);
    expect(getReferral(3000, s)).toBe("second");
  });
  it("keeps the old code when the address carries none", () => {
    const s = memory();
    captureReferral("?ref=abc", 1000, s);
    expect(captureReferral("?utm=x", 2000, s)).toBeNull();
    expect(getReferral(3000, s)).toBe("abc");
  });
  it("tolerates corrupt storage and no storage", () => {
    const s = memory();
    s.setItem(REFERRAL_KEY, "{not json");
    expect(getReferral(1, s)).toBeNull();
    expect(getReferral(1, null)).toBeNull();
    expect(captureReferral("?ref=abc", 1, null)).toBeNull();
  });
});
