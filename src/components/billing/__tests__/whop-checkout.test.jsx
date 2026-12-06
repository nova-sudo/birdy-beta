import { describe, it, expect, vi, beforeEach } from "vitest"
import { act, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"

const seen = { root: null, checkout: null, element: null }
const retry = vi.fn(() => Object.assign(Promise.resolve(null), { retry }))
vi.mock("@whop/elements", () => ({ loadWhop: () => Object.assign(Promise.resolve(null), { retry }) }))
vi.mock("@whop/elements-react", () => ({
  WhopElements: (props) => { seen.root = props; return props.children },
  Checkout: (props) => { seen.checkout = props; return <div data-testid="whop">{props.children}</div> },
  CheckoutElement: (props) => { seen.element = props; return null },
}))

const apiRequest = vi.fn()
vi.mock("@/lib/api", () => ({ apiRequest: (...a) => apiRequest(...a) }))

import { WhopCheckout } from "../whop-checkout"

beforeEach(() => {
  vi.clearAllMocks()
  apiRequest.mockResolvedValue({ ok: true, json: async () => ({ id: "ch_cfg" }) })
  localStorage.setItem("user", JSON.stringify({ email: "sam@northside.test" }))
})
const open = async (props) => {
  const view = render(<WhopCheckout planId="plan_x" returnUrl="https://birdy.test/settings" onComplete={() => {}} {...props} />)
  await screen.findByTestId("whop")
  return view
}

describe("WhopCheckout", () => {
  it("opens the configuration the backend made for the plan", async () => {
    await open()
    expect(apiRequest).toHaveBeenCalledWith("/api/billing/checkout-config", { method: "POST", body: JSON.stringify({ plan_id: "plan_x" }) })
    expect(seen.checkout).toMatchObject({ checkoutConfiguration: "ch_cfg", returnUrl: "https://birdy.test/settings" })
    expect(seen.checkout.plan).toBeUndefined()
    expect(seen.element.buyerEmail).toBe("sam@northside.test")
    expect(seen.root.environment).toBe("production")
  })

  it("opens the plain plan, for the signed-in account, when no configuration can be made", async () => {
    apiRequest.mockResolvedValue({ ok: false })
    await open()
    expect(seen.checkout).toMatchObject({ plan: "plan_x", metadata: { user_id: "sam@northside.test" } })
    expect(seen.checkout.checkoutConfiguration).toBeUndefined()
  })

  it("opens the plain plan when the request itself fails", async () => {
    apiRequest.mockRejectedValue(new Error("offline"))
    await open()
    expect(seen.checkout.plan).toBe("plan_x")
  })

  it("passes completion on", async () => {
    const onComplete = vi.fn()
    await open({ onComplete })
    seen.checkout.onComplete({ result: "payment" })
    expect(onComplete).toHaveBeenCalled()
  })

  it("offers to try again when Whop's script doesn't load", async () => {
    await open()
    act(() => seen.root.onLoadError(new Error("blocked"), () => {}))
    expect(screen.queryByTestId("whop")).toBeNull()
    await userEvent.click(screen.getByRole("button", { name: "Try again" }))
    expect(retry).toHaveBeenCalled()
    expect(screen.getByTestId("whop")).toBeInTheDocument()
  })

  it("says so when Whop doesn't sell the plan", async () => {
    await open()
    act(() => seen.element.onError({ message: "Variant not found", code: "CHECKOUT_UNAVAILABLE" }))
    expect(screen.getByText(/isn’t selling this/)).toBeInTheDocument()
  })
})
