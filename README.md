# Devi Krupa Organic Farms

The production storefront is built for Netlify. GitHub Pages hosts the [catalogue preview](https://maheshkanukuntla51-rgb.github.io/devi-krupa-organic-farms/) and pre-launch setup. A signed-in owner can open [Payment Settings](https://maheshkanukuntla51-rgb.github.io/devi-krupa-organic-farms/owner.html#payments) to save receiving details directly in Supabase before launch. New orders, checkout, payment reviews and dispatch use the production store.

## Family Essentials

Sign in to [Owner Desk](https://maheshkanukuntla51-rgb.github.io/devi-krupa-organic-farms/owner.html#family) and open Family Essentials. Start with a breakfast, vegetable or pantry example, or choose 2–12 different packs. Examples stay unsaved until you save them. Set prices and availability in the catalogue, check inventory, publish the box and turn on Show Family Essentials. The main switch starts off. Store and order controls still apply.

Customers can add one box to their basket at regular pack prices or request a separate prepaid plan. A box arrives every seven days, starting on the selected morning. The 30-day term includes five deliveries and the 90-day term includes 13. Existing term discounts apply. The checkout checks prices and stock for the whole term. Renewal requires a new request. Pausing or editing a box leaves existing invoices and delivery schedules intact.

See [Package 6 launch checks](docs/launch-checks.md) for the current business setup, security checks and remaining steps.

## Deploy from GitHub

1. Import the existing repository `maheshkanukuntla51-rgb/devi-krupa-organic-farms` into Netlify. Select `main` and the repository root. The build and publish settings are in `netlify.toml`. No API secrets or environment files are required.
2. Run the production build on Netlify. The build uses Netlify's production `URL` and `CONTEXT` to configure the canonical store address. Deploy previews keep ordering disabled. A new build is required after a site rename or domain change.
3. In [Supabase Authentication URL Configuration](https://supabase.com/dashboard/project/vtvephfhepofkqvvsjwz/auth/url-configuration), set the Site URL to the canonical HTTPS address. Allow its exact `/account.html` callback for signup, resend and password reset. Avoid broad wildcard redirects. Check the URL shown on the owner's Launch tab. Keep existing trusted callbacks only as needed during migration.
4. Test a signup, confirmation, sign-in, recovery and private file upload from the new address. Confirm real receiving and delivery information before opening. Publishing a build does not open orders.
5. After registering `devikrupaorganicfarm.in`, add it in Netlify Domain management, follow the DNS instructions for the actual site and confirm HTTPS. Repeat the redirect and build checks when changing the primary domain.

## Open or pause orders

Sign in with the existing owner account at `/owner.html#launch`. The [Launch tab](https://maheshkanukuntla51-rgb.github.io/devi-krupa-organic-farms/owner.html#launch) checks the saved data and links to each editor. While orders are closed, review the listed sizes and prices, then choose **Mark in stock** for each product you can supply. The change covers all enabled, priced packs of that product. Use **Edit packs** to adjust individual sizes or **Mark out of stock** to reverse availability. Enter the fee for one-time orders and choose **Save fee**. Enter 0 only if delivery is free. These changes leave ordering closed.

- Under **Products & Prices**, enable a product and at least one priced pack. Use **Preferred Dates** for date-specific items. Products without a published date are unavailable for purchase until one is added.
- Open **Delivery rules** to set times, one-time fees and a free delivery minimum. Confirm contact information and delivery coverage before launch.
- Use **Delivery area & waiting list** to mark an approved route and enter the PIN codes it serves.
- Under **Payment Settings**, set up UPI or bank transfer and verify the payee and QR if supplied. Keep receiving details out of Git and chat.
- Use [Staff & Vehicles](https://maheshkanukuntla51-rgb.github.io/devi-krupa-organic-farms/owner.html#staff) to check a confirmed employee account and register a vehicle.
- Refresh **Launch** and confirm the checks on the production store. Choose **Open ordering**. **Pause new orders** stops new requests and approvals. Accepted orders can still be paid and delivered. Existing order records remain intact.

Interest selections and order baskets are stored separately in the browser. Only signed-in customers can request an order. The database validates the item prices, total, dates and availability. Customers receive instructions after owner approval. Verify the credit independently in the bank or UPI app before accepting a receipt. Screenshots alone do not confirm payment.

## Optional cash on delivery

The [Payment Settings](https://maheshkanukuntla51-rgb.github.io/devi-krupa-organic-farms/owner.html#payments) switch starts off. When enabled, cash is available only on one-time orders in the open production store. The launch checklist still requires a configured online method. Trials and recurring plans require advance payment or eligible credit. Disabling cash blocks new cash requests and approvals without changing approved orders.

1. Review the request in [Orders, Payments & Delivery](https://maheshkanukuntla51-rgb.github.io/devi-krupa-organic-farms/owner.html#orders). Approve cash on delivery and assign a driver. The invoice shows the amount due at the door.
2. The assigned driver enters the exact amount collected and provides a parcel photo. If the customer cannot pay, the driver records a missed delivery and reason without handing over the order. No collection is created for a missed attempt.
3. On successful delivery the customer sees a receipt with zero due and a pending owner check. The sale is earned on delivery. Cash with the driver appears separately in the business report and the Excel workbook.
4. After receiving the full amount from the driver, open **Cash awaiting handover** under Orders. Check the order, enter the amount and confirm once. If the amounts differ, resolve the difference before confirming. The payment is recorded as received on the confirmation date. This never charges the customer again.

The `optional_cash_on_delivery` migration enforces the one-time restriction, proof and handover rules. Run `node tests/cash-on-delivery.mjs` with `@electric-sql/pglite` installed to test the workflow in memory.

## Set up deliveries

1. In **Staff & Vehicles**, copy the sign-up link. Share it privately with your employee. The employee creates an account and confirms their email. The link itself grants no access.
2. Enter the employee’s full sign-in email and choose **Check account**. Confirm their identity with them directly. Check the box and choose **Grant delivery access**. They can then open **Delivery dashboard** in My Account and see their assigned deliveries.
3. Enter the vehicle registration number and an optional description. Check the plate before confirming. Spaces, hyphens and letter case are ignored when checking duplicates. Use **Reactivate** for a registered vehicle that is inactive.
4. Choose **Review launch checks**. Staff and vehicle setup leaves orders closed. Assign drivers and vehicles to verified orders on the production store.

The staff lookup requires the `verified_delivery_staff` migration. Only an owner can look up an eligible account. The database rechecks the confirmed sign-in address and account ID before assigning the delivery role. It leaves existing roles unchanged.

## Assign a route and finish duty

On the production storefront, open [Dispatch by area](https://maheshkanukuntla51-rgb.github.io/devi-krupa-organic-farms/owner.html#dispatch) with an owner account. The catalogue preview is read-only for assignments. Choose a date and filter by area or PIN. Today includes unfinished earlier stops. The owner can select up to 200 prepaid or approved cash stops for one date, area and PIN, then choose a registered driver and active vehicle. Select retries individually after reading the reason. If any selected stop changes, refresh and review the whole selection. Use Orders, Payments & Delivery to change an existing individual assignment.

The [Delivery dashboard](https://maheshkanukuntla51-rgb.github.io/devi-krupa-organic-farms/delivery.html) shows each driver their own stops. Morning subscriptions come first within each date. Scheduled slots use India time. While the page is open, it checks the current route every minute and when the driver returns. The duty summary includes all past attempts. Private reminders can be enabled separately. Refresh to pick up new assignments.

Start the delivery before recording a handover. Photograph only the parcel and check the preview. The browser creates a smaller JPEG without camera metadata before uploading it to the private proof bucket. Record an unsuccessful attempt with **Not delivered** and a reason visible to the owner and customer. The owner can retry that stop.

**Finish duty** checks all due stops regardless of the view filters. Each stop needs a photo and delivery timestamp or a recorded reason for a missed delivery. Misses remain separate from successful deliveries. New due assignments and retries reopen the driver’s duty. Future, skipped and expired credited visits stay out of the tally. The owner sees completion times under Dispatch by area.

## Invoices and business accounts

In [My bills](https://maheshkanukuntla51-rgb.github.io/devi-krupa-organic-farms/account.html#bills), customers can view invoices and delivery receipts for their own account. Choose **Print / Save PDF** to print a copy or save a PDF through the browser. The farm issues ordinary invoices in INR. These documents do not calculate GST or serve as GST tax invoices.

Approval creates one numbered invoice with the prices, quantities and offers at the time of sale. A plan invoice covers the entire term. Each completed visit creates a separately numbered receipt linked to that invoice, with no extra charge. The receipt shows the value earned for that delivery. Missed and skipped visits earn no sale. A later successful retry produces one receipt.

In [Owner Desk reports](https://maheshkanukuntla51-rgb.github.io/devi-krupa-organic-farms/owner.html#reports), choose dates and daily, weekly or monthly grouping. The default period is the current month through today. Weeks begin Monday. All cutoffs use India time.

- Invoiced amounts include the delivery fee and deduct coupons, discounts, loyalty rewards and applied delivery credit. Outstanding amounts exclude cash already collected by a driver.
- Received amounts count verified payments on the verification date. Reused delivery credit and rewards do not add new money.
- Earned sales count delivery receipts on the completion date. Remaining advances include unused delivery credit. A prepaid term is allocated across visits to the nearest paise, matching the credit calculation.
- Net profit before tax equals earned sales minus sales refunds and recorded product, delivery and other costs. Enter actual costs to complete the calculation. No cost is estimated from the catalogue.
- Record only refunds already paid. A sales refund cannot exceed the amount both paid and delivered against that invoice by the refund date. Entries never transfer funds or cancel subscriptions. To correct an entry, void it and record the corrected amount. Voids restate the original period and remain in the journal.
- **Download Excel** saves a private workbook for the selected period. It includes invoice, payment, outstanding, delivery, product, registration, demand and journal sheets. Keep the workbook confidential. The site does not send it to an external spreadsheet service.

The `invoices_and_business_accounts` migration issues documents in the same transaction as approval or delivery. Run `node tests/business-books.mjs` with `@electric-sql/pglite` installed for isolated accounting tests.

## Customer updates

Sign in to [My updates](https://maheshkanukuntla51-rgb.github.io/devi-krupa-organic-farms/account.html#updates) to check the unread count, filter the inbox and mark individual updates or a page of ten as read. Reading a message never confirms interest or changes a bill. The latest page checks for changes every minute while visible. Use Refresh to check immediately.

A saved pre-launch registration creates a private confirmation. In Owner Desk settings, enable interest reconfirmation while registration is open to invite registered customers who have not replied. A saved response replaces the invitation. Opening orders creates a launch update for interested customers. Neither step sends external messages. The farm’s WhatsApp link opens a chat only when a customer selects it.

Order requests, payment decisions and delivery changes appear after the database saves them. Each prepaid bill produces one payment confirmation. Trial and subscription reminders appear on each of the final three days in India time when the customer checks the inbox. Pending renewals and newer verified plans suppress old reminders. Plans never renew automatically.

The `customer_notification_inbox` migration uses the existing notifications table. Run `node tests/customer-inbox.mjs` with `@electric-sql/pglite` installed to test events, reminders and account isolation in memory.

## WhatsApp support

In **Owner Desk → Site Settings → WhatsApp customer support**, enter the farm’s public Indian mobile number. Use **Open test chat** to check the destination. Choose whether to show the links and select **Save WhatsApp settings**. This saves the support contact independently of business settings, private complaint tickets and delivery notifications. Reload saved settings if another owner has made a change.

Customers can choose a topic under **Contact** on the homepage or **My Account → My updates**. The website opens WhatsApp with a preset draft in their selected language. The customer can edit and send it. The draft contains no customer, order or payment data. Opening WhatsApp shares the draft with that external service.

The switch controls the links. A saved number is still part of public website settings. To remove it, switch off, clear this field and save. Check the general contact number separately. Existing valid WhatsApp contacts remain enabled when the database update is applied. New configurations start off.

## Mancherial delivery and waiting list

Open [Delivery area and waiting list](https://maheshkanukuntla51-rgb.github.io/devi-krupa-organic-farms/owner.html#area) in Owner Desk. No area is active on installation. Mark 3 to 80 corners in order and enter the six-digit PIN codes you serve. Delivery staff can submit a proposal from their dashboard. Only an owner can approve the displayed route. Clearing the drawing affects only the editor. Use **Pause new orders** in Launch to stop accepting orders.

Check a few known addresses on [the delivery map](https://maheshkanukuntla51-rgb.github.io/devi-krupa-organic-farms/area.html) before launch. The postal PIN, approved polygon and Mancherial district must all match. A Google Maps link is required for interest registration. Short Google Maps links are accepted at this stage. Ordering requires an explicit pin saved in My Account. Customers can use GPS, coordinates or a map click. The check uses that chosen location. Confirm the typed address matches it when reviewing an order.

The database checks new orders and plans, rechecks pending bills on approval, and blocks payment submissions outside coverage. You cannot remove coverage from an accepted bill awaiting payment. Existing paid schedules continue. Registration remains available during pre-launch, including outside coverage.

Customers sign in and opt in to store one waiting list request per account. They can replace it or leave. The owner sees requests grouped by area and PIN. When coverage expands, eligible requests appear under **Ready to contact**. Use a WhatsApp or SMS link, verify and send the message in your app, then select **Mark contacted**. The site displays coverage in My Account and sends no automatic messages.

The district limit is a reference outline from [geoBoundaries gbOpen IND ADM2](https://www.geoboundaries.org/api/current/gbOpen/IND/ADM2/) for 2021, Pathways Data Pvt. Ltd. and lgdirectory.gov.in, rounded to six decimal places. Verify streets near the district edge before approval. The database and `assets/mancherial.geojson` use the same outline. [Leaflet](https://leafletjs.com/) is bundled under its BSD license. Detailed tiles come from [OpenStreetMap](https://www.openstreetmap.org/copyright). The central Mancherial overview in `assets/mancherial-streets.geojson` uses OpenStreetMap data from [OpenFreeMap](https://openfreemap.org/) and [OpenMapTiles](https://openmaptiles.org/), December 2026, selected roads, water and place names at zoom 12. Both geographic datasets are shared under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/).

## Delivery rules

In [Delivery rules](https://maheshkanukuntla51-rgb.github.io/devi-krupa-organic-farms/owner.html#delivery), enter the one-time fee and optionally set a product subtotal for free delivery. An empty minimum keeps the standard fee. A fee of 0 gives everyone free delivery. Optional start and end dates use the requested delivery date in India, including both endpoints. The basket estimate updates with quantity changes. Checkout recalculates when the date or order type changes.

Enter operating windows that fit whole 30- or 60-minute slots. Windows must end on the same day and cannot overlap. Customers can choose upcoming slots for one-time orders. Prepaid plans use the saved morning window, initially 6–9 AM. Use **Try a delivery** to preview the fee and available times before saving. These controls leave checkout status unchanged.

The `delivery_prices_and_windows` migration applies to new requests only. The database checks the delivery time, price and credit again when a request is submitted. Previously approved bills retain their original amounts.

## Prepaid subscriptions

In Site Settings, set product discounts for 30 or 90 days. Both start at zero. The 7-day paid trial has no product discount. The trial and both prepaid subscriptions include free morning delivery. Date-specific products require a separate one-time order.

On the open production store, customers can review a saved registration or choose products from the catalogue. Checkout offers one delivery, daily deliveries or deliveries every other day. The database validates the full bill using current pack prices. The owner approves the request in Orders, Payments & Delivery. Customers pay the approved amount once and submit their reference and receipt. Only verify after confirming the full bank credit.

The first delivery carries the bill. Verification creates the remaining prepaid deliveries. A late verification moves the full term to start the next day. Customers can review each delivery in My Account. From day six through the end of the trial, My Account shows an in-app reminder. No SMS or WhatsApp messages are sent. Customers can review a new term at current prices. Renewals require another request and verified payment.

### Vacation dates and unused credit

A signed-in subscriber can skip future visits on a verified plan from My Account. Select the first and last day away and confirm the affected visits. Today is determined in India time. A confirmed skip removes the delivery from the route. The next scheduled visit after the break remains in place. The customer cannot undo a confirmed skip in the portal.

Each skipped visit earns its share of the plan price after offers. Other undelivered visits earn credit at expiry. The customer's next new subscription request reserves the available balance up to the bill total. A rejected request releases that reservation. A fully covered bill requires owner approval and no bank transfer. One-time purchases do not spend subscription credit. Monthly and quarterly reminders appear in My Account for the final three days. No automatic renewal is scheduled.

The Supabase migrations `20261227033633_prepaid_plans` and `20261227034523_vacation_delivery_credits` extend the existing order system. Read `plan_progress` for current dates and state in India time. To test an isolated copy after migration, run `tests/prepaid-plans.sql` as a single transaction with administrator privileges. The fixtures roll back.

## Rewards and coupons

Open [Rewards and coupons in Owner Desk](https://maheshkanukuntla51-rgb.github.io/devi-krupa-organic-farms/owner.html#rewards). Both reward rules start off. For each of the 30- and 90-day plans, choose a minimum payment and a fixed reward. Changes affect future requests. The amount paid after the product offer, delivery credit and any previous reward must meet the minimum. The customer earns the promised reward once you verify payment. A fully covered bill earns nothing.

Unused rewards carry over to the next 30- or 90-day plan. Trial plans and single orders neither earn nor spend them. My Account shows the balance separately from skipped-delivery credit. Skipping a delivery only credits the paid portion and any delivery credit used for that visit.

For a one-time order, a signed-in customer can choose one available coupon at checkout. Set a fixed or percentage discount, optional minimum product value, date range in India time, limit per customer and optional overall limit. A new coupon starts disabled. The order date determines coupon eligibility. The discount must leave a positive product total. Delivery charges and free delivery thresholds use the original product subtotal.

A submitted request reserves the coupon use or plan reward. Rejection releases it. The database rechecks the discount and full bill on submission. Editing or disabling an offer leaves submitted bills unchanged. Saving offers keeps the current checkout status.

## Hosting and tests

The current Supabase project provides authentication, PostgreSQL and storage with row-level access controls. Only a publishable key belongs in the client. The owner-only readiness and ordering controls use the Supabase migration `owner_store_readiness_and_ordering_controls`. They do not include any receiving details.

Use Node 22 or later. Run `node tests/site-smoke.cjs` and `node scripts/build-store.cjs` locally. The default build writes a preview to `dist/`. The production build publishes only the required pages, modules, stylesheet and public assets. GitHub Pages must not be used for commercial checkout. See [GitHub Pages usage limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits#usage-limits).

## Daily Farm Video on the homepage

The homepage has a **Daily Farm Video player built directly into the RIGHT SIDE of the main hero banner**, beside the introduction text. It displays a clear coming-soon placeholder even before the first video is published; its navigation link appears when a video is active. On phones, the video sits immediately beneath the hero introduction. Video is initially muted, attempts autoplay, loops continuously, and has playback/sound controls; browsers may block autoplay.

Once the verified owner account has been assigned, open **Owner Dashboard** on Netlify, then **Daily Video**:
1. Enter a heading and paste a YouTube / YouTube Shorts link, or an HTTPS MP4/WebM link; alternatively upload a new MP4/WebM file (25 MB maximum).
2. Choose whether to show the video. Click **Save / Publish daily video**.
3. Revisit this tab on subsequent days to upload or link a replacement. The latest video replaces the previous one on the homepage; previously uploaded videos are removed from storage after replacement. **Remove current video** clears and hides it.

Videos uploaded through the dashboard go to a public Supabase Storage bucket (`farm-videos`); **only the verified owner role can upload or delete** using RLS. Uploaded videos are publicly viewable because they appear on the homepage. Larger videos should use YouTube to conserve storage and bandwidth. Video content must be owned by or authorized for the business to publish.


## Scope

Customer registration requires a Google Maps link. Customers can mark their doorstep on the map and save interest without uploading a file. Delivery staff can view assigned orders and upload delivery proof. UPI, direct bank transfers and cash handovers are reviewed manually. Automatic renewals, live GPS tracking and outbound messaging are not enabled. Homepage navigation has language options. Some portal text is in English only.
## Returnable milk bottles

Use [Bottle deposits](https://maheshkanukuntla51-rgb.github.io/devi-krupa-organic-farms/owner.html#bottles) in Owner Desk. The switch starts off and the rate starts at zero. To track bottles without money, enable it at zero. Otherwise enter the refundable deposit per bottle in rupees. The maximum configurable amount is ₹1,000. The rate for a new plan is fixed for its deliveries. Pausing prevents new issues and leaves returns and refunds available.

1. At delivery, agree on the count with the customer. Count only returnable glass bottles actually handed over. The register covers packs named Cow Milk or Buffalo Milk, including those inside combos and weekly plans.
2. After the delivery is marked delivered, choose the customer and order. Confirm the full issue quantity once for that delivery. If a deposit applies, collect it separately, choose cash, UPI or bank and confirm the amount already received.
3. On return, log the number received against the original delivery. If a balance is due, pay the customer separately and record the refund. Partial returns and refunds are supported.
4. Check outstanding bottles, deposits held and refunds due. Customers can see their own balance and handover history in My Account. If a save is interrupted, refresh and check the register before retrying.

This manual register records handovers. It does not initiate transfers, adjust invoices or count refundable deposits as sales. Reconcile actual deposits and refunds separately. No past order acquires a new charge. The owner cannot delete a confirmed entry in this register.

## Today's Fresh Harvest

In [Fresh Harvest](https://maheshkanukuntla51-rgb.github.io/devi-krupa-organic-farms/owner.html#harvest), choose up to 24 active products genuinely harvested today. Save with the display off for a draft, or turn it on to add the harvest filter and labels in the menu. Only products with an available, priced pack and stock appear in the selection. Dated products need an offered date. The selection expires at midnight in India and must be confirmed afresh each day.

## Vacation mode

Open [Vacation mode](https://maheshkanukuntla51-rgb.github.io/devi-krupa-organic-farms/owner.html#vacation) under Settings to allow early returns. This switch starts off. Existing skip requests and credits remain available.

In the production customer account, open a verified plan and choose Vacation mode. Review the first and last dates, affected scheduled deliveries, estimated credit and next delivery. Only future dates in India are eligible. Skipping keeps the original end date and credits the unused delivery value toward future plans. The account balance after confirmation is authoritative.

If enabled, choose Resume skipped deliveries and review the dates and credit required. Resuming removes the corresponding credit from the available balance. If the balance would become negative, the schedule has changed or the dates are ineligible, the entire change is rejected. No automatic payment is made.

## Emergency extra milk

In [Owner Desk settings](https://maheshkanukuntla51-rgb.github.io/devi-krupa-organic-farms/owner.html?launch=owner#extra-milk), set a per-customer pack limit and minimum notice. The feature starts off with a proposed two packs per delivery day and 30 minutes of notice. It also requires open one-time ordering on the production store, an enabled payment method, regular delivery windows and available milk. Keep the catalogue names **Cow Milk** and **Buffalo Milk** for eligible products.

Customers choose **Need extra milk?** in the farm menu or My Account. They select one pack size, quantity and delivery day, then review available slots, usual charges, any separate bottle deposit and the total. Only the rest of today and tomorrow in India are eligible. The slot must start later than the notice period. Extra milk never modifies the regular basket, family plan or prepaid subscription.

Use **Orders → Extra milk only** to check pending requests. Approve a request before its slot starts. If fulfilment is impossible, reject it to release reserved stock and the extra milk allowance. The customer still needs approval before any payment. The normal delivery and payment workflows apply. A request does not guarantee same-day delivery.

## Supplier Management

Open **Owner Desk → Suppliers** or choose **Suppliers** in the Control Centre. The register starts in read-only mode. Choose **Enable suppliers** to allow changes. **Pause changes** keeps existing information visible to owners. Only an owner can read the register or save changes.

- Add the name, optional contact details, GSTIN, address, notes and payment terms. Set the number of days from the bill date to the due date. Zero means payment is due that day.
- Use **Add item** to choose a catalogue product or enter a custom item, such as cartons. Record the unit or pack and the agreed buying price in rupees. Leave unknown prices blank.
- Enter old unpaid amounts either as separate bills or as one opening balance. Avoid recording the same debt both ways. New bills need a reference. Review the due date before saving.
- Choose **Record payment** on a bill after paying the supplier. Enter a partial or full amount, payment date, method and any transaction reference. This records a payment you made outside the website. It never transfers money. Amounts due today become overdue the next day in India.
- In **Bill and payment history**, void an incorrect entry with a reason and re-enter it. Void any linked payments before voiding the bill. Pausing one supplier blocks new bills and still allows settlement.
- If a save cannot be confirmed, refresh and check the history before entering it again. The server rejects stale changes and overpayments. Entering a bill in Suppliers alone leaves stock and selling prices unchanged. Use Purchases to attach items and optionally receive stock and record a product cost.

Run the supplier SQL tests with PGlite and the phone and desktop fixtures with Python Playwright after building the store. Both use isolated data.

## Purchase Management

Open **Owner Desk → Purchases** or select **Purchases** in the Control Centre. Purchases has an independent read-only switch. To receive goods, enable **Suppliers**, add an active supplier, then choose **Enable purchases**. Pausing either register prevents new receipts and corrections. Only an owner can access these records.

1. Choose **Receive purchase** after delivery. Select the supplier and either enter a new bill number and dates or select an existing bill. An existing bill can already have payments. Its original date and full amount apply. Each bill can have one active receipt.
2. Choose a supplier quote, catalogue product or custom item. Enter the unit, quantity and actual buying price in rupees. Quantities allow three decimal places and unit prices allow two. Each item total is rounded to the nearest paisa before adding extra charges and subtracting the discount. Batch and expiry are optional.
3. **Record only** is the default. For newly received saleable stock, choose an exact tracked pack and enter a whole number of packs. Use **Stock & combos** to configure tracking first. Expired goods cannot be added. Receiving stock can trigger existing back-in-stock alerts. It does not set retail prices, activate products or change orders.
4. Select **Post this total as a product cost in Reports** only if this purchase should be expensed on the bill date and has not been recorded in the books already. This records the entire bill as a product cost. It does not calculate cost of goods sold as inventory sells. Payment records in **Suppliers** reduce dues and do not create a second expense or transfer money.
5. Check the preview, save and confirm. The receipt, supplier bill and selected stock and accounting updates save together. If the connection fails, refresh and check the bill before retrying.
6. Filter receipts by supplier, date, bill, item, batch or payment status. Current dues reflect payments recorded to date. **Download Excel** exports matching receipts and item lines including void history. Sum the valid amount columns to exclude reversals.

To correct a receipt, choose **Void purchase**, record a reason and enter the corrected receipt. This removes only the packs the receipt added, reverses its linked cost and voids the bill it created. A previously existing bill and any payments stay intact. The reversal is blocked if the new bill has active payments or there are insufficient free packs. Reconcile actual payments and stock before making a correction. Do not reverse a genuine payment just to edit a receipt. Batch and expiry fields are for record keeping. Automatic wastage and expiry deductions are separate work.

## Farm operations

Open **Owner Desk → Farm operations → Settings**. The owner can enable expiry and wastage, QR labels, packaging, production and forecasts independently. All five start paused. Pausing keeps history. Switch between English and Telugu inside Farm operations.

- **Batches & expiry** includes active purchase lines when expiry tracking or QR labels are enabled. Enter farm-produced batches separately. The Owner Desk highlights batches due today, past their date or due in the next seven days. Change this warning period to 1–90 days. Dates use India time. This is an on-screen check. It does not block a sale, change availability or send a device notification. Check undated batches manually.
- **Wastage log** records a physical count, reason and quantity. A receipt cannot tell you which packs were sold. Mark previously sold or used quantities without deducting stock again. For tracked packs, check the proposed change and explicitly choose whether to deduct from free stock. Refresh and count again if stock changed. A correction keeps the original entry. Only restore verified, unexpired stock. Review linked movements before voiding a purchase. Estimated loss uses the unit buying price, excluding charges and discounts. The report lists it separately so costs already recorded in Purchases are counted once.
- **QR labels** require an approved batch code, expiry date, origin and packing date. Review the product, unit and batch fields for private information before publishing. Anyone with the link can read those fields and dates. Test a label on the final domain before printing in bulk. Changing the host requires maintaining the old link or reprinting. Pausing hides all labels temporarily. Withdrawing a label or changing its batch code or expiry invalidates that link permanently.
- **Packaging** tracks materials separately. Enter a reorder level and record receipts, use, damage or a correction. Check the low-stock count before dispatch. Filling an order does not automatically use packaging.
- **Production & demand** separates confirmed subscription and direct orders from pending requests. Skipped, rejected and failed deliveries are excluded. Set a target for each pack and record actual preparation on or after the date. The optional forecast adds scheduled subscription packs to the higher of confirmed direct demand and the rounded-up four-week average of completed direct deliveries on that weekday. Quiet weeks count as zero. Without history, the estimate uses confirmed orders only. Plans and estimates leave inventory and orders unchanged.

For repeatable local checks run `node tests/farm-operations.mjs` and then `node scripts/build-store.cjs` followed by `python tests/farm-operations-browser.py` with Playwright Chromium. Optional `FARM_QR_VERIFY=1` checks both the on-screen QR and the printed PDF using zxing-cpp, Pillow and Poppler. The tests use disposable PostgreSQL data.

## Homepage and customer grocery tools

Open **Owner Desk → Homepage** or use **Homepage & categories** in the Control Centre. Each visible category with active products has a matching tab and a separate section. Milk & Dairy Products brings both milks, ghee, paneer and curd together. Spices appear immediately before Chicken, Meat & Fish, which includes eggs. Group controls apply to all underlying categories. Individual products retain their original photos and identifiers. New categories and products follow the saved items until you change their position.

1. Choose a category to edit its English and Telugu names. Use the position number or arrows to move a category or reorder its products. Clear **Show** to hide the whole category. This preserves the active status and images of each product. Related combos and family bundles disappear from new selections. Existing orders and verified subscription deliveries remain intact.
2. Choose a cover image up to 5 MB in JPEG, PNG or WebP. Use **Remove cover** for a plain background or **Village cover** for the built-in illustrative landscape. Cover uploads use their own public bucket. Choose a photo that is safe to publish.
3. **Preview** shows the draft shelf order and cover, with a language switch. **Reset layout** restores the default order, names, visibility and village cover in the draft. It leaves the customer switches alone. **Reload** discards a draft. **Save homepage** publishes it. If another owner session saved first, reload and review the latest version.
4. **Smart grocery lists** and **Refill reminders** start paused and work independently. Verified customers can save quantities, review products bought at least twice in completed individual orders over the last 90 days, and choose an interval of 1–365 days per pack. No reminders are set automatically. Due items appear in the shop and My Account when signed in. Marking a refill restarts the interval. Tomorrow postpones a due reminder by one day. Stopping a reminder and removing a list item are separate actions. Customers can remove saved data even while the controls are paused.
5. Adding available quantities keeps any higher quantities already selected. Packs requiring preferred dates must be selected from the catalogue. Customers still review the basket or prelaunch interest list before submission. These tools never create an order, payment, email or device push notification.

Use `node tests/homepage.mjs` and, after a preview build, `python tests/homepage-browser.py` for the isolated permission, layout, purchase and refill checks.


## Install from your browser

Use **Install Our App** on the homepage or in the customer account. For a staff shortcut, open the right private desk in your browser and sign in there first. Open the installation guide on that page. Each desk has its own icon and launch URL. An old shortcut that opens the shop must be removed and added again from the correct page.

- On iPhone or iPad, open Safari, tap **Share → Add to Home Screen** and enable **Open as Web App** if shown.
- On Android, open Chrome and choose **Install app** or **Add to Home screen** from the menu.
- On Windows, choose the installation option in Chrome or Edge. On a supported Mac, use **File → Add to Dock** in Safari.

Test the icon by closing the app and reopening it. Private features still require sign-in and internet access. A new production domain requires new shortcuts and notification permissions.

## Private alerts and routes

In [Owner Desk](https://maheshkanukuntla51-rgb.github.io/devi-krupa-organic-farms/owner.html?launch=owner#alerts), open **Alerts & routes**. All new switches start off. Keep them off until staff, test devices and delivery operations are ready. The existing business, inventory and payment settings stay separate.

1. Choose owner topics. Order requests, extra milk, payment submissions, registrations, new subscriptions, cancellations and complaints generate private activity from that point forward. Read status is per owner. The latest 100 unread entries are shown at a time for up to 30 days. Stock and expiry use current inventory checks.
2. Choose **Repeat reminders for each overdue stop**. This also selects owner escalation. Set the repeat and escalation minutes, then save. Slot times use India time. For a run with 30 assigned and 27 completed stops, each of the three overdue stops stays listed, regardless of dashboard filters. Delivery, reassignment and an owner's recorded resolution end reminders for that attempt. A reassignment follows the new driver. Missed attempts alert the owner immediately. Resolution requires a reason and leaves the order, proof and payment history intact.
3. Under **Sound & device alerts**, opt in to sound for the current open tab. After owner approval, enable push separately on each signed-in staff device. Allow browser notifications. On iPhone, open the Home Screen app on iOS 16.4 or later. A device receives a generic alert for outstanding changes. Open it to see the individual stops. Browser policies, connection and power saving can delay delivery. Signing out invalidates that session's subscription.
4. In [Delivery Desk](https://maheshkanukuntla51-rgb.github.io/devi-krupa-organic-farms/delivery.html?launch=delivery#reminders), review the suggested route by date and time slot. The nearest known pin comes next within a slot. Check missing pins manually. Starting location sharing requires consent and an open stop. Sharing pauses when leaving the visible desk, including when opening another maps app. Only the latest point is kept. It becomes unavailable after two minutes without updates and is removed at the next scheduled cleanup. End duty or stop sharing to clear it.
5. When routes, GPS and estimates are enabled, customers see only approximate minutes for their own out-for-delivery orders. The estimate assumes 18 km/h and four minutes at each stop, using straight-line distances without traffic. It stops at missing pins and unstarted legs.

### Verification before use

Run `node scripts/build-store.cjs`, `node tests/team-alerts.mjs`, `node tests/team-notifications.cjs` and `python tests/team-browser.py` with PGlite and Playwright Chromium available. Tests use private fixtures, simulated location and a mock push provider. Device delivery still needs a supervised test on phones and a laptop. Test permission denial, a locked screen, a repeated reminder, opening the correct desk and signing out before relying on it.

The service uses the `dko-private-alerts` job once a minute, Supabase Vault, pg_net and the `team-push` Edge Function. The function authenticates with single-use database tickets. The browser has no worker grant. The signing key stays in Vault. If moving to another Supabase project, update the job's function host before use. Check Cron history and Edge Function responses if devices do not receive alerts. Staff can continue checking the desk manually. Never put database credentials or private signing keys into the website.

## Customer care and tomorrow’s delivery

Open [Owner Desk → Customer care](https://maheshkanukuntla51-rgb.github.io/devi-krupa-organic-farms/owner.html?launch=owner#care). All Package 4 switches start off. The example values of **24 hours** and **20:00 IST** are editable. Review the terms and deadlines before enabling anything.

### Freshness requests

1. Enter the actual English and Telugu policy under **Policy & delivery settings**. Include eligibility, the evidence needed and your expected response time. Choose the hours allowed from the recorded delivery time. Publishing places the text on the homepage and in [Customer care](https://maheshkanukuntla51-rgb.github.io/devi-krupa-organic-farms/account.html#care).
2. Enable complaints under **Complaints & feedback**. Enable replacements, refunds or both in Customer care. Existing requests remain available when intake is paused. Each request keeps a copy of the policy in effect when it was submitted.
3. The customer selects a delivered item, specifies the affected quantity and describes the problem. Combine all affected packs on that line in one request. Use the linked private conversation for further details. Never request a PIN, password or banking credentials.
4. Review the conversation and approve or decline with a reason. The refund limit is the affected share of net product value. Delivery charges, other fees and donations are excluded. For a prepaid visit, only its own share of the plan is considered.
5. Approval leaves the case open. Return the money separately or deliver the replacement. Confirm the actual outcome and enter a customer-safe reference. For cash orders, reconcile the handover before recording a refund. A completed replacement uses tracked stock once. Recording a refund documents the outcome in the case and does not move money, change the original receipt or post an accounting reversal. Reconcile the refund separately.

### Prepaid changes and extra packs

- Enable either option independently and choose the cutoff in India time. The customer must have a verified active plan with an open, unskipped visit tomorrow. The change form is available before the cutoff on the production store when ordering is open. The preview stays closed for orders.
- Use **Review change** to reduce or restore the packs for that visit. The displayed credit replaces any prior estimate for that line. The credit becomes available for a later subscription once the reduced delivery is completed. Use the existing vacation pause for a full skip. A credited skip or expired missed visit cannot also earn a reduction credit.
- Check the packing list in Orders and Delivery Desk. The original bill, all other visits and future renewal quantities stay intact. Production planning, bottle counts, review eligibility and repeat suggestions use the packed quantities. Changes can release and reserve tracked inventory again. Review **Recent delivery changes** for the edit history.
- Use **Add extra packs** to increase a quantity above its prepaid amount or choose a different product. This creates a separate one-time order with its own slot, price, charges, approval and payment. The saved address must match the subscription. The confirmation shows delivery, handling and surge fees individually. Pausing a plan does not cancel the extra order.
- Run `node tests/catalogue-combos.mjs` for the private database workflows. Run `node scripts/build-store.cjs` followed by `python tests/care-browser.py` for isolated English, Telugu, mobile and desktop interactions. Complete a supervised production-host check with real pack prices, approved terms and authorized test accounts before launch.

## Package 5 · Owner accounts and website health

Open [Business accounts](https://maheshkanukuntla51-rgb.github.io/devi-krupa-organic-farms/owner.html?launch=owner#reports) or [Health & upgrades](https://maheshkanukuntla51-rgb.github.io/devi-krupa-organic-farms/owner.html?launch=owner#ops) with an owner account. Optional controls start off. None opens checkout.

### Product profit

- Enable product margins, enter the actual cost per pack and the date it took effect. Include packaging. Cost rates do not create journal expenses. Missing costs leave profit blank in Excel.
- Revenue follows delivered packs, with net product discounts and credits applied. Matched refunds follow their journal date. Replacement costs follow completion. Delivery fees, donations and general overheads are excluded from product margin. Compare the separate business reports for cash and expenses.
- For a completed freshness refund, verify the actual transfer and invoice. Match the correct existing journal entry or record the completed refund once. This records an accounting adjustment only. Check unmatched refunds separately. Keep original invoices for the audit trail.

### Monitoring and recovery

1. Select the preview for testing. Use **Check now** for a single pass. Results normally arrive within a minute. The nine checks cover six public page responses, the shared client, catalogue code and the release identifier. A green check cannot confirm sign-in or payment processing.
2. To monitor continuously, enable the website checks. The background scheduler collects pending checks every minute and starts another round about every ten minutes while monitoring is on. Check the last scheduler run. A prolonged database or hosting outage needs independent monitoring and provider assistance.
3. Two consecutive failed responses open an incident. A good response closes the corresponding probe incident. Monitoring also checks for missing delivery receipts, missing methods while checkout is open and overdue recovery exports when enabled. Enable incident alerts and authorize applicable devices under Alerts & routes. Check the incident log for investigation and resolution.
4. Optional client reports and error logging accept issue categories and page names only from verified accounts. Per-account rate limits apply. Reload after changing controls. The optional automatic retry covers selected public catalogue reads and local product images once. It never resends orders, transfers or refunds. **Refresh offline files** replaces installed public fallback resources on this device.
5. If a customer reports a questionable debit or order total, pause ordering using emergency controls. Check the bank record and journal before acting. Do not request a second payment until the first is reconciled.

### Recovery exports and release approval

- Turn on recovery exports only on a trusted device. Save the file to encrypted storage, then select the unchanged file for local verification. Only the file identifier and digest return to the server. The export includes selected operational records, private addresses, accounts and pack cost rates. The 12 MB limit, excluded settings, identities and uploads make a separate provider backup essential. Keep database and object storage backups, and rehearse restoration in isolation before launch. A matching digest checks integrity only.
- Release approval applies to GitHub Pages. Standard publishing follows main. Enable monitoring and exports, run a healthy preview check and verify a recent export before requiring approval. New builds must pass the main push workflow. Check the build and full backup before selecting a compatible version. Schedule in India time up to six days ahead, within seven days of the verified export. Cancel future releases before their scheduled time.
- The workflow checks approval twice an hour and supports manual runs. GitHub can delay scheduled jobs. The runner rechecks the current version, approval and compatible build before publication. Check the Actions logs and subsequent health results. A release still unobserved after three hours or unhealthy for forty minutes is flagged for review.
- Rollback requires an earlier healthy release with the same compatibility contract, a verified recent export and a readable current release identifier. It can proceed when another page is degraded. It changes only the published site code. Never restore older customer or financial rows over newer transactions. During a total outage use the hosting provider and a trusted, tested source revision.
- Production hosting needs a separate deploy integration. Netlify builds can supply the release identifier using the commit reference. Verify all nine checks on the real domain before switching the monitoring target. Leave preview publishing unmanaged when moving off GitHub Pages.

The regression suite includes `tests/ops-browser.py`, `tests/team-alerts.mjs`, `tests/catalogue-combos.mjs` and `tests/release-gate.cjs`. Run browser tests against the public build with isolated fixtures. Never use real bank transfers for simulated failures.
