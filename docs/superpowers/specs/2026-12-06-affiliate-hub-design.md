# Affiliate Hub (build)

Approved 2026-12-06: layout A for affiliates, C's table for admins; admins invite.

## Data
- Source of truth: each Whop payment's `affiliate_fee` line (`Affiliate payout (@name)`).
  Whop's own affiliate totals stayed at $0 in sandbox after paid sales, so they are not used.
- Birdy keeps one row per payment (`affiliate_sales`) and recomputes every figure from it.
  Refunded payments count for nothing (clawback itself is unconfirmed with Whop).
- "Still paying": a referred buyer whose latest sale is under 35 days old.

## Pages
- `/affiliate`: for invited accounts only (matched on login email). Account menu links to it.
- `/admin/affiliates`: table of all affiliates, invite, remove, export CSV.

## Not included
- Custom commission rates: a plan override made Whop's sandbox answer 500 at payment.
- Names of referred customers on the affiliate's page; payout history.
