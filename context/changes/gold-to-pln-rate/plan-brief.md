# Gold-Priced Cases — Plan Brief

> Full plan: `context/changes/gold-to-pln-rate/plan.md`

## What & Why

This started as "the gold-to-PLN conversion looks wrong." Research found something bigger: 15 real case pages in the archive (RUBY, SHARK, WRAP, SAMURAI, and 11 others) are supposed to be opened with gold, not points — but a bug makes them permanently unopenable at any gold balance, and a second bug would silently charge the wrong currency even if the first were fixed. This plan fixes both, giving gold a real, working purpose for the first time.

## Starting Point

Confirmed live in-browser: setting gold to 5000 (far above every gold case's price) and reloading a gold-priced case page still showed a disabled "Add funds to open" button. The case bundle's own affordability check looks for a `gold` field in the balance response that `simulator.js` never provides (it only provides `coin`) — so the check always fails. Separately, the actual open-handler ignores which currency a case is priced in and always charges points.

## Desired End State

All 15 gold-priced cases behave like every other case: the button correctly enables once you have enough gold, opening deducts gold (not points), the won item lands in your inventory sellable as normal, and the admin panel's spending stats stay accurate.

## Key Decisions Made

| Decision | Choice | Why (1 sentence) | Source |
| --- | --- | --- | --- |
| Scope | Fix the functional bug only — no "gold is worth ~X PLN" label anywhere | Confirmed with the user: each case already shows its own gold cost once openable, which is enough | Plan (user-confirmed) |
| Root-cause framing | Two bugs, not one — a broken front-end balance check, and a currency-blind backend deduction | Both confirmed independently via live browser testing and code reading; fixing only one would leave the other live | Plan |
| Admin stats | "Total Spent" must exclude gold-paid case costs | Mirrors the existing guard that already excludes gold *winnings* from points totals — without this, fixing the open bug would silently corrupt a different stat | Plan |

## Scope

**In scope:**
- Add the missing `gold` field to the mocked balance response
- Make case-opening check and deduct the correct currency based on each case's own `priceFrom`
- Keep the admin panel's Total Spent / Net Profit stats accurate once gold-paid opens start working

**Out of scope:**
- Any "gold is worth X PLN" display, anywhere
- Gold earning logic, the Gold Area page, upgrader, skin-changer — untouched
- Anything about the 87/14 regular points-priced cases — their behavior is preserved exactly

## Architecture / Approach

Two files change: `simulator.js` (the balance mock and the open handler) and `kd-admin-7f3a91.html` (the stats calculation). Both fixes key off a field, `priceFrom`, that already exists in every case's own data — nothing new needs to be invented, only read and respected.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Expose gold to the front-end gate | The 15 cases' Open button correctly enables/disables based on real gold balance | Low — single additive field |
| 2. Correct currency + honest stats | Opening a gold case actually charges gold, not points; admin stats stay correct | Medium — touches real money-handling code; verified live on both a skins-type and game-key-type case |

**Prerequisites:** None — both phases are scoped against code already fully read and understood.
**Estimated effort:** Small-to-medium — one session, two phases, money-handling code so verified carefully.

## Open Risks & Assumptions

- Assumes no other code path reads the balance response's `coin` field in a way that would conflict with also adding `gold` — confirmed additive-only by design (nothing is removed).

## Success Criteria (Summary)

- Every one of the 15 gold-priced cases can be opened once the player has enough gold, and refuses correctly when they don't
- Opening one deducts gold exactly, never touches points
- The admin panel's spending stats are never distorted by a gold-priced open
