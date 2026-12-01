import { describe, it, expect, vi } from "vitest"
import { renderHook, waitFor } from "@testing-library/react"
import { SWRConfig } from "swr"

vi.mock("@/lib/api", () => ({ apiRequest: vi.fn() }))
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

const fetcher = vi.fn()
vi.mock("@/lib/fetcher", () => ({ optionalFetcher: (...args) => fetcher(...args) }))

const { useColumnViews } = await import("@/lib/useColumnViews")

// A fresh SWR cache per render, as after a reload.
const fresh = ({ children }) => <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>{children}</SWRConfig>

describe("useColumnViews across visits", () => {
  it("opens on the columns kept from the last visit while the server is asked again", async () => {
    fetcher.mockResolvedValueOnce({ clients: ["name", "spend"] })
    const first = renderHook(() => useColumnViews("clients"), { wrapper: fresh })
    await waitFor(() => expect(first.result.current.savedColumns).toEqual(["name", "spend"]))
    first.unmount()

    fetcher.mockReturnValueOnce(new Promise(() => {}))
    const second = renderHook(() => useColumnViews("clients"), { wrapper: fresh })
    expect(second.result.current.viewsLoaded).toBe(true)
    expect(second.result.current.savedColumns).toEqual(["name", "spend"])
  })

  it("keeps the same layout object when a revalidation brings the same columns", async () => {
    fetcher.mockResolvedValueOnce({ clients: ["name", "spend"] })
    const { result, rerender } = renderHook(() => useColumnViews("clients"), { wrapper: fresh })
    await waitFor(() => expect(result.current.savedColumns).toEqual(["name", "spend"]))
    const first = result.current.savedColumns
    rerender()
    expect(result.current.savedColumns).toBe(first)
  })

  it("waits for the server on a first visit", () => {
    fetcher.mockReturnValueOnce(new Promise(() => {}))
    const { result } = renderHook(() => useColumnViews("clients"), { wrapper: fresh })
    expect(result.current.viewsLoaded).toBe(false)
  })
})
