import { describe, it, expect, vi, beforeEach } from "vitest"
import { render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import "@/components/by/__tests__/jsdom"
import { AgencyChat } from "../chat/agency-chat"

const push = vi.fn()
const route = { search: "" }
const apiRequest = vi.fn()
const chatStore = { state: null }
const sendChatMessage = vi.fn()
const resetChat = vi.fn(() => { chatStore.state = { messages: [], loading: false, sessionId: null, submittedUIs: [] } })
const hydrateChat = vi.fn((key, { sessionId, messages }) => { chatStore.state = { messages, loading: false, sessionId, submittedUIs: [] } })
const syncProposals = vi.fn()

vi.mock("@/components/agency/use-suggestions", () => ({ useSuggestionCount: () => 5 }))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }), usePathname: () => "/dashboard/chat", useSearchParams: () => new URLSearchParams(route.search) }))
vi.mock("@/lib/api", () => ({ apiRequest: (...a) => apiRequest(...a) }))
vi.mock("@/lib/chat-store", () => ({
  useChat: () => chatStore.state, sendChatMessage: (...a) => sendChatMessage(...a), markUISubmitted: vi.fn(),
  resetChat: (...a) => resetChat(...a), hydrateChat: (...a) => hydrateChat(...a), syncProposals: (...a) => syncProposals(...a),
}))
vi.mock("@/hooks/useAiCredentials", () => ({ useAiCredentials: () => ({ configured: true, loading: false, refresh: vi.fn(), markUnconfigured: vi.fn() }) }))
vi.mock("@/hooks/useCredits", () => ({ useCredits: () => ({ blocked: false, refresh: vi.fn() }) }))
vi.mock("@/lib/useClientGroups", () => ({ useClientGroups: () => ({ clientGroups: [{ id: "a", name: "Aura", client_status: "Active", health: "Critical" }] }) }))
vi.mock("@/components/shell/account-menu", () => ({ useStoredUser: () => ({ name: "Hadley Stone" }) }))
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }))

const ok = (body) => Promise.resolve({ ok: true, json: () => Promise.resolve(body) })
const LIST = [
  { session_id: "s1", title: "Which call centre is furthest behind?", scope: "client", client_name: "Beaulea Clinic", client_group_id: "b", updated_at: new Date().toISOString() },
  { session_id: "s2", title: "Best creatives this month", scope: "global", updated_at: new Date(Date.now() - 40 * 864e5).toISOString() },
]

beforeEach(() => {
  vi.clearAllMocks()
  route.search = ""
  chatStore.state = { messages: [], loading: false, sessionId: null, submittedUIs: [] }
  apiRequest.mockImplementation((url, opts) => {
    if (opts?.method === "DELETE") return ok({})
    if (url === "/api/chat/conversations") return ok({ conversations: LIST })
    return ok({ messages: [{ role: "user", content: "Which call centre is furthest behind?" }, { role: "assistant", content: "Beaulea Clinic." }] })
  })
})

