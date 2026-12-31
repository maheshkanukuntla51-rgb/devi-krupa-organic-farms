# Owner incident response and remote recovery

Use the private Owner Desk from a trusted device. Never share passwords, OTPs, UPI PINs, database keys or customer receipts with support.

## Website unavailable or stale
1. Check the public homepage and account page in a private browser window on another network. Record the URL, local time and visible error without customer data.
2. If only the installed website is stale, try the normal browser and refresh. Do not clear storage while an unsent order or receipt is open.
3. Check GitHub Actions for the last successful preview build, Netlify deploy status for production, and Supabase service status. A successful build does not prove checkout works.
4. If a release caused the problem, pause new orders if accessible. A developer must verify database compatibility before restoring an earlier frontend deployment. Never reverse a migration or restore a database blindly.

## Payment or duplicate order incident
1. Pause new orders using Owner Desk controls if accessible. Keep existing paid delivery obligations visible.
2. Ask affected customers not to pay again. Compare the actual bank credit, UTR, order ID, amount and receipt privately. A screenshot alone is not confirmation.
3. Check pending and verified payment records, invoices and driver cash handovers separately. Do not mark a payment verified merely to remove an error. Do not delete financial records.
4. Record any refund only after the actual refund is made, using the accounting journal and applicable invoice limits. Escalate mismatches for technical review.

## Catalogue or stock incident
Disable the affected product or offer rather than changing accepted invoice prices. Check individual pack availability, component stock and pending reservations before reopening. Preserve existing paid orders; contact affected customers privately when fulfillment is at risk.

## Recovery and reopening checklist
- Confirm owner access, customer isolation and delivery staff permissions.
- Verify public pages on phone and desktop, catalogue, checkout totals, payment method visibility, order history and invoice access using isolated test data.
- Reconcile real bank credits and cash handovers against existing records; no test transfers to live receiving accounts.
- Confirm delivery coverage, current stock, owner-approved payment settings and legal readiness.
- Owner explicitly approves reopening. Record incident time, symptoms, affected order IDs privately, actions taken, release identifier and verification result.

## Limitations
This is a manual operating guide, not an automated repair system. Hosting or database outages may prevent Owner Desk access. Provider dashboards and authorized technical support are then required. Backup availability and restore procedures must be verified against the actual hosting/database plan; do not promise point-in-time recovery without checking. GitHub Pages is a prelaunch preview, not the commercial checkout host.

## Production checks and recovery points · 31 December 2026

Open [Health & upgrades](https://devikrupaorganicfarm.netlify.app/owner.html?launch=owner#ops) with the verified owner account. Refresh the page if it has been idle. The Netlify checks cover ten public resources, including the registration form. The GitHub Pages preview uses its original nine checks. Two consecutive failed checks open an incident. A passing check closes a monitoring incident. Owner alerts require a working connection and an authorized device.

A scheduler warning means the health job has no successful run within three minutes. Results more than 15 minutes old do not count as passes. If Supabase is unavailable, check Netlify and [Supabase status](https://status.supabase.com/) independently. Run `python3 scripts/check-production.py` from a trusted checkout for a separate read-only HTTPS test. It checks five pages, the release marker and the public database settings without signing in or submitting a form.

### Backup scope and timing

- In **Monitoring and recovery settings**, the recovery switch controls daily copies and private exports. The first daily attempt is at 12:35 am IST. The hourly job retries until that day's copy exists. Supabase keeps up to seven successful daily points inside this project. No failed attempt replaces an older point. A capture above 12 MiB fails and needs administrator attention.
- Each point includes 79 selected application tables, including profiles, registration interests, order details, payment records and invoices. Access is restricted to database administrators. The website sees only dates, sizes, counts and scheduler status. Authentication identities, permissions, sessions, receiving account details, notification devices and uploaded file contents are excluded.
- A separate **Recovery export** covers 22 business tables plus pack costs. Download and verify it weekly and before major changes. The independent operator copy from 31 December also includes 17 configuration tables and the five uploaded media objects present at capture. Extract it privately and choose only `business-records.json` in the verification field. Verification checks this file only. The ZIP has its own media and row verification procedure.
- Preserve files from each storage bucket separately. Keep exports encrypted and restrict access. Confirm the [provider backup and restore options](https://supabase.com/docs/guides/platform/backups) for the actual plan. A same-project recovery point cannot replace a separate copy when the project is lost.

### Isolated restoration

1. Freeze affected writes. Record the incident time, owner approval and the latest safe release. Preserve current data even if damaged.
2. From an authorized database administration session, read the selected row in `app_private.recovery_points`. Compare the stored digest with the SHA-256 of the exact UTF-8 payload. Keep full payloads out of logs, tickets and the web client. If the project is unavailable, use the independent archive.
3. Load only into an isolated database without outbound jobs. Check schema compatibility. Compare row counts and full row values, including line items, inventory, deliveries, payments and bills. Treat account and role associations as a separate controlled migration. Test the storage path and access rules for each restored object.
4. Reconcile changes since the recovery time and resolve newer paid obligations before importing any selected correction. Test customer, driver and owner access. The owner must approve any production restoration, site rollback or reopening.
