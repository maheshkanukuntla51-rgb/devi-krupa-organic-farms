# January 1, 2027 launch priorities

January 1 remains a target pending launch checks. January 4 is the handover target.

## December 29 progress

- [Package 6 launch checks](launch-checks.md) cover hosting, owner setup, checkout eligibility and recovery. Keep registration separate from approval to take orders.

- Package 5 adds owner product margins, accounting for partial deliveries and matched refunds, nine website checks, incident handling, local file verification and compatible preview release controls. The switches start off. Before launch, verify real unit costs, external outage alerts, a separate full backup, a restoration exercise and production hosting recovery. See the Package 5 guide in README.

- Package 4 uses existing private complaints, invoices, credit and one-time checkout. Isolated tests cover role separation, a weekly box, inventory, duplicate requests, skipped visits, refund approval and recorded fulfilment. Customer care is under Owner Desk. Review the 24-hour example window and 20:00 India cutoff before publishing.

- Package 2 is ready for review under Owner Desk → Homepage. The preview separates the catalogue into sections. Product photos stay unchanged. Lists and in-site refill reminders start paused. The isolated homepage tests cover owner edits, customer privacy, blocked purchases, preserved prepaid deliveries and opt-in reminders.
- Package 1 is ready for owner review under Farm operations. All five features start paused. The two farm operations tests cover roles, reconciliation, purchase reversals, skipped deliveries, planning, material balances, QR publication and withdrawal, exports and Telugu. Test data stays isolated. Verify physical quantities and the final QR host before use.
- Purchase Management is ready for owner review. Check supplier bills, pack tracking and cost treatment before enabling it. Verify opening balances and real stock separately.
- Supplier Management is ready for owner review. Changes start paused. Verify real supplier terms, start dates and opening dues before recording payments.
- Emergency extra milk has a separate one-time checkout with per-customer limits, notice periods and owner approval. Leave it off until milk rates, stock, dispatch times and payment methods are configured.

- The GitHub Pages preview includes Family Essentials, product disclosures and labels, bottle deposits and Fresh Harvest. Database tests used isolated customer and payment fixtures. No real deposits or orders were created.
- The vacation preview and early-return control are covered by the schedule, credit and mobile tests. Verify the deployed switch before enabling it.
- No eligible pack was ready for ordering when checked. Configure actual prices, availability and inventory. No payment method was enabled, and no delivery staff account was assigned. Confirm the required licence records and complete the hosting, security and recovery checks before business launch.

## P0 — launch blockers
- Check the English and Telugu disclosure in About, the catalogue and footer. Verify any organic claim against a current product certificate before publication.
- Configure real family boxes only after stock and pack prices are confirmed. Verify the customer checkout on the production host.
- Verify authentication, owner/staff permissions, catalogue pricing and stock, delivery coverage, order and subscription flows, manual payments, invoices and dispatch.
- Verify owner emergency controls, essential error monitoring, backup and tested recovery, mobile and desktop security checks.
- Configure Netlify, owner-purchased domain devikrupaorganicfarm.in, HTTPS and authentication redirects.
- Keep ordering closed until owner approval and all critical checks pass.

## P1 — prelaunch implementation sequence

- Second: Homepage product realignment and owner-controlled category management: independent, consistently styled scrolling sections for every category, including future categories; spices before meat. Owner-only category and product ordering, bilingual category names, whole-category visibility, cover image upload/replacement/removal, preview and reset. Hidden categories must disappear from public browsing and new purchase paths while preserving existing orders and paid subscriptions. Verify mobile layout, permissions and checkout enforcement before launch.

- Verify batch dates and reconcile quantities against physical stock before enabling any deductions. Expiry alerts appear in Owner Desk. Device notifications in Package 3 are paused pending physical checks.
- Keep incomplete optional features disabled.

- Preserve all existing product photographs during layout changes; cover image is separate.
- Owner Master Controls prelaunch requirement: private new-order alerts, registration, payment submission, subscription, emergency milk, cancellation, complaint, stock/expiry and delayed delivery alerts; independent sound and device push preferences, permission handling, secure owner-only subscriptions, deduplication, mobile and laptop testing including supported installed iPhone web apps. Keep customer alerts separate. No push delivery claims until tested.

