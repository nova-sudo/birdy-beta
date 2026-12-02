"use client"
import { useCallback, useEffect, useMemo, useState } from "react"
import { Button } from "@/components/by"
import { Skeleton } from "@/components/ui/skeleton"
import { Stagger, StaggerItem } from "@/components/motion"
import { LayoutGrid, Play, Table } from "lucide-react"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { API_BASE_URL, apiRequest } from "@/lib/api"
import { GALLERY_PAGE_SIZE, useNearViewport, useQueuedImage } from "@/components/campaigns/gallery-loading"

// The Ads tab's two layouts show the same metrics in the same order — the
// handoff's one shared order array. This grid is the gallery half; the table
// half is StyledTable, and both write the reorder back through the same
// onColumnOrderChange handler in MarketingContent.

// Icon-only sibling of PdSegmented. That component always renders a text label
// inside the chip, and these two options are 32px icon squares — same track,
// chip and shadow recipe, without the label span.
export function AdsViewSwitch({ value, onChange }) {
  const options = [
    { key: "table", icon: Table, label: "Table view" },
    { key: "gallery", icon: LayoutGrid, label: "Gallery view" },
  ]
  return (
    <div
      role="radiogroup"
      aria-label="Ads layout"
      className="flex shrink-0 gap-1 rounded-[12px] border border-pd-border bg-pd-divider p-[3px]"
    >
      {options.map(({ key, icon: Icon, label }) => {
        const selected = key === value
        return (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={label}
            title={label}
            onClick={() => onChange(key)}
            className={`flex size-8 cursor-pointer items-center justify-center rounded-[12px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pd-primary ${
              selected ? "bg-pd-surface text-pd-ink shadow-pd-segment" : "bg-transparent text-pd-faint"
            }`}
          >
            <Icon className="size-4" aria-hidden="true" />
          </button>
        )
      })}
    </div>
  )
}

// Video ad previews: Meta blocks the raw video `source` URL for a lot of ad
// creatives (download-protected, still processing, licensed audio, ...) even
// with full ads_read access, so this renders Meta's own ad-preview iframe
// (GET /{ad_id}/previews) instead of pulling the asset directly — that's
// Meta serving its own render rather than handing back the raw file, so it
// works for every ad regardless of those restrictions.
function VideoPreviewDialog({ adId, title, onClose }) {
  const [state, setState] = useState({ status: "loading", previewUrl: null, width: null, height: null, error: null })

  useEffect(() => {
    let cancelled = false
    setState({ status: "loading", previewUrl: null, width: null, height: null, error: null })
    apiRequest(`/api/facebook/ad-preview/${adId}`)
      .then(async (res) => {
        const d = await res.json().catch(() => ({}))
        if (cancelled) return
        if (!res.ok) throw new Error(d?.detail || "Couldn't load this preview")
        if (!d.preview_url) throw new Error("No preview available for this ad")
        setState({ status: "ready", previewUrl: d.preview_url, width: d.width, height: d.height, error: null })
      })
      .catch((e) => {
        if (cancelled) return
        setState({ status: "error", previewUrl: null, width: null, height: null, error: String(e.message || e) })
      })
    return () => { cancelled = true }
  }, [adId])

  // Meta's preview iframe has a fixed intrinsic size — scale it down to fit
  // the dialog rather than cropping or leaving it oversized.
  const scale = state.width ? Math.min(1, 620 / state.width) : 1

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="sm:max-w-2xl overflow-hidden p-0 gap-0">
        <DialogHeader className="border-b border-pd-divider px-4 py-3 text-left">
          <DialogTitle className="truncate font-pd-display">{title || "Ad preview"}</DialogTitle>
        </DialogHeader>
        <div className="flex min-h-[240px] items-center justify-center overflow-auto bg-pd-divider p-4">
          {state.status === "loading" && (
            <Skeleton className="h-[420px] w-full max-w-[500px]" aria-hidden="true" />
          )}
          {state.status === "error" && (
            <p className="px-6 py-10 text-center text-[13.5px] text-pd-faint">{state.error}</p>
          )}
          {state.status === "ready" && (
            <iframe
              key={state.previewUrl}
              src={state.previewUrl}
              width={state.width || 500}
              height={state.height || 720}
              scrolling="no"
              style={{ border: "none", transform: `scale(${scale})`, transformOrigin: "center" }}
              title={title || "Ad preview"}
            />
          )}
        </div>
        {/* Meta's embedded preview sometimes stays on its grey loading shapes (blocked third-party
            cookies, an ad blocker). Opened as its own page it works, so say so. */}
        {state.status === "ready" && (
          <p className="border-t border-pd-divider px-4 py-2.5 text-[12.5px] text-pd-faint">
            Preview not loading?{" "}
            <a href={state.previewUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-pd-primary hover:underline">
              Open on Facebook
            </a>
          </p>
        )}
      </DialogContent>
    </Dialog>
  )
}

