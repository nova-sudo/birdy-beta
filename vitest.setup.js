import "@testing-library/jest-dom/vitest"

// jsdom has no matchMedia; the mascot and framer-motion ask it about
// prefers-reduced-motion. Answer "no preference" everywhere.
if (typeof window !== "undefined" && typeof window.matchMedia !== "function") {
  window.matchMedia = (query) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })
}

// Session caches live at module scope (saved page views, remembered column
// widths). Tests in one file share those modules, so start each test empty.
// Imported here, after the test file has registered its mocks.
import { beforeEach } from "vitest"
beforeEach(async () => {
  // A test file may mock either module without these exports; reading a
  // missing export off a vitest mock throws, hence the try.
  try { (await import("@/lib/usePageViews")).clearPageViewsCache() } catch {}
  try { (await import("@/lib/column-widths")).resetColumnWidthsMemory() } catch {}
  try { (await import("@/lib/useCustomMetricDefs")).clearCustomMetricDefs() } catch {}
  // And what those modules keep in the browser (column widths, saved views).
  try {
    Object.keys(window.localStorage)
      .filter((k) => k.startsWith("birdy:"))
      .forEach((k) => window.localStorage.removeItem(k))
  } catch {}
})
