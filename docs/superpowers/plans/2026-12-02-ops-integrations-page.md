# Agency Ops Integrations Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an Integrations page under More in client-scoped Agency Ops with a status switch, a campaigns selector and the integration cards, on the `by` kit.

**Architecture:** A new `integrations` page in the ops section config, shown in the More menu only for ops with `?client=` set. The page is a new `IntegrationsTab` (sibling of `ContextTab`) made of three `by` cards. The old `/clients/[id]` page and its `pd-*` components stay untouched; the new cards call the same endpoints.

**Tech Stack:** Next.js app router, React, SWR, Tailwind `by-*` tokens, Radix via `@/components/by`, vitest + testing-library.

**Spec:** `docs/superpowers/specs/2026-12-02-ops-integrations-page-design.md`

## Global Constraints

- New UI imports only from `@/components/by` (never `@/components/ui`, `pd-*` classes, or `ds`).
- Tables/lists left-aligned, numbers too.
- Mascot only inside `BirdyAvatar`; this page needs none.
- Endpoints (unchanged): `PATCH /api/client-groups/{id}/client-status` body `{client_status: "Active"|"Inactive"}`; `PATCH /api/client-groups/{id}/meta-campaigns` body `{campaign_ids: string[]|null}`; `POST /api/client-groups/{id}/refresh/{meta|ghl}`; `GET /api/client-groups/{id}/refresh-status`; `GET /api/facebook/adaccounts/{adAccountId}/campaigns`.
- Status compared with `normalizeStatus`/`isActive` from `@/lib/client-status`.
- Integrations item appears for `ops` only, and only when `client` is in the address.
- Build with `NEXT_PUBLIC_API_URL` set when verifying locally (it otherwise hits the deployed API).

## Review Focus

- Group missing `meta_ad_account_id` (Meta not connected): Campaigns card shows "Meta is not connected", no Edit button.
- Lowercase stored status ("active"): switch reads On.
- Status save fails (network/500): switch returns to its previous position and a toast says so.
- Shared ad account (`meta_scope.shared`): "All campaigns" option hidden, empty selection can't be saved (as the old dialog).
- Opening `/dashboard/integrations` with no `?client=`: page shows "Pick a client" state, no crash.

---

## File Structure

- Modify `src/components/agency/sections.js` — `paths.integrations` on ops only.
- Modify `src/components/agency/tabs.js` — `MORE_PAGES` entries gain `sections`/`scoped`; add `morePagesFor`.
- Modify `src/components/agency/section-more.jsx` — use `morePagesFor`.
- Create `src/app/dashboard/integrations/page.jsx` — route.
- Create `src/lib/client-integrations-api.js` — status, campaigns, refresh calls.
- Create `src/components/agency/integrations/use-refresh.js` — refresh polling hook.
- Create `src/components/agency/integrations/status-card.jsx`, `campaigns-card.jsx` (+ dialog + picker), `provider-cards.jsx`.
- Create `src/components/agency/integrations-tab.jsx` — page.
- Tests beside each in `__tests__/`.

---

### Task 1: Menu entry, config and route

**Files:**
- Modify: `src/components/agency/sections.js` (ops `paths`), `src/components/agency/tabs.js:23`, `src/components/agency/section-more.jsx`
- Create: `src/app/dashboard/integrations/page.jsx`
- Test: `src/components/agency/__tests__/section-more.test.jsx`

**Interfaces:**
- Produces: `morePagesFor(section: SectionConfig, clientId: string|null): {value:string,label:string}[]`; `OPS_SECTION.paths.integrations === "/dashboard/integrations"`; page renders `<IntegrationsTab />` (from Task 6, `@/components/agency/integrations-tab`).

- [ ] **Step 1: Write failing tests** in `section-more.test.jsx`:
  - `ops, search "client=g0"` → menuitems `["Context","Integrations"]`, Integrations href `/dashboard/integrations?client=g0`.
  - `ops, search ""` → `["Context"]`.
  - `BUYER_SECTION, search "client=g0"` → `["Context"]`.
  - `OPS_SECTION, tab="integrations"` → trigger button named "Integrations" with `data-pill-current`.
