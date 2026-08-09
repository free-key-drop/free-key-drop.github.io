---
change_id: homepage-timelimited-countdown
title: Fix the homepage "time limited" countdown — unmangled scripts + a live target time
status: implementing
created: 2026-08-09
updated: 2026-08-09
archived_at: null
---

## Notes

Title: Homepage "TIME LIMITED" badge shows a frozen 00:00:00:00 instead of counting down

Context from user's notes (raw, Polish):
- "napraw time limited ze nie ma odliczania na stronie głównej" — fix "time limited" because there's no countdown on the home page.

This is change #8 of the 12-item backlog triaged against the already-implemented roadmap. Prioritized eighth — visible on the homepage, first thing a player sees.

**Root cause found 2026-08-09, two layers:**
1. All 30 `<script>` tags on `en/index.htm` carry the same D1-class Cloudflare Rocket Loader mangling (`type="fac85324589c3f129bc75ae7-text/javascript"`) already fixed on the 13 game-key case pages by `gamekey-cases-open` — but `gamekey-cases-open/plan.md` explicitly notes `index.htm` (along with `tos.html`/`policy.html`) "still carry the same mangling but are out of scope for this change." So the mangling was already known, just deliberately deferred, not fixed. This is why the countdown script never runs at all — browsers don't execute a `<script>` with an unrecognized `type`.
2. Even once un-mangled, the countdown wouldn't actually count down: the inline script (`index.htm:2549-2567`) seeds `serverCountdown()`'s internal clock with a hardcoded `currentTime: 1625981102000` (July 2021) and reads each card's target from a static `data-case-counter="1626552000000"`-style attribute — also frozen at a 2021 date, already long expired. Fixing only the script-tag mangling would leave the badge permanently stuck at `00:00:00:00`, just via a different mechanism than today.

Related already-implemented changes: `gamekey-cases-open` (S-02, fixed the same defect class on the 13 game-key pages, explicitly deferred `index.htm`), `livedrop-ticker` (S-09, the established precedent for "make a frozen 2021 timestamp feel live again" on this same homepage).