## P2 — remaining upgrades, no scope removed
- Product profit, production planning, QR/batch tracking, packaging inventory, seasonal prebooking, apartment orders, wholesale, know your farm, farm visits, staff attendance/payroll, vehicle/fuel reports.
- Advanced maintenance centre: bug reports, sanitized error logging, health monitoring, alerts, incident status, diagnostics, backup verification, safe recovery and release history.
- Website upgrade management: owner-approved tested releases, optional scheduling, preflight checks, backup, deployment health checks and compatible rollback. Never expose deployment credentials to browser clients or automatically restore stale business data.

## Competitive feature additions

- Prelaunch: include private delivery-agent reminders for each overdue assigned stop, configurable repeat interval and owner escalation until delivered or formally resolved; include freshness complaint replacement/refund request workflow with owner approval and published policy. Do not promise automatic refunds.
- Extend existing subscription controls with next-delivery quantity changes and extras before an owner-defined cutoff, subject to stock, price/credit confirmation and preservation of paid terms.
- Extend existing QR/batch, apartment group orders and seasonal prebooking tasks with product origin and expiry, neighbourhood savings and tomorrow's harvest reservations respectively.
- Advanced optional upgrades: smart grocery lists, opt-in refill reminders, live delivery ETA/GPS (agent consent and duty-only location), route optimization and demand forecasting. Validate provider costs and accuracy before enabling. Keep optional features independently owner-controlled and disabled until configured. Preserve existing product images. Prioritize launch blockers; defer optional work beyond January 4 if needed.

## Active eight-package development queue

This supersedes the separate execution order below; retain all 24 numbered requirements as acceptance checkpoints. Package numbering is priority order for starting work, not a requirement to finish optional upgrades before launch.

| Package | Scope (original task IDs) | Status |
|---|---|---|
| 1 Inventory and farm operations | Expiry/wastage, production, QR/batch, packaging, forecasting (1,10,11,12,24) | Ready for owner review · five switches off |
| 2 Website and customer experience | Homepage/category controls, smart lists/refill (2,22) | Grouped shelves and install guides ready for review · physical shortcuts to verify |
| 3 Owner and delivery management | Master controls, private alerts, GPS/routes (3,23) | Ready for supervised device tests · alerts, routes, GPS and ETA off |
| 4 Customer care and subscriptions | Freshness remedies, tomorrow delivery changes (4,5) | Ready for owner review · policy unpublished and switches off |
| 5 Accounting and system maintenance | Profit, monitoring/recovery, upgrades (9,20,21) | Preview tested · owner activation pending |
| 6 Testing and final launch | Testing/security, Netlify/domain/SSL, GST and business compliance centre, owner approval (6,7,8) | Local checks and security update · awaiting production verification and owner approval |
| 7 Sales expansion | Seasonal prebooking, apartment savings, wholesale (13,14,15) | Upgrade |
| 8 Farm and staff management | Farm information/visits, attendance/payroll, vehicles/fuel (16,17,18,19) | Upgrade |

Package 1 evidence is in `tests/farm-operations.mjs` and `tests/farm-operations-browser.py`. See the Farm operations section in the README for switch behavior, estimate limits and printing checks.

Maintain separate modules and independently controlled optional features. Use small tested releases within packages. Preserve existing product photos and records. January 1 core launch and January 4 upgrade targets remain conditional; defer optional components rather than block a safe launch.

## Ordered 24-work-item queue (retained acceptance checklist)

Core launch target January 1 (subject to readiness):
1. Expiry and wastage management — ready for owner review.
2. Homepage realignment and category management — ready for owner review.
3. Owner master controls and private order and driver alerts are ready for review. Configure business settings before launch.
4. Freshness requests and owner decisions are ready for review. Confirm both policy translations, fulfilment and refund reconciliation.
5. Tomorrow’s prepaid packing changes and extra orders are ready for production-host checks. Verify hours, pack stock, credit, delivery slots and fees.
6. End-to-end testing, security, load and essential recovery checks.
7. Netlify, domain, SSL and authentication redirects.
8. Owner-approved launch.

Upgrade target January 4, defer unfinished optional work safely:
9. Product-wise profit.
10. Daily production planning — ready for owner review.
11. QR and batch traceability — ready for owner review.
12. Packaging inventory — ready for owner review.
13. Seasonal prebooking.
14. Apartment group savings.
15. Wholesale and bulk orders.
16. Know your farm.
17. Farm visits.
18. Staff attendance and salary.
19. Vehicle and fuel reports.
20. Advanced monitoring, bug management and recovery.
21. Website upgrade management.
22. Smart grocery lists and opt-in refill reminders — ready for owner review.
23. Live GPS, ETA and route suggestions are paused for field testing.
24. Demand forecasting — ready for owner review.