- [ ] **Step 2:** Run `npx vitest run src/components/agency/__tests__/section-more.test.jsx`; expect FAIL.
- [ ] **Step 3:** Implement. `MORE_PAGES` becomes `[{value:"context",label:"Context"},{value:"integrations",label:"Integrations",sections:["ops"],scoped:true}]`; `morePagesFor` keeps a page when `!sections || sections.includes(section.key)` and `!scoped || clientId`. `SectionMore` reads `client` from `useSearchParams`, lists `morePagesFor(section, client)`, and `current` is found in the full `MORE_PAGES` (so the label shows even if unscoped). Add `integrations` to ops `paths`. Page file mirrors `app/dashboard/context/page.jsx` (Suspense around `<IntegrationsTab />`).
- [ ] **Step 4:** Rerun the test; expect PASS (existing tests still pass).
- [ ] **Step 5:** Commit `feat(ops): Integrations entry in the More menu`.

### Task 2: API helpers and refresh hook

**Files:**
- Create: `src/lib/client-integrations-api.js`, `src/components/agency/integrations/use-refresh.js`
- Test: `src/lib/__tests__/client-integrations-api.test.js`

**Interfaces:**
- Produces: `setClientStatus(groupId, status): Promise<void>` (throws `Error` on non-OK); `saveMetaCampaigns(groupId, ids): Promise<{converted?: {name:string}[]}>` (throws with server `detail`); `startRefresh(groupId, which: "meta"|"ghl"): Promise<void>`; `useRefresh(group, onDone): {status:{meta,ghl}, progress, errors:{meta,ghl}, start(which), markRunning(which)}` — port of the polling in `IntegrationsContent.jsx:153-240` (5 s interval, same toasts via `sonner`).

- [ ] **Step 1: Failing tests** with `apiRequest` mocked: `setClientStatus("g1","Inactive")` sends PATCH to `/api/client-groups/g1/client-status` with `{"client_status":"Inactive"}`; rejects on `{ok:false}`; `saveMetaCampaigns` rejects with the body's `detail`.
- [ ] **Step 2:** Run; expect FAIL.
- [ ] **Step 3:** Implement the three functions with `apiRequest` from `@/lib/api`, and `useRefresh` by moving the old polling logic (not editing the old file).
- [ ] **Step 4:** Run; expect PASS.
- [ ] **Step 5:** Commit `feat(ops): client integrations api helpers`.

### Task 3: Status card

**Files:**
- Create: `src/components/agency/integrations/status-card.jsx`
- Test: `src/components/agency/integrations/__tests__/status-card.test.jsx`

**Interfaces:**
- Consumes: `setClientStatus`, `isActive`/`normalizeStatus`.
- Produces: `StatusCard({ group, onChanged })` — `Card` with title "Status", sentence "Inactive clients drop out of client lists and totals.", a `Switch` (`aria-label="Client is active"`).

- [ ] **Step 1: Failing tests:** (a) group `client_status:"active"` renders switch checked; (b) click calls `setClientStatus("g1","Inactive")`, switch unchecked, `onChanged` called; (c) when it rejects, switch returns checked and a toast error fires (`sonner` mocked).
- [ ] **Step 2:** Run; expect FAIL.
- [ ] **Step 3:** Implement with local optimistic state; disable while saving.
- [ ] **Step 4:** Run; expect PASS.
- [ ] **Step 5:** Commit `feat(ops): status card`.

### Task 4: Campaigns card, dialog and picker

**Files:**
- Create: `src/components/agency/integrations/campaigns-card.jsx`, `campaigns-dialog.jsx`, `campaign-picker.jsx`
- Test: `src/components/agency/integrations/__tests__/campaigns-card.test.jsx`

**Interfaces:**
- Consumes: `saveMetaCampaigns`; `campaignsSummary`, `unassignedText` from `@/lib/meta-scope`.
- Produces: `CampaignsCard({ group, onSaved })`; `CampaignsDialog({ open, onOpenChange, group, onSaved })`; `CampaignPicker({ adAccountId, groupId, value, onChange, required })` — same props and behaviour as `MetaCampaignPicker` (search, "All campaigns" row hidden when `required`, rows claimed by other clients disabled and labelled "Used by {name}", "Removed in Meta" rows, "{n} of {total} selected") using `Checkbox`, `TextField`/`SearchField`, `Skeleton`, `Notice` from `by`.

