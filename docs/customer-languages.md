# Customer language settings

Choose **English** or **తెలుగు** at the top of the website. The selection follows the customer across the catalogue, registration, delivery coverage, My Account, checkout, payment and invoice screens. Use the query parameter `?lang=te` to open a Telugu landing page, or `?lang=en` for English. The existing Hindi selection remains available for supported content.

## Behaviour

- The browser stores the language code in `dko_language`. No account is required. Other tabs on the same site receive language changes. If storage is unavailable, use the selector on the current page.
- Changing the language updates interface labels and instructions without submitting a form. Catalogue filters, pack sizes, combo choices and basket items are retained. Registration numbers, prices, payment references, names, notes and uploaded documents keep their original values.
- Enter English or Telugu terms in product search. Examples include cardamom, ilachi and యాలకులు. Bay leaves can also be found with బగారా ఆకు. The registration search uses the same aliases.
- Continue to supply a Telugu product name in the catalogue. A missing Telugu name falls back to the English product name. Customer reviews, staff messages, business descriptions, third-party map content, documents and some server messages keep their source language. The language setting does not change Owner Desk or delivery staff workflows.
- The offline page includes both English and Telugu reconnection guidance. It cannot send a request or retry a payment.

## Maintenance and testing

The local dictionary in `telugu.js` maps fixed English interface text to Telugu. Update both when changing a label. Restrict dynamic translations to known interface fields in `language.js`. Avoid translating arbitrary customer or payment data. Store text in UTF-8. No translation service receives customer information.

Run `node scripts/build-store.cjs`, then `python tests/catalogue-combos-browser.py`, `python tests/advanced-rewards-browser.py`, `python tests/checkout-charges-browser.py` and `python tests/installable-site-browser.py` with Playwright and Chromium. The fixtures cover language continuity, draft preservation, Hindi compatibility, Telugu search, mobile and desktop layout, billing and offline use.