All optional features require independent owner controls, tested permissions and preservation of existing photos, records and paid obligations. This is a planning queue, not evidence of completion.

## Release rules
Prioritize dependencies and parallelizable checks; never bypass security or payment verification to meet a date. Preserve paid orders and existing customer records. Record evidence for each completed task. January 2–4 is the target window for unfinished optional upgrades, not a guarantee. Essential recovery and security checks remain prelaunch blockers. No automatic activation of live payments.

## December 29 additional acceptance requirements

- Package 2 correction before further rollout: group cow milk, buffalo milk, ghee, paneer and curd under Milk & Dairy Products; group chicken, eggs, mutton and fish under Chicken, Meat & Fish. Keep spices above meat. Preserve existing product IDs, photos, prices, stock, paid subscriptions and order history. Retain owner-controlled group visibility and ordering, with server-side purchase enforcement. Use compact mobile cards and category icons, targeting three columns on standard phones and two on narrow phones, subject to readable text and usable touch targets.
- Package 2: add clear device-specific Install Our App instructions for customers, and separate private instructions for owner and delivery staff. Android Chrome, iPhone Safari (Add to Home Screen), Windows Chrome/Edge and supported macOS Safari (Add to Dock). Verify role-specific manifests, icons, start URLs and installed launch behavior; never expose private portal links on customer pages. No app-store download required. Test on actual supported devices before claiming full compatibility.
- Package 3: repeat per-stop overdue reminders at owner-configurable intervals, escalate to owner, stop only on delivery or authorized resolution/reassignment, preserve proof and exception history. Device push requires permission and tested delivery; GPS sharing must be consent-based and duty-only.
- Package 2 and 3 changes are in the preview release. Chromium layout checks, simulated roles, 30-stop follow-up, consent, ETA isolation and notification worker tests passed. Push setup returned HTTP 204 and the scheduled check succeeded with no registered devices. Physical device installation, lock-screen notifications and route accuracy still need supervised testing before activation.

## Package 6 — approved additional compliance requirements (December 29)

- Extend Owner Desk business documents into a private compliance centre: FSSAI, GST, trade licence, Shops and Establishments, organic certification, Udyam/MSME, trademark, Legal Metrology and weighing verification, meat/fish permissions, lab reports, applicable EPF/ESI and pollution permissions, and other documents. Record applicability, registration number, issue/expiry dates where applicable, upload/replace/download, history, renewal reminders at 60/30/7 days, owner-only access and explicitly approved public disclosure. Never imply certification without evidence.
- Add GST controls to Owner Desk Payment Settings: GSTIN and registration verification, per-product HSN and applicable tax classification/rates, inclusive/exclusive prices, exempt items, place-of-supply based CGST/SGST or IGST, appropriate treatment of delivery/handling/discounts and other amounts. Keep GST disabled until valid registration and CA-reviewed configuration; no separate payment-method surcharge or double taxation.
- Use authoritative server-side tax calculations and immutable invoice snapshots for UPI, bank and COD, including prepaid plans, credits, cancellations and refunds; itemize tax before confirmation, support compliant invoices and tax reports/Excel exports. Preserve existing records, prices and photos; no automatic return filing. Test permissions, rounding, exempt/mixed baskets, refunds and all payment methods before activation.
- Verify applicable registrations with the relevant authorities/CA before launch. Requirements approved; implementation, deployment and testing pending. Keep ordering and payment collection closed until owner approval.

## December 30 — approved marketing and app branding additions

- Package 7: Owner Desk daily WhatsApp Status creator, using existing approved logo and village-style product photos, vertical 9:16 graphics, editable English/Telugu captions, current published prices/availability, milk test, harvest, offers and announcements, preview, export/share via supported device sharing, daily preparation/reminder and history. Owner approval before sharing; no unsupported automatic WhatsApp Status posting. Independent optional switch, private drafts, no customer data in public graphics.
- Package 6: replace generic customer installed web-app icon with the original approved Devi Krupa logo from existing brand assets (verify correct asset; do not invent or replace original artwork). Add owner-only app logo upload, preview, replace and reset controls with validated image formats, safe storage, versioned manifest/icon assets and suitable icon sizes/maskable variants. Preserve separate owner/staff app identities and private start URLs. Test customer/owner/staff installation and cache refresh on supported devices; existing installed icons may require reinstall. No claim of instant icon refresh on all platforms.
- Both additions are approved requirements; implementation and deployment pending. Preserve existing product images and keep commerce closed until owner approval.

