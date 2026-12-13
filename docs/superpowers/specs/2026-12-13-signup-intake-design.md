# Signup intake: done-for-you onboarding replaces /register

Status: design approved 2026-12-13 (sections 1-4 confirmed in chat). Plan: `docs/superpowers/plans/2026-12-13-signup-intake.md`.

## Why

New agencies should not set Birdy up themselves (or ask ChatGPT/Claude how to). They create an account, share
whatever they already have (docs, sheets, Looms, a brain dump), Birdy reads it and asks only what's missing, and
the Birdy team connects and personalises the account for them. The sign-up form *is* the registration.

## Design source

- Final designs: https://birdy-onboarding.lovable.app/ (Lovable, built by the team). Every screen was walked on
  2026-12-13 with a test draft ("TEST - design review (ignore)").
- Saved copy of its built JS/CSS (copy, field lists, the 20-item schema, validation messages, admin pages):
  `~/Desktop/Birdy/mocks/signup-intake/lovable-bundle/`. The 20 settings and their fields are in
  `birdySchema-DAT5PH_y.js`; step copy and validation in `s._token-cFOYNqHx.js`; admin detail in
  `admin._id-BrDFsAku.js`; browser text extraction in `extract-PPzMg0gF.js`.
- This replaces the "2-3 HTML mocks" step ([[plans-need-html-mocks]]): the user supplied final designs.

## Decisions (all chosen by the user on 2026-12-13)

| # | Decision | Choice |
|---|---|---|
| 1 | Where the Birdy login is created | First screen: name, email, password |
| 2 | Payment | At first login after the team marks the account "Setup done" (existing Whop plan step) |
| 3 | What the agency sees before it is live | Holding page = the Done screen with a live checklist |
| 4 | How agencies reach the form | One shared link, `/start`; `/register` hidden |
| 5 | Where the team works | Birdy admin console, new Onboarding page |
| 6 | What happens to answers on Finish | Auto-fill what maps cleanly; the rest stays on the intake for the team |
| 7 | How the team is told about a new submission | Slack incoming webhook, env `INTAKE_SLACK_WEBHOOK_URL` |
| 8 | Who pays for the AI reading | Birdy; not charged to the agency's credits |

## 1. What the agency sees

Route `/start` is the single shared link. `/register` redirects to it (keeping `?ref=`); the login page's
"Create account" link points to it.

1. **Create account** — card in the Lovable landing style: name, email, password (min 8, enforced server-side
   too). Calls the existing `/api/register`, logs in; everything after autosaves to the account.
2. **Share** — as designed: three mode cards (Upload or paste a link / Talk or type with dictation / Continue
   without docs), Agency basics (email prefilled from the account and locked; timezone; default currency;
   optional website, phone/WhatsApp), Docs & sheets (chips, drop zone PDF/DOCX/TXT/CSV/XLSX up to 20 MB, link
   field), Videos, Looms & creative (link + label, drop zone PNG/JPG/WebP/GIF/MP4/MOV up to 50 MB),
   "Analyse & continue".
3. **Reading** — two-line progress card ("Opening your website", "Listening to your notes", "Reading <file>",
   "Matching it to Birdy's setup").
4. **Connect your tools** — as designed: Meta (profile link or User ID, how-to-find help, optional email,
   admin-access tick), GoHighLevel (agency name or ID, Invite sent / Set up on kickoff, rough sub-account count),
   Call centre (HotProspector / GHL calls / None; HotProspector → Add API details now / share on kickoff call),
   Optional integrations (Slack workspace URL, report channel, Invite sent / Set up on kickoff; other tools chips
   Calendly, Hyros, Stripe, Google Sheets, Aircall + Other).
5. **Confirm** — as designed: AI summary bullets, sources with Read status, "N of 20 settings found · N left to
   answer · N optional", "Just N to answer" (required gaps, incl. Clients cards prefilled by the AI, with
   "We'll map clients from our tracker on the kickoff call"), "Review your setup" rows (Confirmed / Needs review /
   Default + Edit), "Optional, add what you can" rows (Add), Add another doc or link, consent tick, Finish.
