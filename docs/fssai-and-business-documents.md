# FSSAI certificate and business documents

The document controls are available in the private Owner Desk. No real certificate, file or licence number is provided with this update. The public section and navigation links are hidden until the owner explicitly publishes their own certificate.

## Owner Desk workflow

1. Sign in to the private Owner Desk and open **FSSAI & Documents** (also linked in the Control Centre). Choose a type: FSSAI, business registration, other licence/permit, tax records, insurance, farm photo, or other.
2. Enter the document title, reference number (14 digits for FSSAI), dates as shown on the actual document, and optional private notes. Upload a PDF, JPEG, PNG or WebP file up to 10 MB. Images can be previewed; all files can be downloaded. PDFs are downloaded, not rendered as inline active content.
3. Check the dashboard renewal alert. Active documents with recorded expiry in the next 60 days appear under Renewal attention; expiry within 7 days (including today) and expired documents are urgent. Undated FSSAI records also require attention. These are in-portal indicators, not background SMS, WhatsApp, or email delivery.
4. When a licence is renewed or a document must be corrected, use Renew / replace. Upload a new file and record the new details. The previous version remains in the private archive. Archiving a document also retains its original and audit history; there is no permanent deletion or restore UI.
5. In Public FSSAI display, choose an active certificate with actual issue and expiry dates covering today in India. You may display only the licence number/dates, or upload a separate reviewed/redacted public copy. Confirm that you checked the original certificate and intended public details. Do not enter invented numbers or dates. Documents without a known expiry may be privately stored but cannot be publicly published through this feature. The website reports owner-supplied information, not authoritative validation.
6. Hide public display at any time. When a published certificate expires or is archived/replaced, it stops being available to new public requests without requiring a website edit. A replacement is never automatically published. Visitors may retain copies that were downloaded earlier. No government licence lookup, organic certification verification, or automatic redaction is implemented.

## Security and retention

- Storage bucket `business-documents` is private with a 10 MiB per-file limit and PDF/JPEG/PNG/WebP MIME allowlist. Owner role is verified by database RLS, not by a client flag. Original file paths and metadata are owner-only. No staff/customer vault access. The optional public copy must be in a different, certificate-specific path and is restricted to the active public projection.
- Public storage policy uses `storage.allow_any_operation` only for the documented authenticated-download/info operations; public listing and signing are not permitted. The owner and storefront use authenticated Storage downloads, not public bucket URLs or signed links. API responses and document Blobs are not stored in localStorage, sessionStorage, service worker caches, or site source files. Users can of course save a downloaded file themselves.
- Bucket and browser enforce allowed format/size and the browser checks header signatures; these are not full malware scanning or PDF content validation. Review all documents before distributing them. Public copy must be separately selected and redacted by the owner.
- Uploads use random immutable paths and no upsert. Database registration verifies the uploaded object's Storage metadata and is idempotent for the same request. Failed or interrupted uploads can leave private unattached files; retry the same selection without refreshing to reuse the identifier. Refresh to confirm whether a record was saved. Do not blindly purge files: archived originals and prior publication copies are deliberately retained, and signed/real production storage procedures need review before enabling any permanent cleanup. Keep appropriate secure backups, access and retention controls.
- A private owner event journal records registration, replacement, archive, publish and hide actions. Public projection includes no original path, private notes or owner identity. Publication revisions reject stale control changes. Database date checks use Asia/Kolkata and treat recorded expiry as inclusive.

## Release checks

Apply the preceding migrations then `20261228014629_business_documents_and_fssai.sql` in a staging project, build the matching website and check Data API exposure and Storage policies. Run database advisors in staging. Test actual JPEG/PDF upload and authenticated downloads under owner, customer, driver and anonymous roles; verify operation-aware RLS prevents public listing and signing, confirm public withdrawal, validate actual Storage metadata and content limits, and check old document history. Review business-specific licence, privacy, food-labelling and retention requirements before launch. The current test fixture is not a real Storage service or proof of regulatory compliance.

Local tests:
- `node tests/business-documents.mjs` (requires PGlite)
- `node tests/document-file-rules.mjs`
- `node tests/site-smoke.cjs`
- `node scripts/build-store.cjs` then `CHROMIUM_PATH=/path/to/chromium python tests/business-documents-browser.py` (requires Playwright).

## Product labels

Open **FSSAI & business documents** in Owner Desk. For an organic label, upload a private **Organic product certificate** with its reference, issue date and expiry. Confirm the issuing body, scope, validity and covered product yourself. The site checks dates and document type. It cannot independently authenticate a certificate.

Expand **Product labels & organic certification**, choose an item, choose its label and save. Only use claims you can support. Choose **No label** to remove one. For **Certified Organic**, select the corresponding current certificate. The catalogue shows the label and expiry. The original file, reference and notes remain private. A food licence cannot be used as organic evidence. When replacing a certificate, link each covered product to the new version. Refreshing the catalogue hides expired, archived and superseded claims. Open tabs recheck when visible and every five minutes.