- Package 6 catalogue addition: ensure Pickles includes చింతకాయ పచ్చడి (Chinthakaya Pachadi — raw green tamarind pickle), గోంగూర పచ్చడి (Gongura Pachadi — tangy roselle leaf pickle), పండుమిర్చి పచ్చడి (Pandu Mirchi Pachadi — ripe red chilli pickle), and ఉసిరికాయ పచ్చడి (Usirikaya Pachadi — Indian gooseberry/amla pickle). Check existing catalogue for duplicates first. Add individual realistic village-style glass-jar photos for new items, bilingual names/descriptions, editable 50/100/200/250/500/1000 g packs, price, stock and availability; hide unpriced packs, no unsupported organic claims. Preserve all existing product images and records. Pending implementation and verification.

## December 30 — selected customer and business improvements

- Package 6: customer delivery preferences (doorstep, ring bell, call before delivery, optional instructions); customer edits, assigned staff access only, snapshot instructions for dispatch, protect personal data.
- Package 6: private monthly customer statement with purchases, verified payments, credits, refunds, savings and outstanding balance, printable/downloadable, reconcile against existing accounting without double counting.
- Package 6: owner-only daily business summary in IST, sales, expenses, verified collections, cash held by staff, pending deliveries and outstanding balances, distinguish actual from expected receipts.
- Package 7: permanent customer registration QR code for pamphlets, flex and packaging; preview URL for testing, final verified HTTPS domain URL before printing, downloadable PNG/SVG, no personal data in code. QR registration is one feature, not two.
- Package 7: printable product label generator for milk bottles and pickle jars, original brand, configurable dimensions, applicable ingredients/allergens, net quantity, MRP, batch, packing/use-by dates, storage, business details, FSSAI and other required declarations as applicable. Owner preview/approval and compliance review before printing; no invented certification.
- Package 7: optional customer satisfaction surveys with owner-editable questions, ratings and feedback, private results, opt-in participation and duplicate prevention. Reuse existing feedback infrastructure where appropriate.
- Six additional grouped requirements, pending implementation/testing/deployment. Independent optional controls where applicable; preserve existing records and photographs; no automatic launch.

## December 30 implementation update

See the [26 release checkpoints and operating guide](packages-6-8.md) for the current implementation, limitations and acceptance work. This update supersedes the earlier pending implementation notes. The approved requirements remain in scope. Publishing a prelaunch build never opens payments, GST collection or orders.

### Package 6 follow-up · GST documents

