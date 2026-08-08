---
change_id: account-nav-icon
title: Add a reachable My Account icon to the header on every page
status: implemented
created: 2026-08-08
updated: 2026-08-08
archived_at: null
---

## Notes

Reported by the user 2026-08-08: no visible way to reach My Account from any page. Investigated and confirmed: the site's real "My account" nav link (added by `my-account-page`'s Phase 3 repoint) only ever lived inside the mobile slide-out drawer (`.mobile-nav`), which is `visibility: hidden; opacity: 0` at desktop widths in this archive, with no working hamburger toggle to open it. The link existed in the markup and pointed at the right URL, but was never actually clickable by a real user at normal viewport sizes — a gap missed during `my-account-page` and `account-history-view` since prior verification clicked it via `element.click()` in JS/tests, which bypasses CSS visibility.

Fixed same day, directly (small, well-contained, one function): `swapHeaderToLoggedIn()` in `public/keydrop/simulator.js` already injects the balance/gold chip into every page's header client-side — extended it to also append a small user-icon link to `/keydrop/kd-account.html`, reusing the real site's own `#user2` icon symbol from the local sprite (`web/KD/static/icons.svg`). One change, applies everywhere simulator.js is included — no per-page markup edits.

Retroactively given its own change folder per the project's tracking convention, since it's a distinct, freestanding defect (not part of any prior change's plan), even though implementation and verification were already complete before this folder was created.
