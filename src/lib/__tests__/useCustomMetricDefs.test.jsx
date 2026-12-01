import { describe, it, expect, vi } from "vitest"
import { renderHook, waitFor } from "@testing-library/react"

const apiRequest = vi.fn()
vi.mock("@/lib/api", () => ({ apiRequest: (...a) => apiRequest(...a) }))

const { useCustomMetricDefs, clearCustomMetricDefs } = await import("@/lib/useCustomMetricDefs")

const ok = (body) => Promise.resolve({ ok: true, json: () => Promise.resolve(body) })

describe("useCustomMetricDefs", () => {
  it("shapes the account's metrics as columns", async () => {
    apiRequest.mockReturnValueOnce(ok({ custom_metrics: [{ id: "cpa", name: "CPA", dashboards: ["clients"] }] }))
    const { result } = renderHook(() => useCustomMetricDefs())
    await waitFor(() => expect(result.current.loaded).toBe(true))
    expect(result.current.metrics).toMatchObject([{ id: "cpa", name: "CPA", category: "custom" }])
  })

  it("has them on the first render after a reload, before the server answers", async () => {
    apiRequest.mockReturnValueOnce(ok({ custom_metrics: [{ id: "cpa", name: "CPA" }] }))
    const first = renderHook(() => useCustomMetricDefs())
    await waitFor(() => expect(first.result.current.metrics).toHaveLength(1))
    first.unmount()

    clearCustomMetricDefs()
    apiRequest.mockReturnValueOnce(new Promise(() => {}))
    const { result } = renderHook(() => useCustomMetricDefs())
    expect(result.current.loaded).toBe(true)
    expect(result.current.metrics.map((m) => m.id)).toEqual(["cpa"])
  })

  it("settles when the request fails, so no table waits for ever", async () => {
    apiRequest.mockReturnValueOnce(Promise.reject(new Error("offline")))
    const { result } = renderHook(() => useCustomMetricDefs())
    await waitFor(() => expect(result.current.loaded).toBe(true))
    expect(result.current.metrics).toEqual([])
  })
})
