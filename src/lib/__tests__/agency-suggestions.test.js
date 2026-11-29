import { describe, expect, it } from "vitest"
import { actionLabel, forClient, shapeSummary, stakeOf, suggestionsHeading } from "../agency-suggestions"

const SUMMARY = {
  suggestions: [
    { id: "1", severity: "MEDIUM", client: "Fallon Physique", title: "Refresh the creative", description: "Frequency 4.1" },
    { id: "2", severity: "high", client: "Aura", title: "Pause Body Sculpting", why: "CPL 2.1x its limit", agent_id: "ag1" },
    { id: "3", client: "Aura", title: "No severity given" },
    { id: "4", severity: "LOW", client: "Cloud Nine Beauty", title: "Raise the budget" },
  ],
  activity: [
    { id: "a1", title: "Synced Meta", client: "All clients", actor: "birdy", time: "12 min ago", kind: "sync" },
    { id: "a2", title: "Analysed 33 clients", actor: "birdy", kind: "analysis_pass" },
    { id: "a3", action: "Turned on an ad", client: "Aura", actor: "user", time: "Yesterday", kind: "ad_enabled" },
    { id: "a4", title: "Raise the budget", client: "Aura", actor: "user", time: "2 days ago", kind: "suggestion_dismissed" },
    { id: "a5", title: "New suggestion", actor: "birdy", kind: "suggestion_created" },
  ],
}

describe("shapeSummary", () => {
  it("lists suggestions most impact first, keeping the served order within a level", () => {
    const { suggestions } = shapeSummary(SUMMARY)
    expect(suggestions.map((s) => [s.id, s.tone])).toEqual([["2", "danger"], ["1", "warning"], ["3", "warning"], ["4", "accent"]])
    expect(suggestions[0]).toMatchObject({ why: "CPL 2.1x its limit", agentId: "ag1", client: "Aura" })
  })

  it("puts the most spend at stake first, whatever the percent in its title", () => {
    const { suggestions } = shapeSummary({ suggestions: [
      { id: "a", severity: "HIGH", title: "CPL +153%", stats: [{ label: "CPL now", value: "£9.00" }, { label: "Spent now", value: "£1,240" }] },
      { id: "b", severity: "HIGH", title: "CPL +49%", stats: [{ label: "Spent (7d)", value: "£80" }] },
      { id: "c", severity: "CRITICAL", title: "No stake named" },
      { id: "d", severity: "LOW", title: "Turn back on “Old ad”", rule_kind: "revive_winner", stats: [{ label: "Spent", value: "$3,000" }] },
    ] })
    expect(suggestions.map((s) => s.id)).toEqual(["d", "a", "b", "c"])
    expect(suggestions[0]).toMatchObject({ stake: 3000, action: "Turn it back on", hasAction: true })
  })

  it("keeps what was done and what was dismissed in the history, and says which", () => {
    expect(shapeSummary(SUMMARY).history).toEqual([
      { id: "a1", what: "Synced Meta", client: "All clients", mode: "Auto-run", when: "12 min ago" },
      { id: "a3", what: "Turned on an ad", client: "Aura", mode: "Approved", when: "Yesterday" },
      { id: "a4", what: "Raise the budget", client: "Aura", mode: "Dismissed", when: "2 days ago" },
    ])
  })

  it("is empty before anything has loaded", () => {
    expect(shapeSummary(undefined)).toEqual({ suggestions: [], history: [] })
  })
})

describe("inside a client", () => {
  it("keeps that client's rows only, whatever the name's case", () => {
    const { suggestions } = shapeSummary(SUMMARY)
    expect(forClient(suggestions, "aura ").map((s) => s.id)).toEqual(["2", "3"])
    expect(forClient(suggestions, undefined)).toHaveLength(4)
  })
})

describe("suggestionsHeading", () => {
  it("counts them and says where", () => {
    expect(suggestionsHeading(5)).toBe("5 suggestions across your agency")
    expect(suggestionsHeading(1, "Aura")).toBe("1 suggestion for Aura")
    expect(suggestionsHeading(0)).toBe("All looking good")
    expect(suggestionsHeading(0, "Aura")).toBe("No suggestions for Aura")
  })
})

describe("suggestion actions", () => {
  it("names what the button does", () => {
    expect(actionLabel({ ruleKind: "pause_over_target", title: "Ad over target" })).toBe("Pause the ads")
    expect(actionLabel({ title: "Pause underperforming ad — Spring" })).toBe("Pause the ad")
    expect(actionLabel({ title: "CT-12 won — run it in more accounts" })).toBe("Run it in more accounts")
    expect(actionLabel({ title: "Raise the budget" })).toBe("Do it for me")
    expect(actionLabel({ ruleKind: "flag_no_spend", title: "“X” spent £0", hasAction: false })).toBe("Got it")
  })

  it("reads the spend at stake from the stats", () => {
    expect(stakeOf([{ label: "Spent (7d)", value: "£1,204" }, { label: "Prior 14d spend", value: "£2,000" }])).toBe(2000)
    expect(stakeOf([{ label: "CPL", value: "£9" }])).toBeNull()
    expect(stakeOf(undefined)).toBeNull()
  })
})
