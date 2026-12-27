# Installable website — development implementation

The existing website now includes a scope-relative web app manifest, farm-themed installation icons and a narrow service worker. A browser install button appears on the homepage only when supported; Android, desktop and iOS installation guidance remains available. Installation opens the same website and does not create a separate app, domain or database. Owner and delivery staff retain their private bookmarked browser URLs and role checks; no staff links are published to customers. The icon is a new simple sprout mark rather than the owner's dynamically uploaded logo.

Only generic offline.html and three public installation icons are pre-cached. Navigations are network-only with a generic fallback on a transport failure. No authenticated response, customer catalogue prices, order, payment, invoice, password, proof, or API data is cached by the worker. No automatic offline transaction queue or retry. Reconnect and check transaction status before submitting again. The connection notice uses browser online/offline events and cannot diagnose every service outage. The worker waits for all controlled tabs to close before activating upgrades to avoid disrupting current tasks. Browsers may vary in installation support, and HTTPS production hosting is required (localhost is allowed for testing).

## Repeatable checks
- `node tests/site-smoke.cjs`, `node tests/private-portals.cjs`, `node tests/installable-site.cjs`
- `node scripts/build-store.cjs`
- `CHROMIUM_PATH=/path/to/chromium python tests/installable-site-browser.py` (optional Python Playwright; uses local fixtures and simulated connection failure). Test root and repository-subpath scope, cache contents, generic private/payment offline fallback, and reconnect.
- Physical iOS/Android and desktop installation prompts and real HTTPS production routing are release checks, not yet verified.
