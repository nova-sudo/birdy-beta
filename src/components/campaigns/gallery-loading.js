"use client"
import { useEffect, useRef, useState } from "react"

// The Ads gallery can hold thousands of ads (a 30-client agency had 2,155 in
// one week), so it never asks for every creative at once: cards render a page
// at a time, an image is only requested once its card is near the viewport,
// and at most IMAGE_CONCURRENCY images are in flight together.

export const GALLERY_PAGE_SIZE = 24
export const IMAGE_CONCURRENCY = 10
// How far below the scroll edge a card may be and still start loading, so
// images are usually ready by the time they scroll into view.
const NEAR_VIEWPORT = "1200px 0px"

/**
 * A FIFO of load slots: `acquire(start)` calls `start` straight away while
 * fewer than `limit` loads are running, otherwise once one is released.
 * Returns a cancel function that drops a waiting request, or frees the slot
 * of a running one, so it is safe to call from an effect cleanup.
 */
export function createLoadQueue(limit) {
  let running = 0
  const waiting = []

  const pump = () => {
    while (running < limit && waiting.length) {
      const job = waiting.shift()
      running += 1
      job.state = "running"
      job.start()
    }
  }

  return {
    acquire(start) {
      const job = { start, state: "waiting" }
      waiting.push(job)
      pump()
      return () => {
        if (job.state === "waiting") {
          waiting.splice(waiting.indexOf(job), 1)
        } else if (job.state === "running") {
          running -= 1
          pump()
        }
        job.state = "done"
      }
    },
    get running() { return running },
    get waiting() { return waiting.length },
  }
}

const imageQueue = createLoadQueue(IMAGE_CONCURRENCY)

/**
 * Gates one card's image: `src` stays null until the card (`ref`) is near the
 * viewport and the shared queue has a free slot. Call `done()` from the img's
 * onLoad / onError to hand the slot to the next card. Without an
 * IntersectionObserver (tests, very old browsers) the card counts as visible.
 */
export function useQueuedImage(url, queue = imageQueue) {
  const ref = useRef(null)
  const [near, setNear] = useState(false)
  const [granted, setGranted] = useState(false)
  const releaseRef = useRef(null)

  useEffect(() => {
    if (!url || near) return
    const el = ref.current
    if (!el || typeof IntersectionObserver === "undefined") {
      setNear(true)
      return
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some(e => e.isIntersecting)) {
        observer.disconnect()
        setNear(true)
      }
    }, { rootMargin: NEAR_VIEWPORT })
    observer.observe(el)
    return () => observer.disconnect()
  }, [url, near])

  useEffect(() => {
    if (!url || !near) return
    setGranted(false)
    const release = queue.acquire(() => setGranted(true))
    releaseRef.current = release
    return () => {
      release()
      if (releaseRef.current === release) releaseRef.current = null
    }
  }, [url, near, queue])

  const done = () => {
    releaseRef.current?.()
    releaseRef.current = null
  }

  return { ref, src: url && near && granted ? url : null, done }
}

/**
 * Calls `onVisible` whenever the sentinel element scrolls near the viewport;
 * used to append the next page of cards. Does nothing when disabled or when
 * IntersectionObserver is missing (the Load more button still works).
 * `version` re-arms the observer after each page: an observer only reports
 * changes, so a sentinel still in view after a page lands would otherwise
 * never fire again.
 */
export function useNearViewport(onVisible, enabled, version) {
  const ref = useRef(null)
  const cb = useRef(onVisible)
  cb.current = onVisible

  useEffect(() => {
    const el = ref.current
    if (!enabled || !el || typeof IntersectionObserver === "undefined") return
    const observer = new IntersectionObserver((entries) => {
      if (entries.some(e => e.isIntersecting)) cb.current()
    }, { rootMargin: NEAR_VIEWPORT })
    observer.observe(el)
    return () => observer.disconnect()
  }, [enabled, version])

  return ref
}
