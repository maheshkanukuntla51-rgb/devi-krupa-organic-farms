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
