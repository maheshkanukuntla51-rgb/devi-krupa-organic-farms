# Devi Krupa Organic Farms · 29 December 2026

**Prelaunch registration only.** The owner has not opened ordering or payment collection. Publishing the site keeps this state. The planned launch date does not activate checkout.

## Owner review

Open [Launch](https://maheshkanukuntla51-rgb.github.io/devi-krupa-organic-farms/owner.html?launch=owner#launch) with your owner account. Use Refresh checks after each change. All amounts are in rupees. Dates use India time.

| Item | Status when checked | Next step |
| --- | --- | --- |
| Catalogue | 8 priced packs, 0 orderable | Verify actual stock and prices. Enable the approved category, product and sizes. A tracked pack with zero remaining cannot count towards launch. |
| Scheduled preorders | Mutton and fish each have eight upcoming dates | Review the rolling 28-day calendar under Preferred Dates. Skip holidays individually. Confirm any change with customers who saved the previous dates. |
| Delivery | 2 slots, fee unset, no approved area | Set the actual fee, including 0 if free. Approve the delivery boundary and PIN codes. Test one address inside and one outside the route. |
| Dispatch | No driver or active vehicle | Add a verified driver and the actual vehicle. Check assignment, device alerts, missed stops and proof of delivery with the team. |
| Payments | Bank transfer, UPI and cash off | Keep closed pending approval. Privately confirm the payee, identifier and receiving account in Payment Settings. Reconcile the bank credit before accepting a payment. |
| Documents | No active FSSAI record on file | Check the applicable licence, dates, business details and any organic claim. Keep the original private. The review checks dates only. |
| Authentication | Registration on, one owner | Test signup, confirmation, reset and private uploads on the final host. Confirm that customer and delivery accounts cannot enter Owner Desk. |
| Recovery | Automated monitoring and exports off | Keep a full provider backup of database and uploads. Run an isolated restoration drill, configure independent outage alerts and test a device notification. Decide which optional features to enable. |

## Hosting and sign-in

1. Use the existing [GitHub repository](https://github.com/maheshkanukuntla51-rgb/devi-krupa-organic-farms) with the Netlify production branch set to main. Use the repository root. The build and publish directory are defined in netlify.toml. Deploy previews have checkout disabled. The build emits security headers from the final HTML, including the offline page.
2. Verify HTTPS and the production address on Netlify. Add devikrupaorganicfarm.in after registration and domain verification. Use only the DNS records assigned to this project. Do not redirect an existing working link until the new domain is reachable with a valid certificate. Rebuild after changing the primary address.
3. In [Supabase URL Configuration](https://supabase.com/dashboard/project/vtvephfhepofkqvvsjwz/auth/url-configuration), use the canonical HTTPS site URL and its exact /account.html callback. When the custom domain is primary, allow https://devikrupaorganicfarm.in/account.html. Keep the exact GitHub Pages preview callback only while testing that site. Avoid wildcard redirects.
4. Confirm production email delivery and sender setup. Test a new confirmation email, an expired link, password recovery and sign-out. Review [leaked password protection](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection) and the [database policy advisory](https://supabase.com/docs/guides/database/database-linter?lint=0006_multiple_permissive_policies). Avoid paid plan changes without approval.
5. Use the real devices to check the owner and delivery shortcuts separately. Test a private receipt, subscription and invoice using isolated test data before accepting money. Check that only the intended account can read each record.
6. Review launch checks and then explicitly confirm opening on the final host. If checks fail after opening, pause new orders in Control Centre. Keep accepted payments and deliveries intact. See [Incident recovery](owner-incident-recovery.md).

## What was tested

- The local browser run uses intercepted requests on a simulated HTTPS origin. It checks all 11 HTML pages against the production script policy, phone and desktop layouts, order confirmation and pause controls and calendar edits.
- Disposable database tests cover launch permissions, stock, hidden categories, required delivery setup, concurrent edits and preservation of existing orders. The export exercise restores six simulated tables into empty temporary copies and compares all rows. It covers catalogue, variants, inventory, orders, line items and receipts.
- The build tests check preview isolation, private page headers, build contents and release identifiers. GitHub Pages is the public test site. It does not apply Netlify response headers.
- Full provider restoration, real payout reconciliation, live email delivery, device notifications and production DNS and TLS require separate checks. No real order, payment, account, driver, vehicle, stock amount or licence was created by the test runs.