6. **Done (holding page)** — "Intake received", "Birdy isn't live yet…", Connect checklist rows (Meta tester
   invite + Open Facebook requests, GoHighLevel, Slack, HotProspector, Client mapping) tagged Your action /
   Birdy handles / Done. Row status is live (the team sets it from admin).

Returning users: mid-form login resumes the step; after Finish login lands on Done; after "Setup done" the next
login shows the Whop plan step once, then the app. Until "Setup done" the agency can go back and add docs or
edit answers; after it the intake is read-only.

Copy and look changes from the Lovable build:
- Mascot always inside the round frame (`BirdyAvatar`) — Lovable shows it bare on Reading/Confirm
  ([[birdy-mascot-always-framed]]).
- Landing's "No logins needed · ~5 minutes" goes (the first screen now takes a password). Integrations sidebar
  hint becomes "No passwords needed".
- Ported onto the `by` kit and app fonts (`src/components/by/`), same layout, right-hand stepper and copy; not a
  pixel copy of Lovable's Tailwind theme.

New sign-ups no longer see the 9-step `/welcome` wizard. It stays for accounts already mid-setup and for its plan
step.

## 2. Data and backend

**Collection `onboarding_intakes`**, one per user (`user_id` unique):

- `status`: `draft` → `submitted` → `setup_done`. ("Live" is not stored: it is `setup_done` + an active plan.)
- `mode`: `upload` | `talk` | `none`
- `basics`: agency_name, contact_name, timezone, currency, website, phone
- `sources[]`: `{id, kind: file|link|creative|notes, label, description, url?, blob_path?, mime_type, size,
  text?, read_note?, analyzed}`
- `notes`: Talk-or-type text
- `integrations`: meta `{profile, email, admin_access}`, ghl `{agency, connection: invite_sent|kickoff,
  subaccounts}`, call `{tool: hp|ghl|none, hp_mode: now|kickoff}`, slack `{workspace, channel, connection}`,
  `other_tools[]`, `other_tool`
- `clients`: `{rows[], map_on_kickoff}`; row `{id, name, ghl_subaccount, meta_account, budget, status, currency,
  call_tool, targets{cpl, cpa, monthly_wins, monthly_revenue, close_rate, aov}}`, `targets_default`
- `funnel`, `reporting`, `agent` (the Lovable confirm sections)
- `items`: the 20 settings keyed as in `birdySchema` → `{status: missing|partial|answered, value, source[],
  confidence, answered_by: ai|client|team}`
- `summary[]` (AI bullets), `checklist` `{meta_invite, ghl, slack, hp, client_mapping}` → `todo|done|na`
- `consent_at`, `submitted_at`, `setup_done_at`, `analysis` `{status, started_at, error}`, `created_at`,
  `updated_at`

Unknown stored fields are preserved on write. HotProspector key: never stored on the intake — "Add API details
now" runs the existing `/api/hotprospector/connect` check and saves through the normal HotProspector connection;
the key is never sent back to the browser.

