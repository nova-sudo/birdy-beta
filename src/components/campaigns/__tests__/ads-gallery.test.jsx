import { afterEach, describe, it, expect, vi } from "vitest"
import { act, render, screen, fireEvent, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import AdsGallery, { AdsViewSwitch } from "@/components/campaigns/AdsGallery"
import { GALLERY_PAGE_SIZE, IMAGE_CONCURRENCY, createLoadQueue } from "@/components/campaigns/gallery-loading"
import { API_BASE_URL } from "@/lib/api"

const apiRequest = vi.hoisted(() => vi.fn())
vi.mock("@/lib/api", async (orig) => ({ ...(await orig()), apiRequest: (...a) => apiRequest(...a) }))

// The columns arrive exactly as MarketingContent's tableColumns: ordered,
// visible-only, name first, each with a render closure.
const COLUMNS = [
  { id: "name", header: "Name", render: v => v },
  { id: "spend", header: "Spend", render: v => `£${v}` },
  { id: "cpl", header: "CPL", render: v => `£${v}` },
  { id: "clicks", header: "Clicks", render: v => String(v) },
]

const ROWS = [
  { id: "ad1", name: "Summer Video", status: "active", spend: 100, cpl: 5, clicks: 40, creative_image: "" },
  { id: "ad2", name: "Winter Static", status: "paused", spend: 900, cpl: 9, clicks: 80, creative_image: "https://cdn.example/x.jpg" },
]

const setup = (props = {}) =>
  render(<AdsGallery rows={ROWS} columns={COLUMNS} {...props} />)

describe("AdsGallery", () => {
  it("renders a card per ad, spend-descending to match the table's default sort", () => {
    setup()
    const names = screen.getAllByTitle(/Summer Video|Winter Static/).map(el => el.textContent)
    expect(names).toEqual(["Winter Static", "Summer Video"])
  })

  it("shows every column except the name as a metric row, in column order", () => {
    setup()
    const card = screen.getByTitle("Summer Video").closest(".overflow-hidden")
    const labels = within(card).getAllByText(/^(Spend|CPL|Clicks)$/).map(el => el.textContent)
    expect(labels).toEqual(["Spend", "CPL", "Clicks"])
    expect(within(card).getByText("£100")).toBeInTheDocument()
  })

  it("uses the creative image when the row has one, the play placeholder when not", () => {
    setup()
    const imgs = screen.queryAllByRole("img")
    expect(imgs).toHaveLength(1)
    expect(imgs[0]).toHaveAttribute("src", "https://cdn.example/x.jpg")
  })

  it("falls back to the video poster and badges the card as a video", () => {
    render(
      <AdsGallery
        rows={[{
          id: "v1", name: "Video Ad", status: "active", spend: 1, cpl: 1, clicks: 1,
          creative_image: "", creative_thumbnail: "https://cdn.example/poster.jpg", creative_video_id: "77",
        }]}
        columns={COLUMNS}
      />
    )
    expect(screen.getByRole("img")).toHaveAttribute("src", "https://cdn.example/poster.jpg")
  })

  it("wires the status toggle to the same handler the table uses", async () => {
    const user = userEvent.setup()
    const onStatusToggle = vi.fn()
    setup({ onStatusToggle })

    const toggle = screen.getByRole("switch", { name: /Pause Summer Video/ })
    expect(toggle).toHaveAttribute("aria-checked", "true")
    await user.click(toggle)
    expect(onStatusToggle).toHaveBeenCalledWith("ad1", "active")

    expect(screen.getByRole("switch", { name: /Activate Winter Static/ })).toHaveAttribute(
      "aria-checked", "false"
    )
  })

  it("emits the full reordered id list on a metric-row drop, name kept first", () => {
    const onOrderChange = vi.fn()
    setup({ onOrderChange })

    const card = screen.getByTitle("Summer Video").closest(".overflow-hidden")
    const spendRow = within(card).getByText("Spend").parentElement
    const clicksRow = within(card).getByText("Clicks").parentElement

    fireEvent.dragStart(spendRow)
    fireEvent.dragOver(clicksRow)
    fireEvent.drop(clicksRow)

    // Same shape StyledTable emits: ordered visible ids, dragged one respliced
    // in front of the target — this is what both layouts persist.
    expect(onOrderChange).toHaveBeenCalledWith(["name", "cpl", "spend", "clicks"])
  })

  it("drops on the row itself without emitting a change", () => {
    const onOrderChange = vi.fn()
    setup({ onOrderChange })

    const card = screen.getByTitle("Summer Video").closest(".overflow-hidden")
    const spendRow = within(card).getByText("Spend").parentElement

    fireEvent.dragStart(spendRow)
    fireEvent.drop(spendRow)
    expect(onOrderChange).not.toHaveBeenCalled()
  })

  it("says so when there are no ads", () => {
    render(<AdsGallery rows={[]} columns={COLUMNS} />)
    expect(screen.getByText("No ads to show")).toBeInTheDocument()
  })
})

describe("AdsViewSwitch", () => {
  it("offers the two layouts and reports the pick", async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<AdsViewSwitch value="table" onChange={onChange} />)

    expect(screen.getByRole("radio", { name: "Table view" })).toHaveAttribute("aria-checked", "true")
    await user.click(screen.getByRole("radio", { name: "Gallery view" }))
    expect(onChange).toHaveBeenCalledWith("gallery")
  })
})

