# Advanced checkout and business charges

Development only. Deploy the database migrations in order and the matching website build together before enabling charges. New fee switches are disabled by default except the existing delivery fee. Checkout and the global launch status are not opened by this migration.

## Owner workflow

Open the private Owner Desk → Business Charges. Set the standard delivery amount and its switch, handling amount and switch, high-demand surcharge and inclusive delivery-date range (IST), and optional fixed community contribution. Preview a one-time bill with or without the contribution and save. Stale settings are rejected; refresh first. Free-delivery offers remain configured in Delivery Rules. Product prices and coupon eligibility do not change: free-delivery minimum and coupon savings use product subtotal. A surge is a manually scheduled surcharge, not automatic demand pricing.

Customers see itemized charges before confirming a new one-time order. The contribution is never preselected, never mandatory, and is not available for prepaid plans. Prepaid plans retain their established terms and free delivery. Server checks the current charges and total under the settings lock; changed items require a refreshed checkout. Existing order charge snapshots are immutable. Bills, receipts and payment pages reuse saved values; old records get zero for the new items.

## Contribution bookkeeping

A voluntary contribution for community support is distinct from farm sales. It is not a claim of registered charity status or tax deductibility. Confirm the business's applicable legal and accounting requirements and genuine distribution process before enabling it. The owner records actual completed aid distribution or contribution refunds, with a receipt/reference note. The website does not send or refund money automatically. Only verified payments fund the ledger. COD proceeds are held by the driver until the owner verifies the handover. The balance and per-invoice refund limit are enforced on the server; retry uses an idempotency key. Ordinary sales refunds exclude voluntary contributions. Donation journal entries are immutable and dated today in IST; correction/void workflow and payment-provider integration remain future work. Do not enter unexecuted or duplicate transfers.

Gross invoiced and verified receipts include contributions, but earned revenue, product sales, advances and calculated farm profit exclude them. Contribution receipts, distributions, refunds and closing held funds appear independently in the accounting reports and workbook. Pending COD cash includes the full amount collected. Reconcile journal totals to actual records before using for statutory reporting.

## Release checklist

- Apply prior owner-control migration then the charge migration in an isolated staging database; verify schema, RLS, roles and existing rows; run database advisors.
- Build matching website, verify security of private portals, test a real customer checkout with enabled and disabled fees, zero donation, active/expired surge, free delivery, coupon, cash and manual online verification, and validate invoice, receipt, workbook and donation ledger. Do not use real donor data or send funds during testing.
- Confirm existing prepaid schedules and historical invoices unchanged. Verify backups and rollback plan.
- Keep new charges disabled until the owner has signed off on pricing and contribution compliance. Production deployment and real payment verification are not part of this development update.

Local checks: `node tests/site-smoke.cjs`, `node tests/business-charges.mjs` (requires @electric-sql/pglite), and `CHROMIUM_PATH=/path/to/chromium python tests/business-charges-browser.py` (requires Playwright, build dist first). The database integration uses isolated fixtures; browser tests mock remote data. Neither substitutes for a staging or production test.
