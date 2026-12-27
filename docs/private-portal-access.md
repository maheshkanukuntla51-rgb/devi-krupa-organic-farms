# Private portal access — development implementation

Use the existing `owner.html` and `delivery.html` URLs directly; neither is linked from the customer account or public navigation. Business sign-in appears on the respective portal, with no registration or role selection. The existing database role is checked before showing dashboard data; failed role reads deny access. Owner-only invoice navigation is created only after the authorised owner check. An explicit account switch signs out this browser session, and signed-out or changed sessions hide the dashboard. Return-to-tab checks revalidate the user and role. Existing owner tab URLs still work. Password recovery continues through the established account recovery page, then the owner/staff member returns to their bookmarked portal URL.

Static page URLs can be guessed and downloaded; noindex and Netlify no-store headers do not replace authentication. Access to privileged records and changes relies on existing Supabase RLS and role-enforcing RPCs. No new role grants, passwords, jurisdiction restrictions, or live configuration changes. MFA is not yet enforced; this requires a separate enrollment and backend AAL policy implementation. Browser auth storage is still the existing Supabase persistent session; use sign-out on shared devices. Do not publish until verified against staging authentication and hosting.

## Repeatable tests
- `node tests/site-smoke.cjs`
- `node tests/private-portals.cjs`
- `node scripts/build-store.cjs`
- Optional browser test: install Python Playwright and Chromium, then run `python tests/private-portals-browser.py` (set CHROMIUM_PATH to use an existing binary). Uses an isolated authentication fixture and the local dist folder, not real credentials.
- Existing isolated database regression tests cover staff-grant authorisation, orders, billing and customer notification boundaries. No production data or credentials used.
