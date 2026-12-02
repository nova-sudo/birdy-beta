# Ads gallery: faster thumbnails (short design)

Date: 2026-12-02. Chosen by the user: option C (both A and B).

## Why
Hadley (Slack, 2026-12-02): "loading very slow on ads section". In his screenshot the cards and numbers are there but most thumbnails are still grey. For BBL Body Confidence, 15 of the first 21 cached ads have `creative_thumbnail` = `https://www.facebook.com/ads/image/?d=…`, a link Facebook builds per request (slow, redirecting). Only ads with a direct `fbcdn` URL loaded. The gallery also loads at most 6 images at once, so slow ones queue. Not yet timed; the cause is a strong hypothesis from the data and code.

## Goals
- Thumbnails appear quickly and consistently, including the `facebook.com/ads/image` ones.
- Repeat visits and other users of the same client load from our cache.

## Non-goals
- No change to which creative is shown, to the gallery's paging, or to video preview playback.
- No image resizing (Pillow is not a dependency; not worth the Vercel bundle size).
- No object-storage service.

## Approaches
- **A (frontend only):** raise image concurrency (6 to 10) and start loading earlier (`400px` to `1200px` below the viewport). Cheap; cannot fix links that are slow on Facebook's side.
- **B (cache ourselves):** backend fetches each thumbnail once and serves it from our database with long cache headers.
- **C (chosen): both**, A first.

## Design
**Frontend (`components/campaigns/gallery-loading.js`, `AdsGallery.jsx`):** `IMAGE_CONCURRENCY` 10, `NEAR_VIEWPORT` `1200px 0px`. For a thumbnail that is a `facebook.com/ads/image` link, use the proxy URL (below) instead of the raw one; fbcdn links stay direct.

**Backend:**
- New `GET /api/facebook/ad-thumb/{group_id}/{ad_id}?sig=…` (no Bearer header, since `<img>` cannot send one). `sig` is an HMAC (key: `JWT_SECRET`) of `group_id:ad_id`; wrong signature returns 403.
- On request: look up bytes in Mongo `ad_thumbnails` (`{group_id, ad_id, src_hash}`); if missing, read the ad's current `creative_thumbnail`/`creative_image` from the group's `facebook_cache`, fetch it server-side with `httpx` (follow redirects, 8 s timeout), store if the body is an image under 300 KB, and return it with `Cache-Control: public, max-age=86400`. If the fetch fails or the image is too big, respond `302` to the source URL (nothing cached).
- `src_hash` changes when the source link changes, so a refreshed creative is re-fetched.
- The signed proxy path is added to each ad row as `creative_proxy` where the cache is served to the client (the builder finds the one place; `services/facebook_cache_shape.py` lists the creative fields).
- Mongo TTL index on `ad_thumbnails` (30 days) so it cleans itself.

## Decisions I made (correctable)
- Lazy caching on first request rather than warming during the Meta refresh (simpler; first viewer still waits once).
- Store bytes in Mongo rather than add a storage service.
- No timing as Hadley's account; the user did not approve minting a token for it.

## Left to the builder
Exact place `creative_proxy` is attached; test seams; whether a failed fetch is remembered briefly to avoid hammering Facebook.

## Verification
Unit tests for signature check, cache hit/miss, oversize and failure fallbacks; frontend tests for URL choice and the new constants; local run with a seeded ad whose thumbnail is a `facebook.com/ads/image` link.