// ── Paging and image loading (QA5: the gallery froze on a 2,155-ad agency) ──

const manyRows = (n, extra = {}) =>
  Array.from({ length: n }, (_, i) => ({
    id: `ad${i}`, name: `Ad ${i}`, status: "active", spend: n - i, cpl: 1, clicks: 1,
    creative_image: `https://cdn.example/${i}.jpg`, ...extra,
  }))

// A controllable IntersectionObserver: `fire(target)` reports that element as
// near the viewport, `fireAll()` every observed element.
function installIntersectionObserver() {
  const observers = new Set()
  class FakeIO {
    constructor(cb) { this.cb = cb; this.els = new Set(); observers.add(this) }
    observe(el) { this.els.add(el) }
    unobserve(el) { this.els.delete(el) }
    disconnect() { this.els.clear(); observers.delete(this) }
  }
  vi.stubGlobal("IntersectionObserver", FakeIO)
  const fire = (match) => act(() => {
    for (const o of [...observers]) {
      const hits = [...o.els].filter(match)
      if (hits.length) o.cb(hits.map(target => ({ target, isIntersecting: true })))
    }
  })
  return {
    fireCards: () => fire(el => el.dataset?.testid === "ad-card"),
    fireSentinel: () => fire(el => el.dataset?.testid !== "ad-card"),
  }
}

describe("AdsGallery paging", () => {
  afterEach(() => vi.unstubAllGlobals())

  it("renders only the first page of cards, however many ads there are", () => {
    render(<AdsGallery rows={manyRows(2155)} columns={COLUMNS} />)
    expect(screen.getAllByTestId("ad-card")).toHaveLength(GALLERY_PAGE_SIZE)
    expect(screen.getByText(`Showing 24 of ${(2155).toLocaleString()} ads`)).toBeInTheDocument()
  })

  it("adds a page per Load more and drops the button at the end", async () => {
    const user = userEvent.setup()
    render(<AdsGallery rows={manyRows(60)} columns={COLUMNS} />)
    await user.click(screen.getByRole("button", { name: "Load more" }))
    expect(screen.getAllByTestId("ad-card")).toHaveLength(48)
    await user.click(screen.getByRole("button", { name: "Load more" }))
    expect(screen.getAllByTestId("ad-card")).toHaveLength(60)
    expect(screen.queryByRole("button", { name: "Load more" })).toBeNull()
    expect(screen.getByText("Showing 60 of 60 ads")).toBeInTheDocument()
  })

  it("loads the next page when the footer scrolls near view", () => {
    const io = installIntersectionObserver()
    render(<AdsGallery rows={manyRows(60)} columns={COLUMNS} />)
    expect(screen.getAllByTestId("ad-card")).toHaveLength(24)
    io.fireSentinel()
    expect(screen.getAllByTestId("ad-card")).toHaveLength(48)
    io.fireSentinel()
    expect(screen.getAllByTestId("ad-card")).toHaveLength(60)
  })

  it("starts again from the first page when the ads change", async () => {
    const user = userEvent.setup()
    const { rerender } = render(<AdsGallery rows={manyRows(60)} columns={COLUMNS} />)
    await user.click(screen.getByRole("button", { name: "Load more" }))
    expect(screen.getAllByTestId("ad-card")).toHaveLength(48)
    // Same ads, new array (MarketingContent rebuilds it every render): keep the page.
    rerender(<AdsGallery rows={manyRows(60)} columns={COLUMNS} />)
    expect(screen.getAllByTestId("ad-card")).toHaveLength(48)
    // A different set (search, filter, date range): back to the first page.
    rerender(<AdsGallery rows={manyRows(50)} columns={COLUMNS} />)
    expect(screen.getAllByTestId("ad-card")).toHaveLength(24)
  })

  it("requests no image until its card is near the viewport", () => {
    const io = installIntersectionObserver()
    render(<AdsGallery rows={manyRows(30)} columns={COLUMNS} />)
    expect(screen.queryAllByRole("img")).toHaveLength(0)
    io.fireCards()
    expect(screen.queryAllByRole("img").length).toBeGreaterThan(0)
  })

  it("keeps at most IMAGE_CONCURRENCY images loading, starting the next as one finishes", () => {
    const io = installIntersectionObserver()
    render(<AdsGallery rows={manyRows(30)} columns={COLUMNS} />)
    io.fireCards()
    let imgs = screen.getAllByRole("img")
    expect(imgs).toHaveLength(IMAGE_CONCURRENCY)
    fireEvent.load(imgs[0])
    fireEvent.error(imgs[1])
    imgs = screen.getAllByRole("img")
    // One loaded (stays), one failed (back to the placeholder), two new started.
    expect(imgs).toHaveLength(IMAGE_CONCURRENCY + 1)
  })
})