// One ad's card. Its own component so each card can gate its image on being
// near the viewport (useQueuedImage).
function GalleryCard({
  row, cardIdx, animate, metricColumns, drag, setDrag, clearDrag, onDrop,
  isToggling, onStatusToggle, imageFailed, onImageError, onPreview,
}) {
  const isActive = String(row.status).toLowerCase() === "active"
  // image_url only exists for image creatives; creative_thumbnail is
  // the video poster (or Meta's small fallback thumb).
  const isVideo = Boolean(row.creative_video_id)
  // creative_proxy is our cached copy of a facebook.com/ads/image link, which is slow to open
  // (the backend only sets it for those); a full image or a direct thumbnail loads as it is.
  const proxied = row.creative_proxy ? `${API_BASE_URL}${row.creative_proxy}` : ""
  const thumbnail = imageFailed ? "" : (row.creative_image || proxied || row.creative_thumbnail || "")
  // Requested only once the card is near the viewport and one of the
  // shared load slots is free (see gallery-loading.js).
  const image = useQueuedImage(thumbnail)
  const Card = animate ? StaggerItem : "div"

  return (
    <Card ref={image.ref} data-testid="ad-card" className="overflow-hidden rounded-xl border border-pd-border bg-pd-surface">
      {/* Creative thumbnail, or the handoff's grey placeholder with a
          centred play badge when there is none (or the URL expired).
          A video creative's badge doubles as the play button — click to
          open a modal that fetches a fresh source and actually plays it. */}
      <div
        role={isVideo ? "button" : undefined}
        tabIndex={isVideo ? 0 : undefined}
        aria-label={isVideo ? `Play ${row.name || "ad"} preview` : undefined}
        onClick={isVideo ? () => onPreview(row) : undefined}
        onKeyDown={isVideo ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPreview(row) } } : undefined}
        className={`relative flex h-[190px] items-center justify-center overflow-hidden bg-pd-divider ${isVideo ? "cursor-pointer" : ""}`}
      >
        {image.src ? (
          <>
            <img
              src={image.src}
              alt={row.creative_title || row.name || "Ad creative"}
              loading="lazy"
              decoding="async"
              onLoad={image.done}
              className="h-full w-full object-cover"
              onError={() => { image.done(); onImageError() }}
            />
            {/* A video creative wears its play badge over the poster. */}
            {isVideo && (
              <span className="absolute flex size-11 items-center justify-center rounded-full bg-pd-ink/60">
                <Play className="size-4 fill-white text-white" aria-hidden="true" />
              </span>
            )}
          </>
        ) : (
          <span className="flex size-11 items-center justify-center rounded-full bg-pd-border-strong">
            <Play className="size-4 fill-pd-faint text-pd-faint" aria-hidden="true" />
          </span>
        )}
      </div>

      <div className="px-[18px] py-[14px]">
        {/* Fixed header row: name truncates with a native tooltip, never
            wraps; the status toggle keeps its corner. */}
        <div className="mb-1.5 flex items-start justify-between gap-3 border-b border-pd-row-border pb-2.5">
          <div className="min-w-0">
            <div className="mb-[3px] text-[11px] text-pd-faint">Ad Name</div>
            <div
              title={row.name}
              className="truncate font-pd-display text-[14px] font-semibold text-pd-ink"
            >
              {row.name}
            </div>
          </div>
          <div className="shrink-0 text-right">
            <div className="mb-[3px] text-[11px] text-pd-faint">Status</div>
            <button
              type="button"
              role="switch"
              aria-checked={isActive}
              aria-label={`${isActive ? "Pause" : "Activate"} ${row.name || row.id}`}
              disabled={isToggling}
              onClick={() => onStatusToggle?.(row.id, row.status)}
              className={`ml-auto flex h-[19px] w-[34px] cursor-pointer items-center rounded-full p-0.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pd-primary ${
                isActive ? "justify-end bg-pd-primary" : "justify-start bg-pd-chevron"
              } ${isToggling ? "opacity-50" : ""}`}
            >
              <span className="size-[15px] rounded-full bg-white" />
            </button>
          </div>
        </div>

        {/* The same columns the table draws, one per row, each
            individually draggable. Straight-edged dashed top border on
            the live drop target, per the handoff. */}
        {metricColumns.map(col => {
          const scoped = drag.cardIdx === cardIdx
          const isDragging = scoped && drag.id === col.id
          const isDropTarget = scoped && drag.overId === col.id && drag.id !== col.id
          return (
            <div
              key={col.id}
              draggable
              onDragStart={() => setDrag({ id: col.id, overId: null, cardIdx })}
              onDragOver={(e) => {
                e.preventDefault()
                if (e.dataTransfer) e.dataTransfer.dropEffect = "move"
                if (drag.overId !== col.id) setDrag(prev => ({ ...prev, overId: col.id }))
              }}
              onDragLeave={() => setDrag(prev => (prev.overId === col.id ? { ...prev, overId: null } : prev))}
              onDrop={(e) => { e.preventDefault(); onDrop(col.id) }}
              onDragEnd={clearDrag}
              className={`flex cursor-grab items-center justify-between gap-2 px-1 py-1.5 active:cursor-grabbing ${
                isDragging ? "bg-pd-primary-tint" : ""
              }`}
              style={{ borderTop: `2px dashed ${isDropTarget ? "var(--pd-primary)" : "transparent"}` }}
            >
              <span className="truncate text-[13px] text-pd-faint">
                {typeof col.header === "function" ? col.header() : col.header}
              </span>
              <span className="shrink-0 font-pd-display text-[14px] font-semibold text-pd-ink">
                {col.render ? col.render(row[col.id], row) : (row[col.id] ?? "–")}
              </span>
            </div>
          )
        })}
      </div>
    </Card>
  )
}

