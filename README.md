# Devi Krupa Organic Farms

The production storefront is built for Netlify. GitHub Pages is a [catalogue preview](https://maheshkanukuntla51-rgb.github.io/devi-krupa-organic-farms/) only. Use the production site for orders, payments and private business administration.

## Deploy from GitHub

1. Import the existing repository `maheshkanukuntla51-rgb/devi-krupa-organic-farms` into Netlify. Select `main` and the repository root. The build and publish settings are in `netlify.toml`. No API secrets or environment files are required.
2. Run the production build on Netlify. The build uses Netlify's production `URL` and `CONTEXT` to configure the canonical store address. Deploy previews keep ordering disabled. A new build is required after a site rename or domain change.
3. In [Supabase Authentication URL Configuration](https://supabase.com/dashboard/project/vtvephfhepofkqvvsjwz/auth/url-configuration), set the Site URL to the canonical HTTPS address. Allow its exact `/account.html` callback for signup, resend and password reset. Avoid broad wildcard redirects. Check the URL shown on the owner's Launch tab. Keep existing trusted callbacks only as needed during migration.
4. Test a signup, confirmation, sign-in, recovery and private file upload from the new address. Confirm real receiving and delivery information before opening. Publishing a build does not open orders.
5. After registering `devi-krupa-organic-farms.in`, add it in Netlify Domain management, follow the DNS instructions for the actual site and confirm HTTPS. Repeat the redirect and build checks when changing the primary domain.

## Open or pause orders

Sign in with the existing owner account at `/owner.html#launch`. The Launch tab checks the current saved data. It links to each editor.

- Under **Products & Prices**, enable a product and at least one priced pack. Use **Preferred Dates** for date-specific items. Products without a published date are unavailable for purchase until one is added.
- Under **Site Settings**, enter the delivery charge (0 means free) and one delivery slot per line. Confirm contact information and delivery coverage.
- Under **Payment Settings**, set up UPI or bank transfer and verify the payee and QR if supplied. Keep receiving details out of Git and chat.
- Under **Staff & Vehicles**, select a registered delivery employee and add an active vehicle.
- Refresh **Launch** and confirm the checks on the production store. Choose **Open ordering**. **Pause new orders** stops new requests and approvals. Accepted orders can still be paid and delivered. Existing order records remain intact.

Interest selections and order baskets are stored separately in the browser. Only signed-in customers can request an order. The database validates the item prices, total, dates and availability. Customers receive instructions after owner approval. Verify the credit independently in the bank or UPI app before accepting a receipt. Screenshots alone do not confirm payment.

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

Customer registration uses a private document and a location link or attachment. Delivery staff can view assigned orders and upload delivery proof. UPI and direct bank transfers are reviewed manually. Automatic renewals, live GPS tracking and outbound messaging are not enabled. Homepage navigation has language options. Some portal text is in English only.