describe("createLoadQueue", () => {
  it("runs up to the limit, queues the rest in order, and drops cancelled waiters", () => {
    const q = createLoadQueue(2)
    const started = []
    const r1 = q.acquire(() => started.push(1))
    q.acquire(() => started.push(2))
    const c3 = q.acquire(() => started.push(3))
    q.acquire(() => started.push(4))
    expect(started).toEqual([1, 2])
    expect(q.waiting).toBe(2)
    c3()
    r1()
    expect(started).toEqual([1, 2, 4])
    expect(q.running).toBe(2)
    r1() // releasing twice is a no-op
    expect(q.running).toBe(2)
  })
})

describe("AdsGallery thumbnails", () => {
  const PROXY = "/api/facebook/ad-thumb/g1/ad1?sig=abc"
  const FB = "https://www.facebook.com/ads/image/?d=x"
  const shown = (row) => {
    render(<AdsGallery rows={[row]} columns={COLUMNS} />)
    return screen.getByRole("img").getAttribute("src")
  }

  it("loads ten pictures at a time", () => {
    expect(IMAGE_CONCURRENCY).toBe(10)
  })

  it("shows the cached copy for a slow facebook.com link, through our API", () => {
    expect(shown({ id: "ad1", name: "A", status: "active", spend: 1, creative_thumbnail: FB, creative_proxy: PROXY })).toBe(`${API_BASE_URL}${PROXY}`)
  })

  it("prefers the full image over the proxy, and the thumbnail when there is no proxy", () => {
    expect(shown({ id: "ad1", name: "A", status: "active", spend: 1, creative_image: "https://cdn.example/full.jpg", creative_thumbnail: FB, creative_proxy: PROXY })).toBe("https://cdn.example/full.jpg")
  })

  it("keeps a direct thumbnail as it is when no proxy came with the row", () => {
    expect(shown({ id: "ad1", name: "A", status: "active", spend: 1, creative_thumbnail: "https://cdn.example/t.jpg" })).toBe("https://cdn.example/t.jpg")
  })
})

describe("AdsGallery video preview", () => {
  const VIDEO = { id: "ad9", name: "Reel", status: "active", spend: 1, creative_video_id: "77", creative_thumbnail: "https://cdn.example/p.jpg" }

  it("offers to open Meta's preview in its own tab, since the embedded one can stay blank", async () => {
    apiRequest.mockResolvedValue({ ok: true, json: async () => ({ preview_url: "https://www.facebook.com/ads/api/preview_iframe.php?d=1", width: 500, height: 700 }) })
    render(<AdsGallery rows={[VIDEO]} columns={COLUMNS} />)
    await userEvent.click(screen.getByRole("button", { name: /Play Reel preview/ }))
    const link = await screen.findByRole("link", { name: /Open on Facebook/ })
    expect(link).toHaveAttribute("href", "https://www.facebook.com/ads/api/preview_iframe.php?d=1")
    expect(link).toHaveAttribute("target", "_blank")
    expect(link.getAttribute("rel")).toContain("noopener")
  })
})
