import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import "@/components/by/__tests__/jsdom"
import { apiRequest } from "@/lib/api"
import { ReplyProposals } from "../chat/proposal-card"

const calls = { apply: vi.fn(), dismiss: vi.fn() }
vi.mock("@/lib/proposals-api", async (orig) => ({ ...(await orig()), applyProposal: (...a) => calls.apply(...a), dismissProposal: (...a) => calls.dismiss(...a) }))
vi.mock("@/lib/api", () => ({ apiRequest: vi.fn(), API_BASE_URL: "http://api.test" }))
vi.mock("@/lib/section-chats", () => ({ rememberSectionChat: vi.fn() }))
vi.mock("@/components/report-designer/SlackMessagePreview", () => ({
  default: ({ blocks, loading }) => <div data-testid="slack-preview">{loading ? "loading" : `${(blocks ?? []).length} blocks`}</div>,
}))

const TEMPLATE = { blocks: [{ type: "header", text: { type: "plain_text", text: "CPL Alert" } }] }
const TEST = (o) => ({
  id: "t1", kind: "slack_report_test", agent: "media_buyer", proposed_by: "media_buyer", status: "pending", title: "Send a test: CPL Alert",
  sends_to: { channel_id: "C9", channel_name: "birdy-ai-suggestions", default_channel: false },
  payload: { report_id: "r5", template: TEMPLATE, owner: "media_buyer" },
  ...o,
})
const CREATED = (o) => ({
  id: "p7", kind: "slack_report", agent: "sales_coach", proposed_by: "sales_coach", status: "approved", title: "Daily Sales",
  schedule_label: "Every day · 09:00",
  sends_to: { channel_id: "C1", channel_name: "sales-team", default_channel: false },
  payload: { name: "Daily Sales", owner: "sales_coach", template: TEMPLATE },
  ...o,
})
const ok = (body) => ({ ok: true, status: 200, json: async () => body })

/** The preview answers when `release` is called, so a test can look at the card while it loads. */
function previewResponds() {
  let release
  const gate = new Promise((r) => { release = r })
  vi.mocked(apiRequest).mockImplementation(async () => { await gate; return ok({ blocks: [{}, {}], sample: false }) })
  return () => release()
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(apiRequest).mockReset()
})

