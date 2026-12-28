# Birthday and anniversary gifts

Both offers start off. The owner can enable either one independently of daily rewards, the spin wheel, registration and checkout.

## Configure an offer

1. Sign in to Owner Desk and open **Advanced customer rewards**. Under **Add a reward prize**, choose **Physical gift**. Give the item a clear name, set the available quantity, enable the prize and save it. Leave the wheel option unchecked for a gift reserved for this program.
2. Go to **Birthday & anniversary gifts**. Select the prize and set the number of days including the occasion (1–31, default 7). For example, a seven-day window beginning on 5 May includes 5–11 May in India.
3. Set a greeting for the customer inbox (up to 160 characters). Tick the desired offer, save and confirm. Repeat for the other occasion if wanted. Each offer has a separate switch.
4. Check the saved state, remaining prize stock, upcoming date counts and pending handovers. The 30-day count measures matching calendar dates for the selected gift. Actual deliveries and stock determine reservations.

## Customer choice

Verified customers choose a month and day in **My Account** and agree to each gift separately. These preferences contain no birth or marriage year. Customers can remove a date even while an offer is paused. If the prize ID or name changes, the customer must confirm the new gift before another reservation. Use a new prize or label for any ingredient change.

Owners see aggregate date counts. The gift ledger identifies the recipient, occasion and delivery for packing, without exposing the private calendar entry. A reservation generates a greeting in the customer's inbox. No external message is sent.

## Delivery and recovery

- The scheduled delivery date determines eligibility. The delivery must have an assigned driver, a verified payment or cash due, and no route skip. A 29 February preference uses 28 February in non-leap years.
- Each customer receives up to one physical gift per occasion year. A December window continuing into January counts toward December's year. When both occasions qualify, birthday is checked first. Each reservation consumes one unit from the shared prize inventory.
- After a late sign-up or restock, select the assigned delivery and use **Check & reserve gifts**. Rechecking cannot duplicate awards. Free gifts never change the invoice, plan credit, or cash collection amount.
- Pausing or removing a date stops future reservations. Existing reservations remain in **Gift packing & handover**. Reattach an undelivered gift to another eligible order for the same customer after a failed delivery. Confirm actual handover only after a successful delivery.

## Verification

Run `node tests/advanced-customer-rewards.mjs` for the isolated database tests. Run `node scripts/build-store.cjs` and `python tests/advanced-rewards-browser.py` with Playwright and Chromium for mobile and desktop checks. These use test accounts and fixture orders.
