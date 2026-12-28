# Owner-controlled expansion

The public catalogue preview and private Owner Desk use the shared database. Keep ordering closed until acceptance checks pass and the owner approves launch.

## Security and feature controls
- Private owner login; remove owner/staff links from customer pages; enforce owner role on every privileged API and storage operation, not just UI. Test anonymous, customer, staff and owner access.
- Central feature registry with owner-only changes, audit history, independent switches and module settings. New optional features default off. Existing paid orders and financial records survive switches. Security and mandatory disclosures cannot be disabled.
- Emergency controls: pause orders, new subscriptions, products, areas and promotions; maintenance notice. Preserve fulfillment of existing obligations.
- FSSAI certificate uploads (private by default), explicit public approval, licence number, expiry, renewal reminders and history. No unsupported organic or certification claims.

## Customer and catalogue
- Spin & Win: configurable prizes, weights, stock, eligibility, limits, expiry, images, colors, server-side atomic award and redemption, history and reports. No paid spins.
- Referral rewards, reorder with current prices and stock, wishlist, back-in-stock inbox alerts, verified purchase reviews and moderation, optional birthday/anniversary gifts, first-order and festival offers, membership tiers, bilingual English/Telugu, editable WhatsApp support, private complaint tickets and owner-approved resolutions.
- Daily appreciation gifts for regular customers: sprouts, boiled eggs, bananas and other owner-selected items; schedule, eligibility, quantity, budget, stock, dietary opt-out, food safety, customer notice, packing list, zero-price invoice line and expense reporting.
- Combos: fixed or customer-built bundles, component quantities and inventory, offer price, dates, limits, discount compatibility, subscription options and invoice breakdown.
- Spices: bay leaves, cardamom, cloves, cinnamon, pepper, cumin, coriander, fenugreek, mustard, star anise, fennel, dried chilli, nutmeg, mace, ajwain, turmeric/chilli/coriander/cumin powders, garam and biryani masala. Separate village-themed images, pack sizes, quantity, price, availability, sourcing and batch details; organic claims only when substantiated.
- Fresh harvest, farm information and visit requests, weekly family essentials plans, vacation controls (reuse existing prepaid skip/credit), extra milk, seasonal prebooking, apartment group and wholesale enquiries, installable PWA.

## Checkout and operations
- Owner-configured delivery, handling and surge charges with independent switches, amount/rate, dates and eligibility. Server calculates and snapshots itemized charges; preserve existing prepaid terms. Voluntary donations default unselected; separate collection/distribution ledger and no unsupported tax claims.
- Bottle returns/deposits, supplier and purchase management, expiry and wastage, batch traceability and QR codes, packaging inventory, product-wise actual cost/profit, production planning, staff attendance/salary, vehicle maintenance/fuel, backups and audit history.
- Avoid duplicate ledgers and inventory deductions; reuse existing payment, dispatch, notification and accounting flows. Manual payment verification and refunds; no automatic money movement.

## Acceptance gates
1. Verify baseline and test isolated fixtures; no live customer orders or payments.
2. Implement role and feature controls first; each module must enforce switches server-side, validate input, and include negative authorization tests.
3. Verify stock concurrency, reward duplication, offer stacking, charge rounding, cancellation, expiry, privacy, bilingual UI, mobile accessibility and financial reconciliation.
4. Run existing smoke/build and isolated database suites plus new tests; record results and unresolved blockers.
5. Verify Netlify production deployment, auth callback, actual owner receiving details, delivery coverage, stock and legal readiness. GitHub Pages remains preview only.
6. Owner explicitly approves opening ordering. No automatic launch or feature activation.

Preview scope includes private portal access, browser installation, owner controls, charges, documents and advanced rewards. Other items above describe planned work. Opening the commercial store is a separate decision.
