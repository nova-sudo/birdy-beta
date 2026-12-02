# Ads Gallery Thumbnails Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use checkbox syntax.

**Goal:** Ad thumbnails in the Ads gallery load fast, including `facebook.com/ads/image` links.
**Architecture:** Backend caches those images in Mongo behind a signed proxy endpoint and tags ad rows with `creative_proxy`; frontend prefers it and loads more images in parallel, earlier.
**Spec:** `docs/superpowers/specs/2026-12-02-ads-gallery-thumbnails-design.md`

## Global Constraints
- Proxy path: `GET /api/facebook/ad-thumb/{group_id}/{ad_id}?sig=<hex>`; `sig` = HMAC-SHA256(`JWT_SECRET`, `group_id:ad_id`) hex, first 32 chars; bad sig = 403.
- Only sources whose host ends `facebook.com` and path starts `/ads/image` are ever fetched server-side (no other URL).
- Cache doc in `ad_thumbnails`: `{group_id, ad_id, src_hash, content_type, data, created_at}`; TTL 30 days; max body 300 KB; fetch timeout 8 s; response `Cache-Control: public, max-age=86400`.
- Failure/oversize/non-image: `302` to the source URL, nothing stored.
- Frontend: `IMAGE_CONCURRENCY = 10`, `NEAR_VIEWPORT = "1200px 0px"`; thumbnail choice `creative_image || creative_proxy || creative_thumbnail`.

## Review Focus
- Wrong/missing signature (403); ad not in the group's cache (404).
- Source link changed after a refresh: re-fetched (src_hash differs).
- Non-facebook.com source never fetched (SSRF guard).
- Fetch fails: redirect, nothing cached.

### Task 1 (backend, `birdy-backend` worktree `.qa-worktrees/ad-thumb`): `services/ad_thumbs.py`
Interfaces: `sign(group_id, ad_id) -> str`; `verify(group_id, ad_id, sig) -> bool`; `needs_proxy(url) -> bool`; `with_proxy(group_id, ads) -> list[dict]` (adds `creative_proxy` path where the chosen source `creative_image or creative_thumbnail` needs the proxy); `async serve(db, group_id, ad_id, fetch) -> Thumb | str | None` where `Thumb(data, content_type)`; str = redirect URL; None = unknown ad.
- [ ] Tests `tests/test_ad_thumbs.py`: sign/verify; needs_proxy true for `https://www.facebook.com/ads/image/?d=x`, false for fbcdn and `https://evil.com/ads/image`; with_proxy tags only proxy-needing ads; serve miss fetches+stores, hit doesn't fetch, changed source refetches, fetch error returns the source URL and stores nothing, oversize returns URL, unknown ad returns None.
- [ ] Run, see fail; implement; run, pass; commit.

### Task 2 (backend): route and payload
- [ ] Tests in `tests/test_ad_thumbs_route.py`: route returns 403 for bad sig, 200 with bytes and cache header for good sig (fetch patched), 302 on failure; `routers/client_groups.py` group payload ads carry `creative_proxy` (use the existing client-groups route test pattern).
- [ ] Implement `GET /api/facebook/ad-thumb/{group_id}/{ad_id}` in `routers/meta.py` (no auth dependency; the signature is the auth), attach `with_proxy` at `"ads": preset_doc.get("ads", [])` in `routers/client_groups.py`. Run full backend tests for touched areas; commit.

### Task 3 (frontend, worktree ops-integrations, branch feat/ads-thumbs)
- [ ] Tests: `gallery-loading` constants (10, `1200px 0px`); AdsGallery card uses `creative_proxy` (prefixed with the API base) when `creative_image` is empty and prefers `creative_image` when present.
- [ ] Implement in `components/campaigns/gallery-loading.js` and `AdsGallery.jsx`; run vitest; commit.

### Task 4: verify and ship
- [ ] Local backend + frontend with a seeded ad whose thumbnail is a facebook.com/ads/image link (fetch cannot reach Facebook with a fake id: confirm the 302 fallback and, with a patched source, the cached 200). Screenshots. Clean up test user. Push both branches, open PRs.
