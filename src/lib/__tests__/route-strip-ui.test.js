import { describe, it, expect } from "vitest"
import { normalizeRoute } from "../agent-route"
import { OFFERED_A_FORM, stripChatBlocks } from "../chat-ui-parser"

const FORM = ':::ui [{"type":"select","name":"client","label":"Which client?","options":["Aura","Cloud Nine"]}] :::'

describe("raw :::ui blocks never reach the route panel (QA round 3, F8)", () => {
  it("turns a form block into 'Offered a form.' and keeps the words around it", () => {
    expect(stripChatBlocks(`Which client do you mean?\n${FORM}`)).toBe(`Which client do you mean?\n\n${OFFERED_A_FORM}`)
    expect(stripChatBlocks(FORM)).toBe(OFFERED_A_FORM)
    expect(stripChatBlocks('Spend is up. :::chart {"type":"bar","data":[]} ::: More soon.')).toBe("Spend is up.\n\nMore soon.")
    expect(stripChatBlocks("Plain answer")).toBe("Plain answer")
    expect(stripChatBlocks(null)).toBeNull()
  })

  it("strips a broken form block too", () => {
    expect(stripChatBlocks('Pick one :::ui [{"type":"select"')).toBe(`Pick one ${OFFERED_A_FORM}`)
  })

  it("in a delegated step's answer, summary and question", () => {
    const route = normalizeRoute({ status: "done", steps: [
      { id: "s1", agent: "birdy", status: "done" },
      { id: "s2", agent: "coach", status: "done", asked_by: "s1", question: "Which reps?", summary: `Asked which client. ${FORM}`, answer: `Which client?\n${FORM}` },
    ] })
    const step = route.steps[1]
    expect(step.answer).toBe(`Which client?\n\n${OFFERED_A_FORM}`)
    expect(step.summary).toBe(`Asked which client.\n\n${OFFERED_A_FORM}`)
    expect(step.answer).not.toContain(":::")
  })
})
