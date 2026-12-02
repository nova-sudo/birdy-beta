import { describe, expect, it } from "vitest"
import { staleMetaMessage } from "../stale-meta"

describe("staleMetaMessage", () => {
  it("is undefined for a current client", () => {
    expect(staleMetaMessage(null)).toBeUndefined()
  })

  it("names the expired connection and the last sync day", () => {
    const msg = staleMetaMessage({
      reason: "meta_token_expired",
      last_synced: "2026-11-21T07:01:42",
      covers: { start: "2026-11-14", end: "2026-11-20" },
    })
    expect(msg.title).toBe("No Meta data for these dates")
    expect(msg.subtitle).toBe("The Meta connection has expired. Last synced 21 Nov.")
  })

  it("falls back to the covered end date", () => {
    const msg = staleMetaMessage({ reason: "not_refreshed", covers: { end: "2026-11-20" } })
    expect(msg.subtitle).toBe("Meta data stopped refreshing. Last synced 20 Nov.")
  })
})
