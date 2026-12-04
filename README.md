# DEVI KRUPA ORGANIC FARMS — Website & Business Portal

**Public website:** https://maheshkanukuntla51-rgb.github.io/devi-krupa-organic-farms/

**Website:** `index.html` — dynamic shared product catalogue, based on Supabase data, with prices and photos editable by the owner. Customers can collect product sizes and quantities in a device-local **interest list** and carry those choices to secure pre-launch registration. This is not a checkout.

**Customer login:** [account.html](https://maheshkanukuntla51-rgb.github.io/devi-krupa-organic-farms/account.html)

**Pre-launch interest registration:** [register.html](https://maheshkanukuntla51-rgb.github.io/devi-krupa-organic-farms/register.html)

**Owner dashboard:** [owner.html](https://maheshkanukuntla51-rgb.github.io/devi-krupa-organic-farms/owner.html)

**Delivery staff dashboard:** [delivery.html](https://maheshkanukuntla51-rgb.github.io/devi-krupa-organic-farms/delivery.html)

## Architecture

GitHub Pages provides free static HTTPS hosting. The shared Supabase project `vtvephfhepofkqvvsjwz` provides PostgreSQL, auth and storage, configured with row-level security. Product images are public; registration documents, location attachments and delivery proofs are private.

Only a **Supabase publishable API key** belongs in browser code. Never publish service-role keys, database passwords or secrets.

The database has 15 predefined categories, 15 starter products and 38 variants. All prices are unset and checkout is **disabled**. The word "Organic" is the business name, not a verified government certification.

## Daily Farm Video on the homepage

The homepage has a **Daily Farm Video player built directly into the RIGHT SIDE of the main hero banner**, beside the introduction text. It displays a clear coming-soon placeholder even before the first video is published; its navigation link appears when a video is active. On phones, the video sits immediately beneath the hero introduction. Video is initially muted, attempts autoplay, loops continuously, and has playback/sound controls; browsers may block autoplay.

Once the verified owner account has been assigned, open [Owner Dashboard](https://maheshkanukuntla51-rgb.github.io/devi-krupa-organic-farms/owner.html), then **Daily Video**:
1. Enter a heading and paste a YouTube / YouTube Shorts link, or an HTTPS MP4/WebM link; alternatively upload a new MP4/WebM file (25 MB maximum).
2. Choose whether to show the video. Click **Save / Publish daily video**.
3. Revisit this tab on subsequent days to upload or link a replacement. The latest video replaces the previous one on the homepage; previously uploaded videos are removed from storage after replacement. **Remove current video** clears and hides it.

No video has been published yet. Videos uploaded through the dashboard go to a public Supabase Storage bucket (`farm-videos`); **only the verified owner role can upload or delete** using RLS. Uploaded videos are publicly viewable because they appear on the homepage. Larger videos should use YouTube to conserve storage and bandwidth. Video content must be owned by or authorized for the business to publish.

## Customer pre-launch interest list

On the homepage, select a product size and choose **Add to interest list**. Selections and quantities are stored in this browser only (`dko_interest_v1`), not submitted as orders. Under **Interest List**, review quantities and select **Continue to registration**. After sign-in, the new registration form prefills these product selections, and the list is cleared only after successfully saving the registration. Previously submitted registrations keep their saved selections until you edit them.

Prices remain owner-editable. Until a secure checkout and payment validation process is implemented and independently tested, ordering and payment are disabled.

## REQUIRED: configure email confirmation links

In [Supabase Authentication URL Configuration](https://supabase.com/dashboard/project/vtvephfhepofkqvvsjwz/auth/url-configuration), set:

* **Site URL:** `https://maheshkanukuntla51-rgb.github.io/devi-krupa-organic-farms/`
* **Additional Redirect URLs:** `https://maheshkanukuntla51-rgb.github.io/devi-krupa-organic-farms/**`

Save. This is necessary for email confirmation and account login to route back to the published site. Supabase's free SMTP/email rate limits may apply.

## REQUIRED: secure first owner account

1. Register your personal owner email at the **Customer login** page. Confirm it via email if requested.
2. In Supabase Dashboard → **Authentication → Users**, verify the account exists and its email is confirmed.
3. Using the Supabase **SQL Editor** with project owner privileges, run the following after replacing the placeholder with the exact verified email:

```sql
insert into public.user_roles (user_id, role)
select id, 'owner'
from auth.users
where lower(email) = lower('YOUR_VERIFIED_OWNER_EMAIL')
  and email_confirmed_at is not null
on conflict (user_id) do update set role = excluded.role;
```

4. Sign out and sign in again. Open **Owner dashboard**.

Do not share passwords, OTPs, service role credentials or SQL-editor access with customers. There is intentionally no default owner password and no public admin-registration endpoint.

## Owner product management

Open **Owner Dashboard → Products & Prices**. Choose product → set category, English/Telugu names, optional description and photo → set price and availability for sizes → Save. Prices are retrieved by the public site from the database. The shop remains closed until payment and checkout are fully tested.

Under **Site Settings**, update business contact details, offer text, registration target, delivery charge, trial prices and registration availability. "Enable customers to reconfirm interest" does not send WhatsApp or SMS.

## Customer registration and delivery

Customers register using a verified account; the pre-launch form requires a private document and either a Google Maps location link or an attachment, plus delivery details and quantities. It creates no orders or payment obligations. Owner sees private records in Registrations. Delivery staff see only their assigned orders with driver-specific RLS. Driver photo proof is stored in a private bucket and is only visible to the associated customer and owner.

## Explicitly incomplete / disabled

* **Normal checkout / orders:** disabled until a secure server-side total-calculation and order-creation workflow is implemented and tested.
* **Payment/UPI/Razorpay:** no external gateway or automatic verification; owner management scaffolding only.
* **Trial reminders and WhatsApp/SMS:** no external scheduler or messaging credentials. Not sent.
* **Live driver GPS:** not enabled. Maps links and status updates are separate.
* **Owner role:** requires the verified one-time setup described above.
* **Test status:** database schema and public read permissions are checked. End-to-end registration, confirmation emails, owner login and driver assignment require test accounts and browser verification before relying on them for real customers.
* **Translation:** homepage primary navigation is switchable; additional portal translation is not complete.

## Future custom domain

A custom domain is optional. You can attach `devikrupaorganicfarms.in` later after purchase under GitHub Pages Settings → Custom domain, with DNS records verified. The secure database is independent of the domain.
