# Self-service maintenance and installable app

See [incident recovery](owner-incident-recovery.md) for the production monitoring and backup controls verified on 31 December 2026. The requirements below include remaining work. Sales activation and domain purchase are separate owner decisions.

## Maintenance
Owner-only server-authorized diagnostics, service health and last-check timestamps, redacted error logs, customer/staff problem reports, safe guided configuration repairs, revisioned settings backup/restore, idempotent retries of eligible failed operations, emergency controls, security/activity audit, diagnostic export, backup status and recovery drills. Require confirmation and audit for mutations. Never silently alter verified payments, balances, orders or paid obligations. No arbitrary SQL or code execution in the portal. Deployment recovery must check database compatibility and use authorized hosting operations; no hosting secrets in browser. External monitoring and backups must be configured and verified, not simulated. Provide out-of-band recovery instructions if owner portal is down.

## Installable PWA
HTTPS, scope-relative manifest and service worker for both repository preview and production paths, branded 192/512 and maskable icons, standalone display, responsive customer/owner/staff screens, browser install guidance for Android, iOS, Windows and macOS. Use one authoritative online database and existing role checks. Cache only explicitly allowlisted public static assets and public catalogue content; never cache authenticated pages, API responses with personal data, payment or invoice records, auth tokens, owner/staff data. Offline mode clearly labeled; block transactions and settings changes offline. Versioned caches and safe update prompt; do not interrupt active checkout. Test service worker upgrades, offline fallback, logout and shared devices, installability, keyboard and touch accessibility. No app store required. Browser support varies.

## Release gates
Test owner-only actions and customer denial, repair idempotency, audit, backup restore in isolated environment, failure modes, rollback compatibility, mobile and desktop install and update behavior. Preserve existing live preview and closed checkout until approved launch. Do not claim implementation or deployment until verified.
