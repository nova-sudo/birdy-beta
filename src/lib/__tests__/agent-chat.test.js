import { describe, expect, it } from "vitest"
import { groupConversations, groupLabel, scopeLine, whenLabel } from "../agent-chat"

const NOW = new Date(2026, 10, 19, 15, 0)
const at = (daysAgo, hour = 9, minute = 30) => new Date(2026, 10, 19 - daysAgo, hour, minute).toISOString()

describe("grouping saved conversations", () => {
  it("puts each in Today, Yesterday, This week or Earlier", () => {
    expect([at(0), at(1), at(4), at(20), null, "not a date"].map((d) => groupLabel(d, NOW))).toEqual(["Today", "Yesterday", "This week", "Earlier", "Earlier", "Earlier"])
  })

  it("keeps the groups in order and leaves out empty ones", () => {
    const groups = groupConversations([{ session_id: "a", updated_at: at(20) }, { session_id: "b", updated_at: at(0) }, { session_id: "c", updated_at: at(0, 8) }], NOW)
    expect(groups.map((g) => [g.label, g.items.map((c) => c.session_id)])).toEqual([["Today", ["b", "c"]], ["Earlier", ["a"]]])
    expect(groupConversations(undefined, NOW)).toEqual([])
  })
})

describe("a conversation's second line", () => {
  it("gives the time for recent ones and the date for older ones", () => {
    expect(whenLabel(at(0, 8, 30), NOW)).toBe("8:30 AM")
    expect(whenLabel(at(1, 12, 56), NOW)).toBe("12:56 PM")
    expect(whenLabel(at(4), NOW)).toBe("15 Nov")
    expect(whenLabel(null, NOW)).toBe("")
  })

  it("says who it is about", () => {
    expect(scopeLine({ scope: "client", client_name: "Beaulea Clinic", updated_at: at(1, 12, 56) }, NOW)).toBe("Beaulea Clinic · 12:56 PM")
    expect(scopeLine({ scope: "global", updated_at: at(0, 8, 30) }, NOW)).toBe("All clients · 8:30 AM")
  })
})

describe("matchConversations", async () => {
  const { matchConversations, chatCount } = await import("@/lib/agent-chat")
  const rows = [{ title: "Palm beach bookings" }, { title: "Top clients" }]
  it("matches titles here when the server sent no snippets", () => {
    expect(matchConversations(rows, "palm")).toEqual([{ title: "Palm beach bookings", snippet: null }])
  })
  it("keeps the server's matches and drops a snippet the title already shows", () => {
    const served = [{ title: "Palm beach bookings", snippet: "palm here too" }, { title: "Top clients", snippet: "…Palm Peach…" }]
    expect(matchConversations(served, "Palm").map((r) => r.snippet)).toEqual([null, "…Palm Peach…"])
  })
  it("counts chats", () => {
    expect(chatCount(1)).toBe("1 chat")
    expect(chatCount(4)).toBe("4 chats")
  })
})

describe("leadToMatch", () => {
  it("starts a long snippet just before the match so a truncated row still shows it", async () => {
    const { leadToMatch } = await import("../agent-chat.js");
    const out = leadToMatch("| Sculpt Clinic | 513.41 | 162 | 3.17 | | Palm Peach Body Sculpt | 513.15 |", "palm");
    expect(out.startsWith("…")).toBe(true);
    expect(out.toLowerCase().indexOf("palm")).toBeLessThan(20);
    expect(leadToMatch("Palm Peach first", "palm")).toBe("Palm Peach first");
  });
});