describe("an agent asks to send a test of a report", () => {
  it("shows the report, its channel and the preview, and keeps Send test off until the preview is in", async () => {
    const release = previewResponds()
    render(<ReplyProposals proposals={[TEST()]} onUpdate={vi.fn()} />)
    const card = screen.getByRole("group", { name: "Proposal: send a test of CPL Alert" })
    expect(card).toHaveTextContent("Marketing Guru wants to send a test")
    expect(card).toHaveTextContent("Waiting for you")
    expect(card).toHaveTextContent("birdy-ai-suggestions")
    expect(screen.getByRole("heading", { name: "CPL Alert" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Send test" })).toBeDisabled()
    expect(screen.getByRole("button", { name: "Not now" })).toBeEnabled()

    release()
    expect(await screen.findByText("2 blocks")).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole("button", { name: "Send test" })).toBeEnabled())
    const [path, init] = vi.mocked(apiRequest).mock.calls[0]
    expect(path).toBe("/api/report-designer/preview")
    expect(JSON.parse(init.body)).toEqual({ template: TEMPLATE, owner: "media_buyer" })
  })

  it("uses the server's blocks when it sent them, without asking for a preview", async () => {
    render(<ReplyProposals proposals={[TEST({ payload: { agent_id: "a1", kind: "weekly" }, preview_blocks: [{}, {}, {}] })]} />)
    expect(await screen.findByText("3 blocks")).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole("button", { name: "Send test" })).toBeEnabled())
    expect(apiRequest).not.toHaveBeenCalled()
  })

  it("sending posts it and says where it went", async () => {
    previewResponds()()
    calls.apply.mockResolvedValue({ ok: true, sent: { channel_id: "C9", channel_name: "birdy-ai-suggestions" }, proposal_id: "t1" })
    const onUpdate = vi.fn()
    const view = render(<ReplyProposals proposals={[TEST()]} onUpdate={onUpdate} />)
    const send = screen.getByRole("button", { name: "Send test" })
    await waitFor(() => expect(send).toBeEnabled())
    await userEvent.click(send)
    expect(calls.apply).toHaveBeenCalledWith("t1")
    expect(onUpdate).toHaveBeenCalledWith("t1", { status: "approved", sent_to: "#birdy-ai-suggestions" })
    view.rerender(<ReplyProposals proposals={[TEST({ status: "approved", sent_to: "#birdy-ai-suggestions" })]} />)
    expect(screen.getByText("Sent to #birdy-ai-suggestions.")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Send test" })).toBeNull()
  })

  it("an approved test from history names the channel the server recorded", () => {
    render(<ReplyProposals proposals={[TEST({ status: "approved", applied: { type: "slack_report_test", channel_name: "ops-room" } })]} />)
    expect(screen.getByText("Sent to #ops-room.")).toBeInTheDocument()
    expect(apiRequest).not.toHaveBeenCalled()
  })

  it("a refused send shows the server's reason and stays open", async () => {
    previewResponds()()
    calls.apply.mockRejectedValue(Object.assign(new Error("x"), { status: 409, detail: { code: "test_failed", message: "Birdy isn't in #birdy-ai-suggestions. Invite it and try again." } }))
    render(<ReplyProposals proposals={[TEST()]} onUpdate={vi.fn()} />)
    const send = screen.getByRole("button", { name: "Send test" })
    await waitFor(() => expect(send).toBeEnabled())
    await userEvent.click(send)
    expect(await screen.findByText("Birdy isn't in #birdy-ai-suggestions. Invite it and try again.")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Send test" })).toBeEnabled()
  })

  it("Not now declines it, and the card says it wasn't sent", async () => {
    previewResponds()()
    calls.dismiss.mockResolvedValue({ ok: true })
    const onUpdate = vi.fn()
    const view = render(<ReplyProposals proposals={[TEST()]} onUpdate={onUpdate} />)
    await userEvent.click(screen.getByRole("button", { name: "Not now" }))
    expect(calls.dismiss).toHaveBeenCalledWith("t1")
    expect(onUpdate).toHaveBeenCalledWith("t1", { status: "dismissed" })
    view.rerender(<ReplyProposals proposals={[TEST({ status: "dismissed" })]} />)
    expect(screen.getByText("Not sent.")).toBeInTheDocument()
    expect(screen.queryByTestId("slack-preview")).toBeNull()
  })
})

describe("a report card the agent proposed again", () => {
  it("says the new card replaces a create card", () => {
    render(<ReplyProposals proposals={[CREATED({ status: "dismissed", superseded_by: "p8" })]} />)
    expect(screen.getByText("Replaced by the card below.")).toBeInTheDocument()
    expect(screen.queryByText("Nothing was changed.")).toBeNull()
  })

  it("says the new card replaces a test card", () => {
    render(<ReplyProposals proposals={[TEST({ status: "dismissed", superseded_by: "t9" })]} />)
    expect(screen.getByText("Replaced by the card below.")).toBeInTheDocument()
    expect(screen.queryByText("Not sent.")).toBeNull()
  })

  it("a test of a scheduled report shows when it sends", () => {
    previewResponds()
    render(<ReplyProposals proposals={[TEST({ schedule_label: "Every day · 09:00" })]} />)
    expect(screen.getByRole("group", { name: "Proposal: send a test of CPL Alert" })).toHaveTextContent("Every day · 09:00")
  })
})

describe("Send a test on a report just created in chat", () => {
  it("posts the report's test and says where it went", async () => {
    vi.mocked(apiRequest).mockResolvedValue(ok({ status: "sent" }))
    render(<ReplyProposals proposals={[CREATED({ report: { id: "r42", owner: "sales_coach" } })]} />)
    await userEvent.click(screen.getByRole("button", { name: "Send a test: Daily Sales" }))
    expect(await screen.findByText("Sent to #sales-team.")).toBeInTheDocument()
    expect(vi.mocked(apiRequest).mock.calls).toEqual([["/api/slack-reports/r42/test", { method: "POST" }]])
    expect(screen.queryByRole("button", { name: /Send a test/ })).toBeNull()
  })

  it("uses the id the server recorded when the reply has no report", async () => {
    vi.mocked(apiRequest).mockResolvedValue(ok({ status: "sent" }))
    render(<ReplyProposals proposals={[CREATED({ applied: { report_id: "r77" } })]} />)
    await userEvent.click(screen.getByRole("button", { name: "Send a test: Daily Sales" }))
    await screen.findByText("Sent to #sales-team.")
    expect(vi.mocked(apiRequest).mock.calls[0][0]).toBe("/api/slack-reports/r77/test")
  })

  it("says why when Slack didn't take it, and offers it again", async () => {
    vi.mocked(apiRequest).mockResolvedValue(ok({ status: "failed", error: "not_in_channel" }))
    render(<ReplyProposals proposals={[CREATED({ report: { id: "r42" } })]} />)
    await userEvent.click(screen.getByRole("button", { name: "Send a test: Daily Sales" }))
    expect(await screen.findByRole("alert")).toHaveTextContent(/^Not sent: /)
    expect(screen.getByRole("button", { name: "Send a test: Daily Sales" })).toBeEnabled()
  })

  it("shows the server's reason when the request fails", async () => {
    vi.mocked(apiRequest).mockResolvedValue({ ok: false, status: 404, json: async () => ({ detail: "Report not found" }) })
    render(<ReplyProposals proposals={[CREATED({ report: { id: "r42" } })]} />)
    await userEvent.click(screen.getByRole("button", { name: "Send a test: Daily Sales" }))
    expect(await screen.findByText("Report not found")).toBeInTheDocument()
  })

  it("isn't offered until the report's id is known", () => {
    render(<ReplyProposals proposals={[CREATED()]} />)
    expect(screen.getByText("Created. Sends every day · 09:00 to #sales-team.")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /Send a test/ })).toBeNull()
  })
})
