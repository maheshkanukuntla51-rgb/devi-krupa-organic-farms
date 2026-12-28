# Verified product reviews

Open **Customer reviews** in the private Owner Desk. Both settings start off.

- **Accept reviews** lets verified customers write or edit one review per product in **My Account → My product reviews**. A customer can review separate products delivered in the same combo. The farm checks that the product is active and that the order has been delivered and payment verified. Cash orders qualify after cash handover is confirmed. Skipped visits do not qualify.
- **Show approved ratings and comments** publishes approved reviews on active product cards. Turn this off to hide all reviews and averages on the next load. Leave it off while collecting private submissions for moderation. Check both settings and select **Save review settings** to use the full feature. Neither setting opens checkout.

## Moderation

1. Select **Pending** to read submitted ratings and comments. Apply the same rules to all ratings. Check for names, addresses, contact details, advertising and abuse before approving. The form blocks common links, email addresses and long numbers. It cannot detect every personal detail.
2. Choose **Approve** or select a reason and choose **Hide**. The decision goes to the customer’s private **My updates** inbox. Hidden comments and reasons stay out of the catalogue. You can revisit approved and hidden reviews. The owner cannot rewrite a customer’s review.
3. Check **Last 20 changes** for recent settings, moderation and withdrawal events. If a review changes while you are working, refresh and read the latest text before deciding.

The catalogue shows the average of approved ratings, the review count and approved text. It does not display account names, contact fields, order numbers or customer identifiers. Customers can withdraw a review even when submissions are paused. Editing removes a previously approved review from display until it is approved again. Already loaded pages may show an earlier copy until refreshed.

## Verification

Run `node scripts/build-store.cjs`, `node tests/verified-reviews.mjs` and `python tests/verified-reviews-browser.py` with PGlite, Playwright and Chromium installed. Set `CHROMIUM_PATH` if using a system Chromium executable. The tests use isolated fixtures. They do not create live orders or publish test reviews.
