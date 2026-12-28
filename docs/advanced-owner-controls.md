# Advanced Owner Desk Control Centre — staged implementation

Open the existing private owner link and choose **Control Centre** (or bookmark owner.html#controls). There is no customer-facing Owner Desk link. The existing Launch tab is still the only supported UI for opening the store; the new Control Centre can close it immediately, without opening it accidentally. Changes to other switches never open global checkout.

## Working controls

- Global pause: stops new requests and pending approvals using the existing ordering gate and a final approval trigger serialized against the settings row. Approved payments, invoices, deliveries, skips, credits, proof and reconciliation remain in their normal workflows.
- Independently pause one-time requests and new subscription/trial/renewal requests. The two flags block new requests in the server RPCs after idempotency lookup, and insert guards protect other pending request paths. No existing subscription deliveries are stopped.
- Pre-launch interest registration: uses the existing database flag and registration validation.
- Coupon master switch: stops new claims, hides the available coupon list, preserves individual codes, reservations and historic invoice discounts.
- Future loyalty earning switch: stops new reward promises but retains configured values, previous promises and already earned redeemable balances. Amounts remain editable in Rewards & Coupons.
- UPI/bank/COD switches: new method selection and approval are controlled by existing payment settings; enabling UPI or bank requires valid receiving details. Existing approved receiving instructions and driver cash owed/handover remain unchanged. Turning off all payment methods may prevent new payable requests; there are no automatic refunds or debits.
- Public maintenance notice (240 characters maximum, displayed as plain text on customer pages). Independent from ordering; never enter private information.
- Owner-only recent change history with actor ID and UTC timestamp stored, display dates in IST. Captures changes to the listed switches also made through existing Launch, Site Settings and Payment Settings. Audit rows are read-only for authenticated owners; customers/staff cannot read or mutate them. Logs contain allowlisted values only, no bank details or customer records.
- Readiness results and downloadable redacted point-in-time status report. This is not external monitoring, backup recovery or autonomous bug repair.

The new master flags for **existing** capabilities default on to preserve current behaviour and do not enable closed ordering, disabled COD, unconfigured rewards or disabled coupons. New optional modules (spin wheel, gifts, FSSAI, handling/surge/donation, etc.) are not presented as nonfunctional switches; each needs its own implementation and enforcement before adding it here.

## Staged database upgrade and deployment

Migration: `supabase/migrations/20261228003750_advanced_owner_controls.sql` (generated with the local Supabase CLI). It extends the existing shared settings table, replaces the two verified current request functions with minimal gate changes, creates owner-only RPCs, and adds an RLS-protected audit history. It also narrows the existing settings-table client grants to public read and RLS-protected authenticated update, removing unnecessary truncate/trigger/reference privileges. Owner changes use expected revisions; stale or interrupted saves require refreshing the authoritative state. Only local fixtures were modified. The live Supabase project and main branch are not modified.

Before deployment, apply and verify the migration on a staging Supabase project with the full production schema and RLS, run database advisors there, test actual owner/customer/delivery accounts, validate existing approved-order payment and cash-handover paths, and verify the public notice and owner control UI. Apply migration first, then publish the matching website build. An unavailable migration causes the new controls to fail closed and the legacy Launch and Payment Settings tabs remain available.

## Repeatable tests

- `node tests/site-smoke.cjs`
- `node tests/private-portals.cjs`
- `node tests/installable-site.cjs`
- `node tests/owner-controls.mjs` (requires the PGlite package, runs in memory and uses synthetic test accounts).
- `node tests/cash-on-delivery.mjs`, `node tests/business-books.mjs`, `node tests/customer-inbox.mjs` (existing isolated regressions).
- `node scripts/build-store.cjs`
- `CHROMIUM_PATH=/path/to/chromium python tests/owner-controls-browser.py` (optional Playwright; mocked auth and database; mobile and desktop; no real credentials).

The local PGlite tests are not a substitute for Supabase staging migration/advisor checks. Production launch remains pending.