- [ ] **Step 1: Failing tests:** (a) card shows `campaignsSummary(meta_scope)` ("1 of 12") and an Edit button; (b) no `meta_ad_account_id` → text "Meta is not connected", no Edit button; (c) Edit opens dialog, picker fetches `/api/facebook/adaccounts/act_1/campaigns` (mocked), ticking a row and Save calls `saveMetaCampaigns("g1",[ids])` then `onSaved`; (d) shared scope: no "All campaigns" row, Save disabled with empty selection; (e) unassigned campaigns show "{n} unassigned campaigns" with an Assign button opening the dialog.
- [ ] **Step 2:** Run; expect FAIL.
- [ ] **Step 3:** Implement. Dialog resets to the stored selection only on closed→open (the old dialog's rule, see `MetaCampaignsDialog.jsx:27-37`). Save shows the same toasts as the old one ("Campaigns saved — Meta data is refreshing", converted-group info).
- [ ] **Step 4:** Run; expect PASS.
- [ ] **Step 5:** Commit `feat(ops): campaigns card and picker on the by kit`.

### Task 5: Provider cards

**Files:**
- Create: `src/components/agency/integrations/provider-cards.jsx`
- Test: `src/components/agency/integrations/__tests__/provider-cards.test.jsx`

**Interfaces:**
- Consumes: `useRefresh` (Task 2).
- Produces: `ProviderCards({ group, onRefreshed })` — three `Card`s: GoHighLevel (Location, Location ID), Meta Ads (Account, Account ID, Currency), HotProspector (Group ID; refresh button shows toast "HotProspector refresh coming soon"). Each shows a `Pill` Connected / Not connected, "Last refresh" (`toLocaleString`, "Never"), and an "Invalidate & refresh" `Button` for Meta and GHL; Meta shows progress text from `useRefresh().progress`.

- [ ] **Step 1: Failing tests:** (a) connected flags derive from `ghl_location_id`, `meta_ad_account_id`, non-empty `hotprospector`; (b) unconnected card shows "Not connected" and no refresh button; (c) clicking Meta refresh calls `startRefresh("g1","meta")` and the button shows "Refreshing…" and is disabled.
- [ ] **Step 2:** Run; expect FAIL.
- [ ] **Step 3:** Implement using the brand icons from `@/lib/icons` (`ghlIcon`, `metaIcon`, `hpIcon`) via `next/image` as the old cards do.
- [ ] **Step 4:** Run; expect PASS.
- [ ] **Step 5:** Commit `feat(ops): integration cards on the by kit`.

### Task 6: The page, verification

**Files:**
- Create: `src/components/agency/integrations-tab.jsx`
- Test: `src/components/agency/__tests__/integrations-tab.test.jsx`

**Interfaces:**
- Consumes: Tasks 1–5; `SectionHeader`, `PAGE`, `scopedSubtitle`, `resolveSection`, `useSectionTabs`, `useClientGroups`, `sectionTabHref` as `context-tab.jsx` uses them.
- Produces: `IntegrationsTab()` — header (tabs, `more={<SectionMore section tab="integrations"/>}`), then `StatusCard`, `CampaignsCard`, `ProviderCards` stacked in a `max-w-[1180px]` column; `onChanged`/`onSaved`/`onRefreshed` call `useClientGroups().invalidate`. No `client` → `EmptyState` titled "Pick a client" with text "Integrations are set per client. Choose one from the client switcher." Client not found yet → `Skeleton`s.

- [ ] **Step 1: Failing tests** (mock navigation, groups, as in `context-tab.test.jsx`): (a) with `client=g0` the three cards render under the heading names Status / Campaigns / Integrations; (b) without `client` the "Pick a client" state renders and none of the cards; (c) the More trigger reads "Integrations".
- [ ] **Step 2:** Run; expect FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run full suite `npm test`; expect all PASS.
- [ ] **Step 5:** Verify in the real app: build with `NEXT_PUBLIC_API_URL` pointing at local, log in with a test user (localStorage session), open Agency Ops scoped to a client, screenshot More menu + page (and the campaigns dialog); toggle status and confirm it persists after reload; confirm unscoped menu has no Integrations. Clean up any test user created.
- [ ] **Step 6:** Commit `feat(ops): Integrations page`.
