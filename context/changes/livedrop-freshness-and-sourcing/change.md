---
change_id: livedrop-freshness-and-sourcing
title: "Homepage never loads simulator.js — root cause of stale/dead livedrop ticker"
status: implementing
created: 2026-08-09
updated: 2026-08-09
archived_at: null
---

## Notes

Title: Homepage livedrop ticker shows absurd "2670186 minutes ago" timestamps and never updates

Context from user's notes (raw, Polish):
- "podczas pierwszego ładowania strony są stare livedrop i słabo too wyglada (wiec od razu powinne być jakieś ładniejsze a nie takie co jest opened 2670186 minutes ago). i tez livedrop na stronie głównej nie działa. A powinien." — on first page load the livedrop entries are old and look bad (should look nicer immediately, not "opened 2670186 minutes ago"), and the livedrop ticker on the homepage doesn't work, but it should.
- "zrobić jakiś fetch kont z steama losowych i zrobić żeby oni były na gorze tego live dropa. Bo aktualnie jakieś słabe te dropy są, w sensie userzy wymyśleni. Albo tez możesz cos wymyślić ale to słabo ci idzie akurat" — fetch some random Steam accounts and put them at the top of the livedrop; the current drops feel weak (made-up users); or make something up, though the user notes that's not really my strong suit.

This is change #9 of the 12-item backlog, combining items 11 and 16 from the original triage. Prioritized ninth — visible on the homepage.

**Root cause found 2026-08-09 — much bigger than a display bug.** `public/keydrop/en/index.htm` never includes `<script src="/keydrop/simulator.js"></script>` at all — confirmed by direct grep (0 matches) and by diffing its `<head>` against a working page (`brass.html`), which has the tag right before `</head>`. This is not a new regression: `static-serve-baseline/plan.md` (F-01, the foundational change) itself states only "107 patched pages hardcode `<script src=\"/keydrop/simulator.js\">`" — of the 111 `en/` pages, index.htm was one of exactly 4 never patched (the other 3 are `policy.html`, `tos.html`, `Login_page.html` — legal/redirect pages with no interactive functionality, so their omission is harmless; index.htm's is not).

Consequences confirmed by tracing the actual code:
- `simulator.js`'s `window.__livedrop` setter (which rewrites seed rows' frozen 2021 `Data_unix` timestamps to fresh ones on assignment, `simulator.js:753-793`) never installs, so the seed rows render with their raw scraped 2021 timestamps — hence "2670186 minutes ago" (`now − July 2021`, in minutes).
- `simulator.js`'s dead-socket stub (`window.io = simIo`, `simulator.js:837`, which feeds new rows every 3-7s from local data) never installs either, so the page's own `__livedropSocket.init()` tries a real `io('https://key-drop.io:3001', ...)` connection that never succeeds — the ticker never gains a single new row after first paint.

Both original complaints (stale timestamps, ticker not updating) are fully explained by this one missing script tag — not two separate bugs, not something specific to the livedrop feature itself. The fix (`livedrop-ticker`, S-09) was built and verified correctly; its own plan's assumption that "simulator.js already loads before the bundles… on every page type checked" was simply never checked against the homepage specifically.

**Scope note**: fixing the missing script tag also activates every other thing `simulator.js` provides on the homepage for the first time (wallet balance in the header, login bypass, image/asset localization, etc.) — expected and desirable, not scope creep, but worth a broader-than-usual regression pass on this specific page given how much was previously inert there.

Related already-implemented changes: `livedrop-ticker` (S-09, built the mechanism this plan finally connects), `static-serve-baseline` (F-01, the original patching pass that missed index.htm).
