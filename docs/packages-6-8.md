# Packages 6–8 · prelaunch handover

30 December 2026 · Mancherial · India time

Keep the storefront in registration mode. Publishing this release does not approve commerce. The 26 checkpoints below group the current requirements in the January priority list. “Implemented” describes code with isolated checks. Live customer transactions, legal approval, and physical device tests are separate.

## Package 6

| Checkpoint | In this release | Before launch |
|---|---|---|
| 1. End-to-end tests | Isolated accounts, plans, visits, cash, transfers, credit, invoices and remedies | Test confirmation and recovery emails on the approved host. Reconcile real bank details privately. |
| 2. Security | Private service tables, authenticated functions, role boundaries, restrictive production headers | Enable leaked password protection where supported. Review advisory findings and test staff devices. |
| 3. Load and recovery | 12 local clients, 240 reads, disposable six-table recovery test | Verify full provider backup and restore in a separate project. Measure production capacity separately. |
| 4. Netlify | Allowlisted production build with security headers | Verify deployment and portal URLs in the release report. |
| 5. Domain, HTTPS and redirects | Store links follow the production build origin | Purchase and connect the chosen domain when ready. Add the exact account callback URL in Supabase for each authorized host. |
| 6. Owner launch | Independent launch checks and compliance guards | Requires explicit owner approval. Prices, stock, delivery fee, area, driver and vehicle need real data. |
| 7. Compliance | Private register links applicability to existing document uploads, replacements and history. Review windows at 60, 30 and 7 days. | Check evidence with the appropriate authorities. Alerts are in the dashboard. |
| 8. GST configuration | Private GSTIN format and document matching, HSN, rate and fee controls | Obtain current legal status and CA review. A document match alone cannot prove registration. |
| 9. GST accounting | Server-calculated invoice drafts, exact line credits, cancellation balances and private history. Excel keeps practice documents apart from posted sales, contribution refunds and reversals. | Taxable checkout, official GST invoices and posted tax credit notes remain unavailable pending verified registration, CA review and integration. |
| 10. App identity | Original farm logo and owner replacement, reset, PNG and maskable versions | Verify installed shortcuts and custom logo changes on physical devices. Existing icons may require reinstall. |
| 11. Pickles | Four bilingual listings and 24 editable unpriced packs, with separate illustrative glass-bottle images | Review actual recipe, labels, prices and inventory. |
| 12. Delivery preferences | Customer edits, capture at assignment, assigned driver access for active stops | Enable before assignment. Verify with a staff device. |
| 13. Monthly statements | Private IST periods, purchase and settlement dates, credits used, refunds, savings, closing dues and print | Reconcile opening data before use. |
| 14. Daily summary | Delivered sales, invoices, posted expenses, collections, cash held, pending stops and outstanding balances | Pending counts use current delivery status through the selected day. |

## Package 7

| Checkpoint | In this release | Limit |
|---|---|---|
| 15. Seasonal prebooking | Dated, capacity-limited requests including tomorrow's harvest | No inventory deduction or automatic checkout. |
| 16. Apartment savings | Household target and proposed saving per intake | Verify eligibility and final pricing before a sale. No automatic discount posting. |
| 17. Wholesale | Minimum packs, price estimate and owner decisions | Enquiries only. Conversion to paid bulk orders remains pending. |
| 18. WhatsApp Status | Private captions, product graphics, daily prompt, draft history and manual share or PNG | Review current prices, consent and claims. No automatic posting. |
| 19. Registration QR | Local SVG and PNG encoding the registration page without customer details | All preview codes are for testing. Generate again on the verified permanent host and scan on a second phone before printing. |
| 20. Labels | Configurable bottle and pickle proof with quantity, pricing, ingredients, dates, business details and document check | Have required marks, nutrition, type size and package-specific legal declarations reviewed before commercial printing. |
| 21. Survey | Optional private questions, feedback and one answer per account per version | Republishing starts a new survey. |

## Package 8

| Checkpoint | In this release | Limit |
|---|---|---|
| 22. Know your farm | Owner-published English and Telugu story | Supply approved text. |
| 23. Farm visits | Dated capacity, requests, cancellation and approval | Inform visitors of confirmed arrangements. |
| 24. Attendance | One daily record per delivery staff member and monthly export | Verify recorded hours. |
| 25. Salary | Monthly hours times rate plus adjustment | Private calculation only. No disbursement or statutory deductions. |
| 26. Vehicles and fuel | Distance, litres, maintenance and fuel cost with monthly Excel export | Post actual expenses once in Accounts. |

## Operating guide