describe("Birdy chat", () => {
  it("opens on a new chat with a greeting, starters and the saved conversations in groups", async () => {
    render(<AgencyChat />)
    expect(screen.getByRole("tab", { name: "Chat" })).toHaveAttribute("aria-selected", "true")
    expect(screen.getByRole("heading", { level: 3, name: /^Good (morning|afternoon|evening), Hadley\.$|^Hello, Hadley\.$/ })).toBeInTheDocument()
    const list = screen.getByRole("navigation", { name: "Conversations" })
    expect(await within(list).findByRole("region", { name: "Today" })).toHaveTextContent("Which call centre is furthest behind?")
    expect(within(list).getByRole("region", { name: "Earlier" })).toHaveTextContent("Best creatives this month")
    expect(within(list).getByText(/^Beaulea Clinic · /)).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Summarise the week" }))
    expect(sendChatMessage).toHaveBeenCalledTimes(1)
  })

  it("sends what is typed, about the whole agency", async () => {
    render(<AgencyChat />)
    await userEvent.type(screen.getByRole("textbox", { name: "Message Agency Ops" }), "Why did closes drop?{Enter}")
    expect(sendChatMessage).toHaveBeenCalledWith("by_ops_chat_agency", expect.objectContaining({ text: "Why did closes drop?", page: null, clientGroupId: null }), expect.any(Object))
  })

  it("talks to Birdy", async () => {
    render(<AgencyChat />)
    await userEvent.type(screen.getByRole("textbox", { name: "Message Agency Ops" }), "Who needs me?{Enter}")
    expect(sendChatMessage).toHaveBeenCalledWith("by_ops_chat_agency", expect.objectContaining({ agent: "birdy" }), expect.any(Object))
  })

  it("lists Birdy's conversations and older ones that name no agent, never another agent's", async () => {
    apiRequest.mockImplementation(() => ok({ conversations: [
      { ...LIST[1], session_id: "old" },
      { session_id: "b1", title: "Birdy's own", scope: "global", agent: "birdy", updated_at: new Date().toISOString() },
      { session_id: "m1", title: "Marketing Guru's chat", scope: "global", agent: "media_buyer", updated_at: new Date().toISOString() },
    ] }))
    render(<AgencyChat />)
    const list = screen.getByRole("navigation", { name: "Conversations" })
    expect(await within(list).findByText("Birdy's own")).toBeInTheDocument()
    expect(within(list).getByText("Best creatives this month")).toBeInTheDocument()
    expect(within(list).queryByText("Marketing Guru's chat")).not.toBeInTheDocument()
  })

  it("brings a chat kept in this browser up to date with the decisions on its saved conversation", async () => {
    chatStore.state = { messages: [{ role: "user", content: "Hi" }], loading: false, sessionId: "s9", submittedUIs: [] }
    const saved = [{ role: "assistant", content: "x", proposals: [{ id: "p1", status: "approved" }] }]
    apiRequest.mockImplementation((url) => (url === "/api/chat/conversations/s9" ? ok({ messages: saved }) : ok({ conversations: LIST })))
    render(<AgencyChat />)
    await waitFor(() => expect(syncProposals).toHaveBeenCalledWith("by_ops_chat_agency", saved))
    expect(hydrateChat).not.toHaveBeenCalled()
  })

  it("opens a saved conversation and marks it", async () => {
    const view = render(<AgencyChat />)
    await userEvent.click(await screen.findByRole("button", { name: /^Which call centre/ }))
    await waitFor(() => expect(hydrateChat).toHaveBeenCalledWith("by_ops_chat_agency", expect.objectContaining({ sessionId: "s1" })))
    view.rerender(<AgencyChat />)
    expect(screen.getByText("Beaulea Clinic.")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /^Which call centre/ })).toHaveAttribute("aria-current", "true")
  })

  it("opens the conversation named in the address", async () => {
    route.search = "c=s1"
    render(<AgencyChat />)
    await waitFor(() => expect(apiRequest).toHaveBeenCalledWith("/api/chat/conversations/s1"))
  })

  it("deletes a conversation from the list", async () => {
    render(<AgencyChat />)
    await userEvent.click(await screen.findByRole("button", { name: "Delete conversation: Best creatives this month" }))
    expect(apiRequest).toHaveBeenCalledWith("/api/chat/conversations/s2", { method: "DELETE" })
    await waitFor(() => expect(screen.queryByText("Best creatives this month")).not.toBeInTheDocument())
  })

  it("starts over with New chat, and goes back to the Dashboard keeping the client", async () => {
    route.search = "client=a"
    render(<AgencyChat />)
    expect(screen.getByText("Aura", { selector: "b" }).parentElement).toHaveTextContent("Scoped to Aura · At risk")
    resetChat.mockClear()
    await userEvent.click(screen.getByRole("button", { name: "New chat" }))
    expect(resetChat).toHaveBeenCalledWith("by_ops_chat_a")
    await userEvent.click(screen.getByRole("tab", { name: "Bird's Eye" }))
    expect(push).toHaveBeenCalledWith("/dashboard?client=a")
  })

  it("inside a client: its own thread, only its saved conversations, and every question limited to it", async () => {
    route.search = "client=a"
    apiRequest.mockImplementation(() => ok({ conversations: [...LIST, { session_id: "s3", title: "Aura's CPL", scope: "client", client_name: "Aura", client_group_id: "a", updated_at: new Date().toISOString() }] }))
    render(<AgencyChat />)
    const list = screen.getByRole("navigation", { name: "Conversations" })
    expect(await within(list).findByText("Aura's CPL")).toBeInTheDocument()
    expect(within(list).queryByText("Which call centre is furthest behind?")).not.toBeInTheDocument()
    expect(within(list).queryByText("Best creatives this month")).not.toBeInTheDocument()
    await userEvent.type(screen.getByRole("textbox", { name: "Message Agency Ops" }), "How are they doing?{Enter}")
    expect(sendChatMessage).toHaveBeenCalledWith("by_ops_chat_a", expect.objectContaining({ page: "client_detail", clientGroupId: "a", clientName: "Aura" }), expect.any(Object))
  })

  it("says so when the saved conversations cannot be loaded, and retries", async () => {
    apiRequest.mockImplementation(() => Promise.resolve({ ok: false, status: 500 }))
    render(<AgencyChat />)
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn’t load your conversations.")
    apiRequest.mockImplementation(() => ok({ conversations: LIST }))
    await userEvent.click(screen.getByRole("button", { name: "Retry" }))
    expect(await screen.findByText("Best creatives this month")).toBeInTheDocument()
  })
})

