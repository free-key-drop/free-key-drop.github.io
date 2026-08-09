---
change_id: daily-case-flow-fixes
title: Fix daily-free-case validation, button label, gold-win image, and popup scrolling
status: implementing
created: 2026-08-08
updated: 2026-08-09
archived_at: null
---

## Notes

Title: Four bugs in the daily free case flow — no "already opened today" validation, wrong button label, broken gold-win image, non-scrolling popup

Context from user's notes (raw, Polish):
- "nie ma walidacji czy dziś case był otwierany chodzi o daily case. I jeszcze przycisk tam jest ;login to open; tak bez sensu powinno być open. A jak minie 24h to wtedy mogę następny raz otworzyć." — no validation of whether the daily case was already opened today; button says "login to open" (should just say "open"); after 24h passes, should be able to open again.
- "A jeśli dropnie np gold to nie widać tylko jest your win (pussty obrazek) i pod spodem 15 (emotka chyba gold) i mi chodzi o ten pusty obrazek." — when gold drops, "your win" shows an empty/broken image with "15" (or similar amount) below it — the empty image is the bug.
- "A i dodazotow ten popup jakby można scrollowac" — additionally, the popup should be scrollable.

This is change #3 of the 12-item backlog triaged against the already-implemented roadmap (daily-free-case, S-10, is already status: implemented but has these residual bugs). Prioritized third — these block/degrade the core daily-case loop players touch every day.

Related already-implemented changes: `daily-free-case` (S-10, introduced the flow these bugs live in), `currency-display-consistency` and `gold-to-pln-rate` (changes #1-2, just implemented, both touched gold/currency handling but not this page's own validation/image/scroll bugs).

Note: "login to open" wording is likely a leftover from the archive's original logged-out scrape (auth is bypassed via forced `isLoggedIn: true` per CLAUDE.md, but this specific button text apparently wasn't caught). Needs research into `Daily_free.html` / `simulator.js` to find the actual button markup, the missing 24h-gate logic, and the gold-win image reference before planning.