1. Use the private Owner Desk → Farm services. Every new optional feature starts off. Review the individual setting before enabling it. The customer app uses the farm logo by default.
2. Add actual licences in Documents. In Farm services → Compliance register link the evidence and record applicability. Resolve pending checks with your adviser. The owner review records an attestation only. It cannot open payments or orders. GST-registered taxable trading is blocked in this version.
3. Publish a single intake per request type. Existing requests keep their references when paused. Resolve requests before opening the next intake. Recheck available stock and eligibility across all intakes. The request list has no financial effects.
4. Confirm the current month before entering staff salary. The dashboard shows the 600 most recent register entries and 500 tax documents. Export and reconcile against source records for longer periods. Keep exports private.
5. For a release use the source revision and the existing Netlify project. Run the tests and build through netlify.toml. Publish only dist. Never publish a project backup or database dump to a public folder.
6. Keep authenticated portal pages out of the customer navigation. Configure Supabase Authentication URL settings with the exact HTTPS account.html path. Test confirmation, password reset, sign-out and the three app shortcuts on the final host.
7. To pause commerce use the existing Owner Desk controls. Retain current orders and reconcile any outstanding payments. A static site rollback cannot restore Supabase data. Take a separate encrypted database and Storage backup through authorized provider access and test recovery before launch.

## Packaging photos

In Owner Desk → Site Settings → Packaging photos, open Compare 49 products. The left photo is the original catalogue illustration and the right photo is a proposed design. Existing custom uploads take priority over either set. This switch starts off. Confirm real packaging, spelling and brand artwork before choosing Show packaging photos. Choose Restore original photos to undo it. Refresh the shop after changing the selection. New WhatsApp Status drafts use this choice. Existing downloads stay unchanged.

There are 34 dry goods with clay bowls, seven vegetarian pickle jars and eight dairy, oil and honey designs. These are AI-generated illustrations. Some label details may vary from the supplied artwork. The separate print proof uses the circular mark from the supplied artwork. Do not use product illustrations as production labels. Vegetables, meat, chicken including live birds and chicken pickle, fish and eggs retain their original photographs. The control does not change the installed app icon.

## Customer FAQs

The homepage and footer link to the public questions. There are 14 bilingual answers at installation. In Owner Desk → Site Settings → Customer FAQs, choose a question or add one. Select a topic, enter both languages, choose whether to include it and check the preview. Use Move up or Move down to order entries. Save private draft keeps public content unchanged. Publish changes replaces the visible list. Deleting a draft item removes it from the website only after publishing. Hide all FAQs immediately hides the public list and links. Show published FAQs restores the last published version and keeps unfinished edits private. Refresh the customer page to verify.

If another device saved a newer version, copy any unsaved text before reloading the saved draft. Never enter customer details, credentials or private account information. Only publish current information. Verify the farm policies before opening the shop.

## Practice invoices and GST adjustments

Open Owner Desk → Payment Settings → GST settings and reports. Review stays off until the owner has a valid registration number and supplies the state and fee treatment. Never enter a made-up GSTIN. Saving the review configuration enables simulations only.

1. Classify products by HSN and tax treatment. Each pack needs a catalogue price. Use the same prices and fee policy the accountant will review.
2. Open New invoice draft. Choose a payment method and the place of supply. Cash on delivery is for single deliveries. A plan repeats the product quantities only. Enter charges, discounts and credits once per invoice.
3. Save the draft and check the item rows. Use Print or save PDF or the Excel draft to share a marked simulation with your adviser. The saved draft retains original prices, rates and GST components even if product settings change.
4. Open Saved drafts and choose an invoice. Under Return items or cancel the remaining balance, select the line and number of packs to credit. A cancellation credits the remaining units and fees. The simulation reduces the payment first, then restores any applied credit. Rounding differences are absorbed over the full quantity. Check the final treatment with the accountant.
5. The GST ledger export separates actual billing records from a second sheet of posted refunds and reversals. It excludes practice documents. The simulation never changes a real order or transfers money.

## Launch and compliance checks

Open Owner Desk → Launch → Refresh checks. Ten rows cover stock, delivery, FSSAI, GST applicability, the saved compliance review, payment settings, staff and vehicles. The owner must still confirm opening. A scheduled date and passing checks never open the store automatically.

