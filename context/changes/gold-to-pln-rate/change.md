---
change_id: gold-to-pln-rate
title: Fix the 15 gold-priced cases, permanently stuck unopenable, and give gold a real PLN-equivalent worth
status: implementing
created: 2026-08-08
updated: 2026-08-08
archived_at: null
---

## Notes

Title: Fix gold's implied value — it should not be worth the same as 1 PLN per unit

Context from user's notes (raw, Polish):
- "przeliczanie golda to nie jest 1 do 1 na PLN tylko wiele mniej(ale nie pamietam wiec musisz zrobić wyliczenia)" — gold-to-PLN conversion is not 1:1, it's worth much less, but the user doesn't remember the exact rate — needs research/calculation, not a user-supplied number.

This is change #2 of the 12-item backlog triaged against the already-implemented roadmap (all S-01..S-13 slices are status: implemented). Prioritized second (economy correctness, visible wherever gold is earned/spent).

Related already-implemented changes: `daily-free-case` (introduces gold as a second currency, S-10), `gold-area` (S-11, the Free Gold page where gold is presumably spent/redeemed). `currency-display-consistency` (change #1, just implemented) fixed PLN *display* formatting but explicitly did NOT touch the gold exchange rate — that's this change's job.

Open question for planning: is there a real key-drop.com gold-to-PLN rate recoverable from the archive (bundle constants, promo-code redemption values, etc.), or does one need to be derived/approximated the way `daily-free-case`'s own gold-award distribution was (documented in that change as "a local approximation, verified directionally")? This needs research before a rate can be chosen.

**Major discovery during planning research (2026-08-08):** this is not just a display/labeling issue. 15 real case pages in the archive (`ruby`, `shark`, `wrap-2`, `samurai`, `atum-2`, `amethyst-light`, `diamond-sky`, `emerald-cut`, `gold-digger`, `rubin-rain` under `en/skins/category/`; `wild`, `clipper`, `patrol`, `gun`, `sakai` under `en/category/`) carry `priceFrom: 'gold'` in their own `__case` data — meaning on the real site these are opened by spending **gold**, not points. Two real bugs, confirmed live in-browser:

1. **The case bundle's own client-side affordability check is permanently broken for all 15 pages.** The bundle reads `balance[case.priceFrom]` — i.e. `balance['gold']` — and compares it to the case's gold price. `simulator.js`'s mocked `/balance` response only exposes gold under the key `coin`, never `gold`, so this lookup is always `undefined`/`NaN` and the check always fails. Confirmed by setting `kd_gold` to 5000 in localStorage (far above every listed price, max 19,200) and reloading `ruby.html`: the button still read "ADD FUNDS TO OPEN 🪙 1,300" and stayed disabled. **These 15 pages cannot be opened by any player at any gold balance today** — not a display bug, a full functional break.
2. **Even if the front-end gate is fixed, `simulator.js`'s `handleOpen` (~line 1185-1220) ignores `priceFrom` entirely** — it always reads `caseData.price` and compares/deducts against `getBalance()` (points), never `getGold()`. So a request that reaches the open endpoint directly would still silently overcharge points instead of gold (e.g. `emerald-cut` would deduct 19,200 points instead of 19,200 gold).

This reframes the change: fixing these 15 pages to be genuinely openable with gold *is* gold's real, designed spend mechanic — `gold-area`'s plan (S-11, already implemented) said "not making gold spendable, the real site's gold sinks were server-side," which turns out to be incorrect; the sink is fully client-side data already sitting in the archive. The originally-planned "what's gold worth in PLN" question is now secondary color/information rather than the primary defect.

A derived rate (for context, not yet a plan decision): expected PLN value of each gold-case's loot pool ÷ its gold price, computed from the real archived `pfPercent`/`pf.odds`/`pf.price` data across all 15 cases, clusters tightly at **~0.0017–0.0029 PLN per gold** (median ≈0.0022, i.e. roughly 1 PLN ≈ 400-450 gold) — cross-checked against real-money cases' own house edge (~90-95% RTP) for sanity. This is a solid, archive-derived number if a displayed "worth" figure is still wanted once the spend-mechanic bug is fixed.
