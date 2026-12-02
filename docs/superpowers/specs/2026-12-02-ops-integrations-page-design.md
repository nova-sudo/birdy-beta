# Agency Ops: Integrations page (short design)

Date: 2026-12-02. Size: small change.

## Why
Hadley (VIP client) couldn't find how to mark a client active/inactive, nor how to change the one tracked campaign shown on the Dashboard. Both controls exist, but only on `/clients/[id]` → Integrations tab, which the Agency Ops screens never point to.

## Goal
In Agency Ops scoped to a client, add an **Integrations** page under the More menu (beside Context) with three stacked cards, built on the new `by` kit:
1. **Status**: Active/Inactive switch → existing `PATCH /api/client-groups/{id}/client-status`.
2. **Campaigns**: tracked-campaign summary + Edit → campaign picker (existing save + Meta refresh behaviour).
3. **Integrations**: Meta, GoHighLevel, HotProspector connection/refresh cards (data calls unchanged from `IntegrationsContent`).

## Non-goals
- No change to what "inactive" does downstream (it hides from lists as today).
- No Integrations page for Media Buyer / Sales Coach.
- No chat-driven status change.

## Approaches
- **A, one scrolling page of three cards (picked by the user).** Matches Context.
- B, status switch in the page header, body holds Campaigns + Integrations. Rejected: goes beyond the three requested items.
- Link out to `/clients/[id]` Integrations. Rejected: the user wants it inside Agency Ops.

## Decisions (my calls, correctable)
- Item shows only for Agency Ops (`ops`) and only when a client is selected; unscoped it is hidden. `MORE_PAGES` is shared, so the item is filtered per section/scope.
- New route `/dashboard/integrations`, `paths.integrations` on the ops config; keeps `client` and `range` in the address via `sectionTabHref`.
- Rebuild `IntegrationsContent` and `MetaCampaignsDialog` UI on `by` (Card, Dialog, Button, Choice); keep API calls. The old `/clients/[id]` page keeps working untouched.
- Status switch is optimistic with rollback and a toast on failure; invalidates the clients cache as the old toggle does.
- Tests: tab visibility rules, status toggle call, campaigns dialog opens from the page.
- Verify with local build and screenshots per the usual checklist.