const CARD_SKELETON_COUNT = 8

export default function AdsGallery({
  rows = [],
  columns = [],
  onOrderChange,
  onStatusToggle,
  togglingRows = new Set(),
  isLoading = false,
}) {
  // One drag at a time, scoped to the card it started in — the drop-target
  // dash only lights up on that card, not on every card showing the same row.
  const [drag, setDrag] = useState({ id: null, overId: null, cardIdx: null })
  // Meta's creative CDN URLs are signed and ephemeral (see
  // facebook_cache_shape.py), so a stored thumbnail can 404 between refreshes.
  // A failed load drops the card back to the placeholder rather than showing
  // the browser's broken-image glyph.
  const [failedImages, setFailedImages] = useState(() => new Set())
  // Which video ad's preview dialog is open, if any.
  const [previewRow, setPreviewRow] = useState(null)

  // The name lives in the card's fixed header row; everything else becomes a
  // metric row, in the shared order.
  const metricColumns = useMemo(() => columns.filter(c => c.id !== "name"), [columns])

  // The table opens sorted by spend descending; the gallery matches so
  // flicking between views doesn't shuffle the ads.
  const sortedRows = useMemo(
    () => [...rows].sort((a, b) => (Number(b.spend) || 0) - (Number(a.spend) || 0)),
    [rows]
  )

  // Cards render a page at a time (GALLERY_PAGE_SIZE), the next page joining
  // when the footer scrolls near view or on "Load more". Mounting every card
  // at once froze the tab for 40s+ on an agency with 2,000+ ads. A new set
  // of ads (filter, search, date range) starts again from the first page.
  const rowsKey = useMemo(() => sortedRows.map(r => r.id).join(","), [sortedRows])
  const [paging, setPaging] = useState({ key: rowsKey, count: GALLERY_PAGE_SIZE })
  if (paging.key !== rowsKey) setPaging({ key: rowsKey, count: GALLERY_PAGE_SIZE })
  const visibleCount = paging.key === rowsKey ? paging.count : GALLERY_PAGE_SIZE
  const visibleRows = useMemo(() => sortedRows.slice(0, visibleCount), [sortedRows, visibleCount])
  const hasMore = visibleCount < sortedRows.length
  const loadMore = useCallback(
    () => setPaging(prev => ({ ...prev, count: prev.count + GALLERY_PAGE_SIZE })),
    []
  )
  const sentinelRef = useNearViewport(loadMore, hasMore && !isLoading, visibleCount)

  const clearDrag = () => setDrag({ id: null, overId: null, cardIdx: null })

  const handleDrop = (targetId) => {
    const fromId = drag.id
    clearDrag()
    if (!fromId || fromId === targetId) return
    // Same shape StyledTable's handleDrop emits: the ordered visible ids with
    // the dragged one respliced in front of the target.
    const newOrder = columns.map(c => c.id).filter(id => id !== fromId)
    newOrder.splice(newOrder.indexOf(targetId), 0, fromId)
    onOrderChange?.(newOrder)
  }

  if (isLoading) {
    return (
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {Array.from({ length: CARD_SKELETON_COUNT }).map((_, i) => (
          <div key={i} className="overflow-hidden rounded-xl border border-pd-border bg-pd-surface">
            <Skeleton className="h-[190px] w-full rounded-none" />
            <div className="flex flex-col gap-3 px-[18px] py-[14px]">
              <Skeleton className="h-5 w-3/4" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-2/3" />
            </div>
          </div>
        ))}
      </div>
    )
  }

  if (!sortedRows.length) {
    return (
      <div className="rounded-xl border border-pd-border bg-pd-surface px-6 py-16 text-center">
        <p className="font-pd-display text-[14px] font-semibold text-pd-ink">No ads to show</p>
        <p className="mt-1 text-[12.5px] text-pd-faint">
          Ads matching the current filters will appear here as cards.
        </p>
      </div>
    )
  }

  return (
    <>
      <Stagger gap={0.04} className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {visibleRows.map((row, cardIdx) => (
          <GalleryCard
            key={row.id ?? cardIdx}
            row={row}
            cardIdx={cardIdx}
            // Only the first page fades in; later pages appear as they are
            // reached, so a long list never waits on a stagger queue.
            animate={cardIdx < GALLERY_PAGE_SIZE}
            metricColumns={metricColumns}
            drag={drag}
            setDrag={setDrag}
            clearDrag={clearDrag}
            onDrop={handleDrop}
            isToggling={togglingRows.has(row.id)}
            onStatusToggle={onStatusToggle}
            imageFailed={failedImages.has(row.id)}
            onImageError={() => setFailedImages(prev => new Set(prev).add(row.id))}
            onPreview={setPreviewRow}
          />
        ))}
      </Stagger>

      {/* Paging footer: the sentinel pulls the next page in as it nears the
          scroll edge; the button does the same for keyboard users and
          browsers without IntersectionObserver. */}
      <div ref={sentinelRef} className="flex flex-col items-center gap-2 py-5">
        <p className="text-[12.5px] text-pd-faint" aria-live="polite">
          Showing {visibleRows.length.toLocaleString()} of {sortedRows.length.toLocaleString()} ads
        </p>
        {hasMore && (
          <Button size="sm" onClick={loadMore}>Load more</Button>
        )}
      </div>

      {previewRow && (
        <VideoPreviewDialog
          adId={previewRow.id}
          title={previewRow.creative_title || previewRow.name}
          onClose={() => setPreviewRow(null)}
        />
      )}
    </>
  )
}
