---
change_id: dynamic-flavor-stats
title: Freshen the frozen "Last top drop" date on case pages
status: implementing
created: 2026-08-09
updated: 2026-08-09
archived_at: null
---

## Notes

Title: "Last top drop" widget shows a real item but a frozen July 2021 date

Context from user's notes (raw, Polish):
- "LAST TOP DROP na przykład w skrzyni DREAM jest git pokazuje fajnie item i kiedy był wydropiony ale to jest on 9 Jul 2021... trzeba to naprawić i bardzo Zadko ale jednak żeby czasem to się zupdatowalo." — the LAST TOP DROP widget (e.g. on the DREAM case) looks fine, shows the item and when it dropped, but the date is "9 Jul 2021" — needs fixing so it occasionally updates.
- "w stopce na dole jak są statystyki case opened upgrade users itd to żeby to się zmieniało oczywiście w zależności od kategorii online może być co chwilkę ussers rzadziej, cases może ciutkę częściej itd..." — footer stats (case opened, upgrades, users, etc.) should change over time, at different rates per category.

This is change #10 of the 12-item backlog, combining items 12 and 13 from the original triage.

**Item 13 (footer stats) is already fully resolved — no work needed.** Confirmed live: `simulator.js` already drives `.s-open-case`/`.s-upgrade`/`.s-users`/`.s-online` via a self-rescheduling fake-socket (`simIo`, ~simulator.js:979-1023) with randomized per-stat cadences (already varying: `online` even fluctuates down as well as up, not just monotonic increase) — this has been working correctly on every case page all along. It was ALSO frozen on the homepage specifically, but only because the homepage never loaded `simulator.js` at all — the immediately-prior change in this same backlog (`livedrop-freshness-and-sourcing`) fixed that missing script tag, which fixed footer stats on the homepage as a side effect, confirmed live post-fix (watched `.s-open-case`/`.s-online` genuinely change over a 6-second wait on `index.htm`). Nothing further to do here.

**Item 12 (Last top drop) is a real, unaddressed gap.** `dream.html`'s `__case.topDrops` array (~30 scraped entries) has every `droppedAt` timestamp frozen in the `2021-07-08` to `2021-07-11` range — confirmed via direct inspection. No code anywhere in `simulator.js` touches `topDrops` at all; it's pure static scraped content. This plan covers only this part.

Related already-implemented changes: `livedrop-ticker` (S-09, the established "make a frozen 2021 timestamp feel current" precedent this plan reuses), `livedrop-freshness-and-sourcing` (just-landed, resolved item 13 as a side effect).