**Router `routers/intake.py`** (all routes require login and only touch the caller's intake):

- `GET /api/intake` — load, or create the draft
- `PATCH /api/intake` — autosave a part
- `POST /api/intake/upload-grant` — sign a client upload to a **private** Vercel Blob store (same HMAC grant
  pattern as `services/creatives/upload_grant.py` + `src/app/api/creatives/upload/route.js`; new store; 20 MB
  docs, 50 MB media; grant bound to user, short expiry)
- `POST /api/intake/sources`, `DELETE /api/intake/sources/{id}` — record/remove a file or link. Text is
  extracted in the browser (PDF via pdf.js, DOCX via mammoth, XLSX/CSV via SheetJS; first 60,000 characters),
  as the Lovable build does
- `POST /api/intake/analyse` → background job + `GET /api/intake/analyse/status` polling (pattern of
  `prepare-review`): reads basics, notes, extracted text and the website; fills `items`, `clients`, `summary`;
  output validated against the 20-item schema, anything off-schema dropped; uses the backend's existing LLM
  client (the one the AI setup interview uses)
- `POST /api/intake/finish` — checks consent and required answers, sets `submitted`, runs auto-fill (§3),
  notifies (§3)

**Gate.** The proxy keeps sending held accounts to `/welcome` (`SETUP_PATH`); `/welcome` sends accounts whose
intake is `draft`/`submitted` on to `/start` (except during impersonation). `/start` is open to signed-out users
(account step) and to held signed-in users. "Setup done" marks `users.onboarding.completed = true`, so the
existing `setupHolds` + `planIsCurrent` show only the plan step until a plan exists. Billing checks are unchanged.

## 3. Auto-fill and the admin console

**Auto-fill on Finish**, each through the service that owns the data:

- Account: `users.name`, `agency_name`, `default_currency`, `timezone` (as `/api/onboarding/state` and settings
  already write them).
- Context page cards (`services/agency_context.py`), source `setup`, each line keyed to its intake item so a re-run
  updates instead of duplicating:
  - Agency — niche, core offer, revenue model, revenue goal, team
  - How we work — calling coverage, setters, speed to lead, funnel stage names, reporting wishes, tone, vocabulary
  - Rules — hard-never rules, client exceptions, kill & scale rules, max budget change
  - Targets — North Star with green / target / red lines, sales targets
  - Agency notes — the AI summary and the Talk-or-type text, tagged "From onboarding"
- Media Buying Agent settings: change modes (remove / revive / add → flag / ask / auto), ad decision rules (Birdy
  defaults or own), audit schedule.
- Not auto-filled (need GHL/Meta connected first): clients, connections, Slack reports, custom KPIs. They stay
  on the intake for the team.

**Admin console → Onboarding** (`/admin/onboarding`):

- List: agency, owner email, status (Draft / Submitted / Setup done / Live), "N left to answer", submitted date,
  search. Drafts included so the team can chase stalled sign-ups.
- Detail (Lovable admin layout): sections with Found by AI / Answered by client / Missing per item, recap,
  sources with Download (private blobs streamed through the backend after an admin check), "Run reading again",
  checklist toggles (update the agency's Done page), **Sign in as** (existing audit-logged impersonation; the team
  connects Meta / GHL / HotProspector / Slack and imports clients from inside the account), **Setup done**.

**Notify on Finish:** a message to the team's Slack channel through an incoming webhook in backend env
`INTAKE_SLACK_WEBHOOK_URL` (agency, owner, link to the admin detail; skipped quietly when unset), and a
confirmation email to the agency via the existing SMTP sender (`services/email_service.py`) listing their
checklist (skipped when SMTP is unset).

**AI cost:** the reading (and admin re-runs) is free to the agency — never charged to credits, so a new account
cannot be blocked — and logged to `ai_usage` with feature `intake` so the cost is visible.

**Safety:** auto-fill never activates the Media Buying Agent; it only writes settings. The team turns the agent on
after connecting and checking the account.

## 4. Errors, edge cases, testing

- Autosave retries quietly; on repeated failure, Lovable's "We couldn't save just now. Please try again." and the
  step's button stays disabled until a save lands.
- Unreadable files (scanned PDF, corrupt) still upload with Lovable's read note; files over the cap read their first
  60,000 characters with a note; wrong type or over the size limit is refused in the browser.
- A link that won't open is kept with "Couldn't open, we'll check it before the kickoff"; it never fails the
  reading step.
- Reading fails or passes 90 s → Confirm opens with nothing prefilled ("Nothing to read yet, so we'll go through it
  together below."); the team can re-run it.
- Duplicate email at sign-up → "Already have an account? Log in"; logging in resumes the intake.
- Every intake endpoint checks ownership; upload grants are user-bound and short-lived; downloads are admin or owner
  only; the HotProspector key never returns to the browser.
- Existing accounts (created before this ships) never see `/start`; grandfathering in `/api/onboarding/status`
  stays. Admins never see it. Impersonation skips the intake gate.
- Tests: backend pytest (ownership on every route, status moves, auto-fill writes the right cards/settings and is
  idempotent, off-schema AI output dropped, gate reasons); frontend vitest (step resume, Finish checks). Full local
  run per [[birdy-local-verify-setup]]: register at `/start` → every step with a PDF and an XLSX → Finish → admin
  Sign in as → connect → Setup done → log in again → checkout → app; screenshot every screen against the Lovable
  build ([[verify-with-screenshots]]); delete the throwaway users.

## Out of scope

Per-agency invite links; auto-applying clients, Slack reports and custom KPIs; Google/TikTok ads; reading Loom
videos; OCR for scanned PDFs.