[Private invoice and credit drafts](packages-6-8.md#practice-invoices-and-gst-adjustments) now use saved line amounts for partial returns and cancellations. Simulated payment methods and spreadsheet exports are tested with disposable data. Actual GST collection, statutory invoices and tax credit notes at checkout stay blocked.


## December 30 — customer FAQs (Package 6 follow-up)

- Add a public mobile-friendly FAQ section linked from homepage and footer, with expandable questions, search and English/Telugu content. Cover registration, launch status, milk quality, organic certification disclosure, products, trial/subscriptions, delivery areas/times/fees, skips, payments, GST, cancellations/refunds, packaging and support. Reflect actual published settings and approved policies; do not promise unavailable services or unsupported certification.
- Owner Desk FAQ management: add/edit/delete, reorder, categorize, preview, publish/unpublish and master visibility switch; private drafts, owner-only writes, public published reads, safe text rendering. Test roles, mobile layout, translations and disabled commerce states. Preserve existing data and photographs. Implementation and deployment pending.


## Catalogue packaging photography upgrade — before launch

Owner reference: image(10).webp and Packaging-Preview.webp supplied in chat on December 30. Use the exact approved circular mother-and-cow Devi Krupa Organic Farms logo, not a generic substitute. Produce separate realistic HD product photographs: branded kraft paper pouches for powders, whole spices, pulses and grains, with the actual loose ingredient beside the pouch in an earthen clay bowl; glass milk and oil bottles and glass pickle, honey and ghee jars with integrated branded labels and appropriate caps. Preserve the village setting and consistent framing; fresh vegetables in woven baskets with branded tags, other products in suitable food-grade packaging. Preserve original images as backups and owner uploads; maintain editable image controls and existing product records. Do not use unsupported 100% organic, no chemicals or purity claims. Packaging images are illustrative until actual packaging is confirmed. Review individual product names, label accuracy, mobile framing, image performance and compliance before publication. This replaces the simple logo overlay approach for the new catalogue photographs. Image production, testing and deployment pending.


**Owner-confirmed branding rule (December 30):** Never display “100% Organic” on any product, packaging image, label or product listing. Remove “No Chemicals” claims from all sample and catalogue artwork; do not use such claims unless properly substantiated and explicitly approved. Retain the approved Devi Krupa Organic Farms brand logo and accurate product-specific certification disclosures. Audit existing and new catalogue artwork, website copy, labels and marketing templates before launch. Implementation and visual verification pending.


**Owner packaging clarification:** No paper pouches for vegetables or meat/fish. Show vegetables in traditional woven bamboo butta baskets with brand tags where suitable. Show raw meat and fish on clean banana leaves or in suitable banana-leaf presentation; actual delivery packaging must meet food-contact hygiene, leakproof containment and cold-chain requirements. Do not depict live chicken as cut meat. Retain kraft pouches and earthen bowls for suitable dry goods, glass packaging for suitable liquids/pickles, original logo, and existing product photos until approved replacements. These are catalogue photography requirements; actual packaging feasibility must be verified before promising it to customers.


**Latest owner instruction — overrides previous vegetable/meat photography proposals:** Keep all existing vegetable, meat, chicken (including live chicken) and fish product images exactly unchanged. Exclude these categories from packaging photography replacements, branding overlays and image edits. Continue packaging image upgrades only for other applicable products. Preserve existing image assets and mappings.

## December 30 follow-up implementation

The [Owner Desk guide](packages-6-8.md#packaging-photos) describes the bilingual FAQ editor and 49 alternative illustrations. This supersedes the earlier pending implementation notes. Original photos remain selected pending owner review. The new presentation excludes every vegetable, meat, poultry and fish item, including chicken pickle. No overlays are applied. Review the proposed designs against actual packaging and the brand mark before publication. Commerce remains closed.

## Launch and health follow-up · 30 December

[Owner instructions](packages-6-8.md#launch-and-compliance-checks) cover the ten launch checks, payment activation review and optional Netlify health target. Test cases cover missing FSSAI evidence, GST decisions, changed records, safe closure and isolation of preview release history. No owner review, payment authorization or legal approval is implied.


### Homepage daily highlight — owner-controlled
- Reuse the exact Today's Milk Test card position and responsive footprint. Owner Desk offers Milk Test, Daily Quote Image, Other Image and Hidden modes. Only the selected mode is public; restore Milk Test without losing its saved reading or date.
- Owner can upload, preview, replace and remove images repeatedly, with optional English/Telugu caption and accessible alt text. Use validated image formats, size limits, owner-only writes and safe public reads. Preserve existing milk test disclosure (density, not purity percentage) whenever milk test is shown. No unsupported organic or health claims. Test mobile/desktop, persistence, permissions, switching and empty-image fallback. Keep existing product photos, records and launch/payment switches unchanged. Deploy and verify before marking complete.

### Current release scope · 30 December

- Fix missing customer app identity on narrow phones and installer screens. Put Customer app logo in Site Settings, preview the website logo, keep the original as the fallback and preserve the separate staff shortcuts. Check the direct manifest and iPhone icon on Netlify. Verify a fresh installation and replacement on real phones separately.
- Link the daily card editor to Site Settings and Homepage. Accept only a tested release that keeps hidden images private and restores the current reading without changing its date.
- Include an optional payment reconciliation report and a private comparison using the original billed prices. Keep reconciliation paused at rollout. No approval to charge GST, take orders or collect payments.

See [the operating guide](packages-6-8.md#customer-app-icon-and-daily-card) and the release report for verification status. The remaining device checks, provider recovery test, business setup, compliance review and owner approval are still required for commercial launch.

### Package 6 · Pack prices and stock review

- [Owner Desk instructions](packages-6-8.md#pack-prices-and-stock) cover size-level availability checks, finding blocked packs, quantity limits and export. Review the real stock, enabled sizes, prices and upcoming dates before launch. This release provides a read-only review, and makes no business decisions for the owner.
- An eligible pack alone cannot activate commerce. The other launch checks, compliance review and explicit authorization still apply.
