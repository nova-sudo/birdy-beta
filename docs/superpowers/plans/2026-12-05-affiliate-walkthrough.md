# Affiliate walkthrough mock: implementation plan

> For agentic workers: use superpowers:executing-plans. Steps use checkboxes.

**Goal:** Replace `mocks/affiliate-hub/index.html` with a guided five-step walkthrough of the affiliate flow whose last step holds the existing A/B/C hub mocks, then republish the artifact.

**Architecture:** One static HTML file. A header with a five-step tracker, a stage that shows one step at a time (steps 1-4: a "screen" panel on the left, a plain-words explanation column on the right; step 5: the current hub mocks with their A/B/C and Affiliate/Admin switches), and a Back/Next footer. Built by a small script that reuses the existing hub markup, CSS and JS verbatim.

**Tech stack:** HTML, CSS, vanilla JS; Poppins/Inter from Google Fonts; the framed mascot PNG.

**Spec:** `docs/superpowers/specs/2026-12-05-affiliate-walkthrough-design.md`

## Global constraints
- Self-contained page plus `birdy-mascot.png`; publishable as an artifact (no other remote loads).
- Example people and numbers carry a visible "Example data" tag.
- No referred-customer list, no payout history, no "paid" status anywhere.
- Tables left-aligned and scrolling inside their card; mascot only in the round frame.
- Back/Next buttons plus left/right arrow keys; `prefers-reduced-motion` respected.
- Status badges exactly: "Built", "Built and tested", "Tested in Whop's test mode", "Not built yet".

## Review focus
- Narrow window (about 1100px): the screen panel and explanation column must not overlap or clip.
- First step: Back is disabled; last step: Next is disabled.
- Arrow keys must not hijack typing in the hub's search boxes.
- Hub switches (A/B/C, Affiliate/Admin) still work inside step 5 and the chart still draws when step 5 is shown after load.

## Task 1: Build the page
**Files:** create `/private/tmp/claude-501/s/496551161032/scratchpad/build_walkthrough.py` (throwaway); rewrite `mocks/affiliate-hub/index.html`.
**Interfaces:** step content lives in a `STEPS` array in the page script: `{title, plain, birdy, whop, status, statusKind, detail}`; `go(n: 1..5)` shows a step and updates tracker, footer and URL hash (`#step-1` ... `#step-5`).
- [ ] Copy the current file to `index.hub.html` as the source of the hub markup, CSS and JS.
- [ ] Script assembles the new file: keep the CSS and sprite; rename `.mockbar` to `.hubbar`; wrap the three `.opt` sections in step 5; add the header, steps 1-4 screens, explanation column, footer and `go()`.
- [ ] Run the script; open the page.

## Task 2: Verify
- [ ] Screenshot each step and both hub views at 1512px and about 1100px; fix overlaps.
- [ ] Check the Review focus items by hand; confirm `go(1)` shows Back disabled and `go(5)` shows Next disabled.
- [ ] The design hook reports no new findings.

## Task 3: Publish
- [ ] Stage `index.html` and the resized mascot; publish with `publish_files` to slug `e9878fe2-ca23-424d-8d90-a2c3d46385f8` (read the current version first).
- [ ] Give the user the link.
