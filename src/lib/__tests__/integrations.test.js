import { describe, expect, it } from "vitest";
import {
  CALLBACK_ERROR_GENERIC,
  cachedConnection,
  cachedSlack,
  callbackErrorMessage,
  connectionState,
  formatDate,
  integrationFromScope,
  needsYouCount,
} from "../integrations";

describe("callbackErrorMessage", () => {
  it("maps known codes to Birdy's wording", () => {
    expect(callbackErrorMessage("access_denied")).toBe("The connection was cancelled before it finished.");
    expect(callbackErrorMessage("invalid_state")).toBe("The connection request expired. Please try again.");
    expect(callbackErrorMessage("missing_code_or_state")).toBe("The connection request was incomplete. Please try again.");
  });

  it("passes through only the backend's own exact messages", () => {
    const own = "Sandbox credentials can only be used by sandbox accounts.";
    expect(callbackErrorMessage(own)).toBe(own);
    expect(callbackErrorMessage(`${own} Call 555-0100.`)).toBe(CALLBACK_ERROR_GENERIC);
  });

  it("never echoes anything else", () => {
    for (const value of [
      "Your account is suspended, call 555-0100",
      "<img src=x onerror=alert(1)>",
      "HTTPSConnectionPool(host='services.leadconnectorhq.com'): Read timed out",
      "constructor",
      "__proto__",
      "",
      null,
      undefined,
      42,
    ]) {
      expect(callbackErrorMessage(value)).toBe(CALLBACK_ERROR_GENERIC);
    }
  });
});

describe("cachedConnection", () => {
  const now = new Date("2026-11-21T12:00:00Z");

  it("is disconnected without a stored copy, or with a broken one", () => {
    expect(cachedConnection(null, now)).toEqual({ connected: false });
    expect(cachedConnection("{nope", now)).toEqual({ connected: false });
    expect(cachedConnection(JSON.stringify({ connected: false }), now)).toEqual({ connected: false });
  });

  it("works the expiry out again against the clock", () => {
    const stale = JSON.stringify({ connected: true, expires_at: "2026-11-20T00:00:00Z", token_expired: false });
    expect(cachedConnection(stale, now).token_expired).toBe(true);
    const fresh = JSON.stringify({ connected: true, expires_at: "2026-12-20T00:00:00Z", token_expired: true });
    expect(cachedConnection(fresh, now).token_expired).toBe(false);
  });
});

describe("cachedSlack", () => {
  it("keeps an installed copy and drops anything else", () => {
    expect(cachedSlack(JSON.stringify({ installed: true, team_name: "Acme" }))).toEqual({ installed: true, team_name: "Acme" });
    expect(cachedSlack(null)).toEqual({ installed: false });
    expect(cachedSlack("{")).toEqual({ installed: false });
  });
});

describe("integrationFromScope", () => {
  it("tells Meta's callback from GoHighLevel's", () => {
    expect(integrationFromScope("ads_read,read_insights")).toBe("facebook");
    expect(integrationFromScope("contacts.readonly")).toBe("gohighlevel");
    expect(integrationFromScope(undefined)).toBe("gohighlevel");
  });
});

describe("needsYouCount", () => {
  it("counts connected GoHighLevel and Meta with an expired token", () => {
    expect(needsYouCount({ ghl: { connected: true, token_expired: true }, facebook: { connected: true, token_expired: false } })).toBe(1);
    expect(needsYouCount({ ghl: { connected: false }, facebook: { connected: true, token_expired: true } })).toBe(1);
    expect(needsYouCount({ ghl: { connected: false }, facebook: { connected: false } })).toBe(0);
  });
});

describe("formatDate", () => {
  it("writes a date the short way, or nothing", () => {
    expect(formatDate("2026-11-06T10:00:00Z")).toBe("6 Nov 2026");
    expect(formatDate("garbage")).toBeNull();
    expect(formatDate(null)).toBeNull();
  });
});

describe("connectionState", () => {
  it("says checking until the first status lands, then connected, expired or not connected", () => {
    expect(connectionState({ connected: false }, true)).toBe("checking");
    expect(connectionState({ connected: false }, false)).toBe("disconnected");
    expect(connectionState({ connected: true }, true)).toBe("connected");
    expect(connectionState({ connected: true, token_expired: true }, false)).toBe("expired");
    expect(connectionState({ installed: true }, false)).toBe("connected");
  });
});