1. Add the genuine FSSAI certificate under FSSAI & Documents. Check issue and expiry dates, licence scope and business details independently. The software checks documents on file. It cannot establish legal validity.
2. Select Edit beside GST applicability or Compliance review. In Farm services → Compliance register, review applicable registrations with an adviser. Link valid evidence for each required record. Resolve any item marked Check. Record the basis for an exemption or non-applicability only if it applies. If GST is required, keep sales closed until taxable checkout has been completed and reviewed.
3. Confirm the register after the last change. Return to Launch and refresh. Payment Settings still allows saving receiving details and disabling an existing method while the review is outstanding. Enabling a new method or opening orders requires the database to check the register again. A later expiry blocks new activations. It does not itself close an already open shop. Pause trading and review outstanding commitments promptly if eligibility changes.
4. In Health & upgrades, open Monitoring and recovery settings. Select devikrupaorganicfarm.netlify.app for the current website, save and choose Check now. Automatic monitoring is optional. Target changes clear the previous probe results and close its monitoring incidents. GitHub Pages managed releases and rollback checks require the GitHub preview target. Netlify checks do not change GitHub release history.

## Customer app icon and daily card

- In Owner Desk open Site Settings → Customer app logo, or use [the private shortcut](https://devikrupaorganicfarm.netlify.app/owner.html?launch=owner#app-logo). The page shows the active customer icon. Preview the website logo or a PNG, JPG or WebP and check the padded result. Select Publish app logo to change it. Choose Restore original logo to undo a replacement. The Farm Logo form controls the website header separately. Staff shortcuts keep their distinct icons.
- The Netlify function serves the customer manifest and the iPhone touch icon at stable URLs. Allow up to a minute for cached results. A phone can retain an older installed icon. In Safari, check the preview after removing the old customer shortcut and choosing Share → Add to Home Screen again. For a custom icon, verify on each target device. Rebuilding from source on Netlify includes the function. A static-only copy uses the original icon and attempts replacements in the browser.
- Site Settings → Milk test & daily image opens the [card controls](https://devikrupaorganicfarm.netlify.app/owner.html?launch=owner#daily-highlight). The Homepage tab has a shortcut too. Milk Test displays only a published reading from today in India. Hide card and Restore milk test keep the stored reading, date and images. The separate reading form controls publication. Hiding the card changes what is displayed. Do not enter private information in public settings.
- Daily Quote Image and Other Image store separate pictures. Select a JPG, PNG or WebP up to 5 MB, check the preview, add an accessible description and optionally enter English and Telugu captions. Confirm rights and check the artwork and text for unsupported claims. Publish image replaces the selected slot. An active picture stays up until changed. Removing it hides the card. Hidden pictures do not appear in public responses. Reload saved card discards unsaved edits.

## Payment reconciliation

The [owner report](https://devikrupaorganicfarm.netlify.app/owner.html?launch=owner#reconciliation) starts paused. Open Payment Settings → Payment reconciliation to enable or pause the report separately. Select the invoice month in India time and load remaining pages before exporting Excel. Verified totals include later settlements for that month’s invoices. Compare the payment records with actual bank and cash records independently. Pending handovers, unmatched verifications, delivery receipts and contribution refunds are distinct. No bank feed or automatic verification is implied.

When private GST simulations are enabled and classifications exist, eligible new bills can be compared using their original price snapshots. Current rules are applied to a private draft. This does not change the issued bill, collect tax, file a return or post a credit. Older bills with incomplete snapshots are flagged. Actual GST invoicing and live transaction checks are outstanding.

## Pack prices and stock

In [Owner Desk → Launch → Review pack prices & stock](https://devikrupaorganicfarm.netlify.app/owner.html?launch=owner#pack-review), open the report when needed. Close it to clear the loaded results. It does not update any products, notify customers, open orders or take payment.

1. Start with **Priced but blocked**. A priced pack is an enabled size on an active product with a positive price valid to the paise. Each card lists every problem, including a hidden category, product availability, a zero quantity, missing inventory or missing delivery dates. **Pack ready** describes the catalogue check only.
2. For each product, check **Quantity** before changing public availability. No quantity limit means that sales are not capped by a saved stock count. It does not establish physical availability. Count the packs, use Track quantity and enter the confirmed number if appropriate. Zero stops sales of a tracked pack. A missing inventory record requires investigation.
3. **Price & availability** opens the product editor at the selected size. Review all its other sizes too. The product availability switch affects all its listed sizes. Saving changes can trigger enabled back-in-stock alerts. Use Homepage for a hidden category and Preferred Dates for the calendar. The report itself never saves these changes.
4. Use **Show all packs** to find unpriced or hidden options. Search by English or Telugu product name, size or category. **Export matches to Excel** includes every matching row across pages, with the time of the check in India. Keep this private. Importing an edited spreadsheet is not supported.
5. Use **Refresh checks** after changes and compare the new results with actual stock. The report is a snapshot. Server checks still control whether the shop can open and whether a customer can place an order.
