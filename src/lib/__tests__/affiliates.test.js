import { describe, expect, it } from "vitest";
import { briefing, money, referralLink, toCsv } from "../affiliates";
import { isOpenDuringSetup } from "../constants";

describe("affiliate helpers", () => {
  it("builds the sign-up link that capture reads", () => {
    expect(referralLink("jules", "https://app.birdy.ai")).toBe("https://app.birdy.ai/register?ref=jules");
  });

  it("writes money to the cent", () => {
    expect(money(1248)).toBe("$1,248.00");
  });

  it("says what is true for a new affiliate and for a paying one", () => {
    expect(briefing({ referrals: 0 })).toMatch(/No sales yet/);
    expect(briefing({ referrals: 1, still_paying: 1, monthly: 29.1 })).toBe("The agency you referred is still paying, $29.10 a month to you.");
    expect(briefing({ referrals: 3, still_paying: 2, monthly: 58.2 })).toBe("2 of the 3 agencies you referred are still paying, $58.20 a month to you.");
  });

  it("exports a spreadsheet that cannot run formulas", () => {
    const csv = toCsv([{ username: "=cmd", email: 'a"b@x.com', referrals: 1, still_paying: 1, earned: 29.1, monthly: 29.1, revenue: 97 }]);
    expect(csv.split("\n")[1]).toBe('"\'=cmd","a""b@x.com","1","1","29.1","29.1","97"');
  });
});

describe("an affiliate without a plan", () => {
  it("can open the hub while held in setup, and nothing else", () => {
    expect(isOpenDuringSetup("/affiliate")).toBe(true);
    expect(isOpenDuringSetup("/welcome")).toBe(true);
    expect(isOpenDuringSetup("/clients")).toBe(false);
  });
});
