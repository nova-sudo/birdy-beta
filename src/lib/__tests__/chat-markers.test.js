import { describe, it, expect } from "vitest"
import { conversationTitle, formState, isHiddenUserMessage, markerOf, userMessageText } from "@/lib/chat-markers"

const approved = '[APPROVED_PROPOSAL] The owner approved this change, proposed by Birdy.\n<<<\n{"title": "Pause Cloud Nine ad set", "kind": "x"}\n>>>'

describe("chat markers", () => {
  it("finds the leading marker", () => {
    expect(markerOf('[UI_RESPONSE] {"a":1}')).toBe("UI_RESPONSE")
    expect(markerOf(approved)).toBe("APPROVED_PROPOSAL")
    expect(markerOf("[FYI] typed by the owner")).toBeNull()
    expect(markerOf(null)).toBeNull()
  })

  it("hides form answers and names approved proposals", () => {
    expect(isHiddenUserMessage({ role: "user", content: '[UI_RESPONSE] {"a":1}' })).toBe(true)
    expect(isHiddenUserMessage({ role: "assistant", content: '[UI_RESPONSE] {"a":1}' })).toBe(false)
    expect(userMessageText(approved)).toBe("Approved: Pause Cloud Nine ad set")
    expect(userMessageText("[APPROVED_PROPOSAL] The owner approved")).toBe("Approved a proposed change")
    expect(userMessageText("hi")).toBe("hi")
  })

  it("takes markers off saved titles", () => {
    expect(conversationTitle("[APPROVED_PROPOSAL] The owner approved this change, propo…")).toBe("Approved a proposed change")
    expect(conversationTitle("[UI_RESPONSE] {\"x\":1}")).toBe("")
    expect(conversationTitle("Why did leads drop?")).toBe("Why did leads drop?")
    expect(conversationTitle(undefined)).toBe("")
  })

  it("tells whether a reply's form was answered, passed by, or is still open", () => {
    const form = { role: "assistant", content: ":::ui\n[]\n:::" }
    const answer = { role: "user", content: '[UI_RESPONSE] {"call_count":"5"}' }
    expect(formState([form], 0)).toBeNull()
    expect(formState([form, answer, { role: "assistant", content: "Analysed 5 calls." }], 0)).toBe("answered")
    expect(formState([form, { role: "user", content: "yes, analyse 5 calls now" }], 0)).toBe("closed")
    expect(formState([{ role: "user", content: "hi" }, form], 1)).toBeNull()
    expect(formState(null, 0)).toBeNull()
  })
})
