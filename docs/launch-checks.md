# Devi Krupa Organic Farms · 31 December 2026

**Prelaunch registration only.** The owner has not opened ordering or payment collection. Publishing the site keeps this state. No opening date is set. Choosing a date leaves checkout closed.

## Operational test results · 31 December 2026

**Keep sales closed.** [Customer registration](https://devikrupaorganicfarm.netlify.app/register.html) is open. The old database policy required a private document even when the form omitted it. The updated rule accepts a signed-in customer's registration with a Google Maps link and no upload. A saved registration records interest only.

| Check | Result | Evidence still needed |
| --- | --- | --- |
| Public site | HTTPS, release agreement, 11 page scripts, portal privacy headers and public registration settings checked | Check the future domain and callback after DNS setup |
| Signup and registration | Simulated confirmation, expired links, sign-in, map validation and registration with an out-of-stock pack passed | Test email delivery to an actual inbox and password recovery on the final host |
| Delivery and payments | The isolated run rejected an outside PIN, wrong total, missing proof and premature dispatch. It handled a missed delivery, reassignment, proof and duty close | Verify real addresses, stock, devices, payee and bank credit |
| Billing | Two simulated invoices matched the test payments. The seven-day bank-transfer trial accepted a corrected receipt and kept seven visits after checkout closed | Check actual transfer records privately before approval |
| Recovery | A fresh in-memory database restored all 98 synthetic tables and retained access restrictions | Verify a provider backup and restoration of the real database and private uploads separately |

## Owner review

Open [Launch](https://devikrupaorganicfarm.netlify.app/owner.html?launch=owner#launch) with your owner account. Use Refresh checks after each change. All amounts are in rupees. Dates use India time.

| Item | Status when checked | Next step |
| --- | --- | --- |
| Catalogue | 8 priced packs, 0 orderable | Verify actual stock and prices. Enable the approved category, product and sizes. A tracked pack with zero remaining cannot count towards launch. |
| Scheduled preorders | Mutton and fish each have eight upcoming dates | Review the rolling 28-day calendar under Preferred Dates. Skip holidays individually. Confirm any change with customers who saved the previous dates. |
| Delivery | 2 slots, fee unset, no approved area | Set the actual fee, including 0 if free. Approve the delivery boundary and PIN codes. Test one address inside and one outside the route. |
| Dispatch | No driver or active vehicle | Add a verified driver and the actual vehicle. Check assignment, device alerts, missed stops and proof of delivery with the team. |
| Payments | Bank transfer, UPI and cash off | Keep closed pending approval. Privately confirm the payee, identifier and receiving account in Payment Settings. Reconcile the bank credit before accepting a payment. |
| Documents | No active FSSAI record on file | Check the applicable licence, dates, business details and any organic claim. Keep the original private. The review checks dates only. |
| Authentication | Registration on, one owner | Test signup, confirmation, reset and private uploads on the final host. Confirm that customer and delivery accounts cannot enter Owner Desk. |
| Recovery | Live monitoring and daily copies on. Separate export verified on 31 December | Keep a full provider backup of database and uploads. Repeat the off-site restore drill regularly. Verify provider recovery and delivery of alerts on an owner device. Decide which optional features to enable. |

## Hosting and sign-in

1. Use the existing [GitHub repository](https://github.com/maheshkanukuntla51-rgb/devi-krupa-organic-farms) with the Netlify production branch set to main. Use the repository root. The build and publish directory are defined in netlify.toml. Deploy previews have checkout disabled. The build emits security headers from the final HTML, including the offline page.
2. Verify HTTPS and the production address on Netlify. Add devikrupaorganicfarm.in after registration and domain verification. Use only the DNS records assigned to this project. Do not redirect an existing working link until the new domain is reachable with a valid certificate. Rebuild after changing the primary address.
3. In [Supabase URL Configuration](https://supabase.com/dashboard/project/vtvephfhepofkqvvsjwz/auth/url-configuration), use the canonical HTTPS site URL and its exact /account.html callback. When the custom domain is primary, allow https://devikrupaorganicfarm.in/account.html. Keep the exact GitHub Pages preview callback only while testing that site. Avoid wildcard redirects.
4. Confirm production email delivery and sender setup. Test a new confirmation email, an expired link, password recovery and sign-out. Review [leaked password protection](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection) and the [database policy advisory](https://supabase.com/docs/guides/database/database-linter?lint=0006_multiple_permissive_policies). Avoid paid plan changes without approval.
5. Use the real devices to check the owner and delivery shortcuts separately. Test a private receipt, subscription and invoice using isolated test data before accepting money. Check that only the intended account can read each record.
6. Review launch checks and then explicitly confirm opening on the final host. If checks fail after opening, pause new orders in Control Centre. Keep accepted payments and deliveries intact. See [Incident recovery](owner-incident-recovery.md).

## Repeat the isolated rehearsal

Use a trusted checkout, Node.js 22 or newer, PGlite 0.3.14 and a read-only PostgreSQL connection configured through the normal psql environment. The schema query reads metadata only. It excludes external HTTP and Vault operations. Keep the schema stream private and use a trusted database. The test creates fresh local roles, mock authentication and storage metadata in memory. It cannot send email, contact a bank, upload a real photo or change settings on the source database.

```sh
set -o pipefail
psql -X -qAt -v ON_ERROR_STOP=1 -f tests/fixtures/operational-schema.sql | node tests/fixtures/operational-journey.mjs
python3 tests/email-verification-browser.py
```

The separate browser test uses Playwright Chromium and the Supabase JavaScript SDK with intercepted requests. In the database test a future stop is moved to the current India date to simulate delivery day. Restore checks cover test rows and storage metadata only. No production backup is taken.

## What was tested

- The local browser run uses intercepted requests on a simulated HTTPS origin. It checks all 11 HTML pages against the production script policy, phone and desktop layouts, order confirmation and pause controls and calendar edits.
- Disposable database tests cover launch permissions, stock, hidden categories, required delivery setup, concurrent edits and preservation of existing orders. The export exercise restores six simulated tables into empty temporary copies and compares all rows. It covers catalogue, variants, inventory, orders, line items and receipts.
- The build tests check preview isolation, private page headers, build contents and release identifiers. GitHub Pages is the public test site. It does not apply Netlify response headers.
- Full provider restoration, real payout reconciliation, live email delivery, device notifications and production DNS and TLS require separate checks. No real order, payment, account, driver, vehicle, stock amount or licence was created by the test runs.

## Email verification and delivery review · 30 December 2026

Use [My Account](https://devikrupaorganicfarm.netlify.app/account.html). A confirmed email and a saved registration are separate steps. If a one-time link has already been opened, sign in with the original password before requesting another link. Select **Complete pre-launch registration** and save the address and product selections. Never share a verification link or a password.

In [Authentication URL Configuration](https://supabase.com/dashboard/project/vtvephfhepofkqvvsjwz/auth/url-configuration), set the Site URL to `https://devikrupaorganicfarm.netlify.app/account.html` and include the same exact URL in Redirect URLs. A localhost fallback can leave an already verified customer on an unreachable page. Keep email confirmation enabled. After a domain change, verify the new HTTPS site and update both settings before switching customer links. Validate the complete flow with a fresh email and a password reset. Confirm that the link returns to My Account, the customer can sign out and back in, and the saved registration is visible in Owner Desk.

In [Launch → Delivery coverage, charges & dispatch](https://devikrupaorganicfarm.netlify.app/owner.html?launch=owner#delivery-review), use **Refresh checks** after edits. Verify the approved map and PINs, then try two locations on opposite sides of the route. A proposed boundary does not activate coverage. Review the fee switch and test amounts just below and at the minimum. Check dates before, during and after time-limited promotions. Estimates exclude coupons and voluntary donations. Prepaid trials and plans include free morning delivery. Confirm a verified driver and active vehicle, then arrange a physical trial of reminders and proof with the team before authorizing launch. The review itself never assigns stops.

The offline email test uses Playwright and the site's pinned `@supabase/supabase-js@2.57.0` client with intercepted network requests. Run `python3 tests/email-verification-browser.py` and `python3 tests/launch-browser.py` with Chromium installed. Use `CHROMIUM_PATH` for a custom executable.

## Opening stock · 30 December 2026

In [Launch → Count opening stock](https://devikrupaorganicfarm.netlify.app/owner.html?launch=owner#opening-stock), a verified owner can record how many whole packs are available before orders open. Check physical stock and the price for each size. Enter the total unsold packs for that size, not the number to add. Enter 0 for none. A blank preserves the saved quantity, including any unlimited setting. Divide any shared supply across sizes first so the same milk or oil is counted only once.

**Review counts** shows just the changes. **Save counts** updates them together. A changed price, pack, reservation or inventory revision can invalidate the batch. If confirmation fails, reload saved quantities before trying again. Check all listed sizes for a quantity limit before marking a product in stock. Availability, ordering, alerts and payments are controlled separately.

The list includes enabled, priced sizes of active products still marked out of stock that have inventory records and no active reservations. Use Inventory for other adjustments, batch details and source notes. Run `node tests/opening-stock.mjs` for the isolated database checks and `python3 tests/launch-browser.py` for the simulated owner workflow.

## Trial and subscription estimates · 31 December 2026

In [Compare orders and prepaid plans](https://devikrupaorganicfarm.netlify.app/owner.html?launch=owner#plan-preview), choose the first delivery day, daily or alternate-day delivery, and the packs required for each visit. Compare one household’s one-time order, 7-day trial and 30- and 90-day plans. The visit list distinguishes the last actual delivery from the end of the term. Reload prices and settings after edits.

Only priced regular sizes in visible categories are included. The preview identifies products marked out of stock or missing a stock limit. Confirm availability separately. Counts cover every scheduled visit. Each example uses a new customer with no credits, coupons, optional contribution or separate bottle deposit. Late payment verification can shift the actual schedule. The in-account reminder depends on a verified active plan, open requests and renewal eligibility. It sends no external message.

Run `node tests/catalogue-combos.mjs` in a disposable environment for the bill, stock reservation, payment approval, reminder and expiry checks. Run `python3 tests/launch-browser.py` for the preview, failed loads, quantities and date selection.

## Private FSSAI and GST checklist · 31 December 2026

Open [Review FSSAI and GST](https://devikrupaorganicfarm.netlify.app/owner.html?launch=owner#compliance) in Owner Desk. You can read all saved decisions while the register is paused. Its 15 suggested categories are prompts. Ask your adviser which apply to your business.

1. In [Private documents](https://devikrupaorganicfarm.netlify.app/owner.html?launch=owner#documents), save the current FSSAI certificate with both issue and expiry dates. Check the original with the issuing authority.
2. Enable the compliance register when ready to record decisions. For GST, record the basis for an exemption or non-applicability. If GST is required, keep sales closed until taxable checkout is supported.
3. Link current evidence for required items. Use **Check** when unsure. Revisit open entries and confirm only after reviewing all applicable requirements. If the documents or register changed in another tab, refresh and review the latest entries before saving.
4. Review expiry dates again before launch. Pausing the register clears confirmation and keeps decisions on file. Confirming a review cannot open orders, publish files or switch on payments or GST.

The checklist helps you keep records. It cannot establish legal compliance. Run `node tests/farm-services.mjs` and `python3 tests/services-browser.py` for the isolated database and simulated Owner Desk checks.

## UPI and bank credit comparison

Open [Owner Desk → Payment reconciliation](https://devikrupaorganicfarm.netlify.app/owner.html?launch=owner#reconciliation) and choose **Try a sample bank comparison**. The fictional example works while reconciliation is paused. The sample includes six credits totalling ₹612. One ₹125 credit matches a verified payment and another ₹72 awaits owner review. The remaining rows illustrate an amount difference, a duplicate, a missing credit and a credit without a receipt for this month.

1. For real records, enable Payment reconciliation when ready. This setting does not enable a payment method. Pick the invoice month in India time, choose **Review payments** and load every page.
2. Open **Compare UPI and bank credits**. Copy the reference and rupee amount for incoming credits associated with these invoices, including any later settlements. Use a tab or comma between columns. Keep the original leading zeros and punctuation. Use up to two decimal places without thousands separators. Exclude names, bank details, withdrawals, refunds and cash.
3. Compare up to 2,000 credits together. Use complete sets for the invoice month. Duplicate checks span only the pasted rows and loaded receipts. A missing credit can also mean a date range or reference was wrong. Check unmatched credits against other months and the unallocated payments figure.
4. Confirm each credit in the actual bank record before deciding in Orders. A matching pending receipt still needs independent approval. Only the existing manual review can change a payment. No money moves during this comparison.
5. The website does the comparison in your tab. It checks saved invoice and receipt records with Supabase. Pasted data is excluded from requests, the Excel report and browser storage. Results show only reference endings. Choose **Clear comparison** or close the section to clear the display. Clear your clipboard separately on shared computers.

For isolated tests use `node tests/bank-review.mjs`, `node tests/farm-services.mjs` and `python3 tests/services-browser.py` after building the production files.