describe("searching the chats", () => {
  it("asks the server with q after a pause, marks the words and shows a snippet when only a message matched", async () => {
    apiRequest.mockImplementation((url) => {
      if (url.startsWith("/api/chat/conversations?q=")) return ok({ conversations: [
        { ...LIST[0], session_id: "p1", title: "Palm beach body bookings", snippet: null },
        { ...LIST[1], session_id: "p2", title: "Top performing clients", snippet: "…Palm Peach Body Sculpt £6.75 CPL…" },
      ] })
      return ok({ conversations: LIST })
    })
    render(<AgencyChat />)
    const list = screen.getByRole("navigation", { name: "Conversations" })
    await within(list).findByText("Best creatives this month")
    await userEvent.type(within(list).getByRole("searchbox", { name: "Search chats" }), "palm")
    expect(await within(list).findByRole("status")).toHaveTextContent("2 chats")
    expect(apiRequest).toHaveBeenCalledWith("/api/chat/conversations?q=palm")
    // Only the last typed word went out: the search waits for the typing to pause.
    expect(apiRequest.mock.calls.filter(([u]) => u.includes("?q=")).length).toBe(1)
    const marks = within(list).getAllByText(/^palm$/i, { selector: "mark" })
    expect(marks).toHaveLength(2)
    expect(within(list).getByText(/Peach Body Sculpt/)).toBeInTheDocument()
    // The date groups stay.
    expect(within(list).getByRole("region", { name: "Today" })).toBeInTheDocument()
    // Escape clears the search and brings the whole list back.
    await userEvent.keyboard("{Escape}")
    expect(within(list).getByRole("searchbox", { name: "Search chats" })).toHaveValue("")
    expect(within(list).getByText("Which call centre is furthest behind?")).toBeInTheDocument()
  })

  it("matches titles here when the server does not search yet", async () => {
    render(<AgencyChat />)
    const list = screen.getByRole("navigation", { name: "Conversations" })
    await within(list).findByText("Best creatives this month")
    apiRequest.mockImplementation(() => ok({ conversations: LIST }))
    await userEvent.type(within(list).getByRole("searchbox", { name: "Search chats" }), "creatives")
    expect(await within(list).findByRole("status")).toHaveTextContent("1 chat")
    expect(within(list).queryByText("Which call centre is furthest behind?")).not.toBeInTheDocument()
    await userEvent.clear(within(list).getByRole("searchbox", { name: "Search chats" }))
    await userEvent.type(within(list).getByRole("searchbox", { name: "Search chats" }), "zzz")
    expect(await within(list).findByText("No chats match “zzz”.")).toBeInTheDocument()
  })
})

