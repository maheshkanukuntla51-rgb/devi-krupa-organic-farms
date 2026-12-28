# First-order welcome and festival offers

Open **Owner Desk → Rewards & coupons → New offer**. The editor also opens from the private Owner Desk link ending in `#offers`. Creating a campaign does not open ordering.

1. Choose **First-order welcome offer** or **Festival special**. Enter a festival name or an optional welcome message. Give each offer a unique code such as FARM10. Its type and code stay fixed after creation.
2. Set rupees or percentage off, a minimum product total, the first and last days and a total usage limit. Both dates count, using India time at request submission. Festival offers support per-customer limits. Each welcome offer allows one use per customer.
3. Leave **Offer to customers during these dates** unchecked for a draft. To publish, check it and save, or select **Enable** next to a saved offer. The **One-time coupons** switch in Control Centre pauses all coupon claims together.
4. Review usage, including pending orders and the value of their discounts, under **Saved coupons & offers**. **Recent offer changes** shows the last 20 settings changes. Disabling an offer or changing its terms preserves existing bills.

## Who qualifies

Verified customers can see active offers in My Account. Owners and delivery staff cannot claim these specials. A welcome discount is available before the customer's first order. A pending order or subscription uses that opportunity, even if it did not use a welcome code. Rejected requests release eligibility when no other qualifying order or subscription exists. A festival offer can also be used by returning customers.

## Checkout and accounting

For a single delivery, choose an offer at checkout. The card shows the saving for the basket or the amount needed to reach the minimum. Applying a different offer replaces the previous selection. No offer is selected automatically. A prepaid plan or a combo that disallows coupons cannot receive these discounts.

The server checks the terms, full price, usage limits and eligibility again at submission. Only the product subtotal is discounted. Delivery fees, other charges and voluntary donations remain separate. The discounted product total must remain positive. The original coupon code and actual discount remain on the order and flow into existing billing and reports.

## Verification

Run `node tests/catalogue-combos.mjs` for isolated database checks. After `node scripts/build-store.cjs`, run `python tests/advanced-rewards-browser.py` and `python tests/checkout-charges-browser.py` with Playwright and Chromium for the account, owner and checkout screens. The tests use simulated data and create no live customer activity.
