# Affiliate Hub walkthrough (mock) — short design

Status: awaiting approval. Branch `feat/affiliate-hub`. Not committed.

## Intent
The boss approved "straight to Whop" for the affiliate program but has not seen how the whole thing works. The user (who owns the work) said they don't fully understand the flow either. The page must show the boss, step by step, what the program is, who does what, and what is built, and still let them pick a hub layout (A, B or C).

## Approaches
1. **Guided walkthrough (picked by the user).** One page, five steps with Next/Back, following one example referral. Each step: the screen a person sees, one plain sentence, a "Birdy does / Whop does" line, a status badge.
2. One long annotated page. Easier to print, reads like documentation, layouts buried at the bottom.
3. Flow diagram plus the current mocks. Fastest, but shows who acts and not what anyone sees.

## The five steps (example people are labelled "example")
1. **Sam shares a link.** Screen: the link field in the Affiliate Hub. Whop makes the link from Sam's username; Birdy shows it. Status: built.
2. **Jo clicks it.** Screen: Birdy's sign-up page opened from the link. Birdy remembers Sam's name for 30 days. Status: built and tested.
3. **Jo signs up.** Birdy saves "referred by Sam" on Jo's account. Status: built and tested.
4. **Jo pays for a plan.** Birdy opens the Whop checkout with Sam attached; Whop takes the payment and works out Sam's 30%. Status: credit proven in Whop's test mode ($3.00 on a $10 test payment); the final purchase through Birdy's own flow still needs one retry.
5. **Sam sees it.** The Affiliate Hub, with an Affiliate/Admin switch and the A/B/C layout switch (the existing mocks, refined). Whop pays Sam 30 days after each payment; Birdy never holds the money. Status: hub not built; payouts can't be tested in test mode.

Admin appears inside step 5 as its own view: set the default or a custom rate, see every affiliate, see what is owed.

## Goals
- A first-time viewer can say what an affiliate is, what they earn and who pays them after two minutes.
- Every step carries an honest status; nothing looks live that isn't.
- Layout choice (A/B/C) is made on the last step with the walkthrough's context.

## Non-goals
- No app code, no backend, no real data. Static mock only.
- No mobile layout.
- Not a replacement for the spec; the build plan comes after a layout is picked.

## Anti-goals (a failure even if it renders)
- Showing a list of referred customers or a payout history: Whop provides neither.
- Sample numbers that could be mistaken for real earnings (must be labelled "example").
- A "paid" state anywhere; payouts are untested.

## Constraints
- One self-contained HTML page plus the framed mascot image; publishable as an artifact (CSP: only Google Fonts and inline script/CSS).
- Birdy's existing look: Inter + Poppins, purple accent, tables left-aligned and scrolling inside their card, mascot only inside the round frame.
- Impeccable craft floor: contrast, padding, real icons, no card grids as structure, no eyebrows, no hero-metric tiles.
- Keyboard: Next/Back buttons plus left/right arrow keys; reduced-motion respected.

## Decided by the user
- Approach 1 (guided walkthrough).

## My calls (check these)
- Five steps, one example referral (Sam refers Jo), shown in plain words.
- Status badges: "Built", "Built and tested", "Tested in test mode", "Not built yet".
- Final step reuses the existing A/B/C hub mocks inside the walkthrough rather than a separate page.
- Replaces the current `mocks/affiliate-hub/index.html` and republishes the same artifact.

## Left to the builder
Exact wording of each step, example names and numbers, and the transition between steps.
