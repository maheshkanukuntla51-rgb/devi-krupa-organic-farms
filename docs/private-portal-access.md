# Private portal access

Use the existing `owner.html` and `delivery.html` URLs directly; neither is linked from the customer account or public navigation. Business sign-in appears on the respective portal, with no registration or role selection. The existing database role is checked before showing dashboard data; failed role reads deny access. Owner-only invoice navigation is created only after the authorised owner check. An explicit account switch signs out this browser session, and signed-out or changed sessions hide the dashboard. Return-to-tab checks revalidate the user and role. Existing owner tab URLs still work. Password recovery continues through the established account recovery page, then the owner/staff member returns to their bookmarked portal URL.

Static page URLs can be guessed and downloaded; noindex and Netlify no-store headers do not replace authentication. Access to privileged records and changes relies on existing Supabase RLS and role-enforcing RPCs. No new role grants, passwords, jurisdiction restrictions, or live configuration changes. Once an owner verifies an authenticator, the database checks their two-step session for owner access. Browser auth storage is still the existing Supabase persistent session; use sign-out on shared devices.

## Repeatable tests
- `node tests/site-smoke.cjs`
- `node tests/private-portals.cjs`
- `node scripts/build-store.cjs`
- Optional browser test: install Python Playwright and Chromium, then run `python tests/private-portals-browser.py` (set CHROMIUM_PATH to use an existing binary). Uses an isolated authentication fixture and the local dist folder, not real credentials.
- Existing isolated database regression tests cover staff-grant authorisation, orders, billing and customer notification boundaries. No production data or credentials used.

## Delivery staff · 31 December 2026

1. Have the employee [create an account](https://devikrupaorganicfarm.netlify.app/account.html#signup) and confirm the sign-in email once.
2. In [Owner Desk → Delivery team](https://devikrupaorganicfarm.netlify.app/owner.html?launch=owner#staff), enter the sign-in email and choose **Check account**. A match alone grants no permissions. Verify the employee’s identity, tick the confirmation and choose **Grant delivery access** only for the correct person.
3. The employee can sign in directly to [Delivery Desk](https://devikrupaorganicfarm.netlify.app/delivery.html) on their own device. Keep the owner password private.
4. For a demonstration without a staff account, open the [phone preview](https://devikrupaorganicfarm.netlify.app/owner.html?launch=owner#delivery-preview). The screenshots use synthetic assignments and show the route summary and a delivery with photo proof.

The lookup checks the email in Authentication, independent of the editable profile email and street address. Run `node tests/delivery-candidate.mjs` to reproduce the earlier column conflict and verify the correction, role checks and confirmation in a disposable database. Use `python3 tests/private-portals-browser.py` to simulate allowed and denied sign-ins.


## Owner two-step sign-in · 31 December 2026

1. Sign in to [Owner Desk security](https://devikrupaorganicfarm.netlify.app/owner.html?launch=owner#security) from a trusted device. Select **Set up authenticator**. Keep the setup image and key private.
2. Scan the QR code with an authenticator app. When using one phone, open **Show the private setup key** and enter it as a time-based key in the app. Enter the six digits on the farm site. Close setup if interrupted.
3. A successful verification enables the second step. Add a backup authenticator on another trusted device while signed in. Keep a secure recovery method before changing or replacing your phone. Anyone with all devices lost needs a verified administrator-assisted recovery through Supabase. Never share QR codes, keys or sign-in codes with support.
4. Test a fresh owner sign-in in another browser while keeping the original session available. A password alone should lead to the authenticator form. Verify that the code opens the owner dashboard. Test alerts again after enrollment as other sessions can end.
5. On the actual receiving device open [Alerts](https://devikrupaorganicfarm.netlify.app/owner.html?launch=owner#alerts), expand **Sound & device alerts**, enable push if requested and select **Send test alert**. Check the lock screen, then open the alert and verify the correct portal. Provider acceptance alone cannot confirm screen delivery.

The enrollment prompt is optional until the first authenticator is verified. Unverified setup does not block the only owner. The existing database role function requires the verified owner’s current session and token to both carry level two assurance. The same check applies to owner operations reached through row policies or role-checked database functions. Delivery permissions do not change. No passwords or authenticator secrets belong in the repository.

The permission migration removes maintenance, trigger, reference and applicable truncate privileges for the two website roles on 13 existing tables. Ordinary application grants and future table defaults stay unchanged. Review grants whenever adding tables. Supabase's managed leaked-password check requires a paid plan.

Run `node tests/owner-assurance.mjs` for isolated role and session checks. Build the site with `node scripts/build-store.cjs` before `python3 tests/owner-security-browser.py`. The browser test uses the installed Supabase SDK with intercepted requests. It covers setup, cancellation, invalid codes, backup selection and the password recovery form. It does not enroll a real device.
