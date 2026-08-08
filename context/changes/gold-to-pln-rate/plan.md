# Gold-Priced Cases Implementation Plan

## Overview

15 real case pages in the archive (`ruby`, `shark`, `wrap-2`, `samurai`, `atum-2`, `amethyst-light`, `diamond-sky`, `emerald-cut`, `gold-digger`, `rubin-rain` under `en/skins/category/`; `wild`, `clipper`, `patrol`, `gun`, `sakai` under `en/category/`) declare `priceFrom: 'gold'` in their own `__case` data — on the real site these are opened by spending gold, not points. Today they cannot be opened at all, at any gold balance, because of two bugs in `simulator.js`. This plan fixes both, so gold gets a real, working purpose for the first time.

## Current State Analysis

- **Bug 1 — the front-end affordability gate is permanently broken for all 15 pages.** The case-opening bundle's own (untouched) client logic reads `balance[case.priceFrom]` — i.e. `balance['gold']` for these 15 pages — and compares it to the case's price before allowing an open. `simulator.js`'s `handleBalance()` (`simulator.js:1170-1183`) only exposes gold under the key `coin`, never `gold`, so this lookup is always `undefined` → `NaN` → the comparison always fails. **Confirmed live**: setting `kd_gold` to 5000 in localStorage (above every listed price, max 19,200) and reloading `ruby.html` still showed "ADD FUNDS TO OPEN 🪙 1,300" and a disabled button — the check is broken regardless of actual balance, not a display quirk.
- **Bug 2 — even if the gate were fixed, `handleOpen()` (`simulator.js:1185-1251`) ignores `priceFrom` entirely.** Its affordability check (`simulator.js:1216`, `if (totalCost > getBalance())`) and its deduction (`simulator.js:1248`, `setBalance(getBalance() - price)`) always read/write the points balance, never gold. A request that reached the open endpoint would still silently charge points instead of gold — e.g. `emerald-cut` would deduct 19,200 points instead of 19,200 gold. The history tag is also hardcoded: `buildHistoryRecord(awarded, caseData, actionId, 'points')` (`simulator.js:1247`), with a comment claiming gold "never routes through handleOpen" — that assumption is what this plan corrects.
- **Bug 3 (downstream of Bug 2) — the admin panel's stats would silently corrupt once Bug 2 is naively fixed.** `kd-admin-7f3a91.html`'s `computeStats()` already excludes `currency === 'gold'` history entries from `totalWonPoints` (`kd-admin-7f3a91.html:220-226`, with a comment: "the mistake is invisible in a table of plain numbers"), but its `actionSpent`/`totalSpent` accumulation (`kd-admin-7f3a91.html:213-215, 244-247`) has no such currency check — it folds every entry's `casePrice` into `totalSpent` unconditionally. Once gold-cost opens start actually working, a single `emerald-cut` open would add 19,200 to `totalSpent`, a PLN-denominated stat — the exact same class of mistake the won-side code already guards against, just on the spent side.
- **Scope, confirmed with the user**: fix the functional bug only. No "gold is worth ~X PLN" display is being added anywhere — each gold-priced case already shows its own gold cost once it's actually openable, and that's sufficient.

### Key Discoveries:

- `getGold()`/`setGold()` (`simulator.js:34-48`) already exist and already mirror `setBalance`'s exact round-then-clamp rule — no new wallet primitive is needed, only using the existing pair from `handleOpen`.
- `buildHistoryRecord()` (`simulator.js:168-182`) already accepts `currency` as an explicit parameter (used by daily-free-case for gold awards) — `handleOpen` just needs to stop hardcoding `'points'`.
- Skins-type gold cases (`ruby.html` etc.) and game-key-type gold cases (`wild.html` etc.) use different item-price shapes (nested `pf[]` array vs a flat top-level `price`) — `handleOpen`'s existing per-roll logic (`simulator.js:1235-1239`) already branches on this correctly for pricing the *won item*; the currency fix is orthogonal (it's about what pays for the case, not what the case awards) and applies identically to both shapes.
- `handleBalance()`'s `coin` field must stay — other code may still depend on it (it's the field `refreshBalanceUI`'s callers and the daily-free-case win flow were built against) — `gold` is added alongside it, not a replacement.

## Desired End State

All 15 gold-priced case pages open normally: the button correctly enables once the player's gold balance covers the price, opening deducts exactly that amount from gold (points balance untouched), the won item lands in inventory as a normal sellable item (unchanged from every other case), and the admin panel's "Total spent" / "Net profit" stats never include a gold-paid case's cost.

Verified by: opening one skins-type gold case and one game-key-type gold case in-browser with sufficient gold, confirming gold deducted / points unchanged / item in inventory; confirming the button stays correctly disabled with insufficient gold and no state changes on a refused attempt; confirming the admin panel's Total Spent figure is unaffected by a gold-paid open.

## What We're NOT Doing

- **Not adding any "gold is worth X PLN" display anywhere** — confirmed out of scope with the user. This plan is the functional fix only.
- **Not changing how gold is earned** (daily-free-case's award logic is untouched) or anything about the Gold Area page (`gold-area`, already implemented, already links to these 15 pages correctly).
- **Not changing the won-item pricing/rarity logic** — items awarded from a gold-priced case are priced and sold exactly like items from any other case of the same type (skin/game-key). Only the case's own opening cost changes currency.
- **Not touching game-key cases' non-sellable behavior, upgrader, or skin-changer** — none of those paths read `caseData.priceFrom`, and this plan doesn't add any.

## Implementation Approach

Two phases against `simulator.js` and `kd-admin-7f3a91.html`, in dependency order: first unblock the front-end gate (so the bug becomes visible/testable as "correctly gated" rather than "permanently stuck"), then fix the actual transaction and the stat it feeds.

## Phase 1: Expose gold to the front-end affordability check

### Overview

Add the missing `gold` field to the mocked `/balance` response, so the case bundle's own (untouched) `balance[case.priceFrom]` check can actually read a real number for the 15 gold-priced pages instead of always getting `undefined`.

### Changes Required:

#### 1. Balance response shape

**File**: `public/keydrop/simulator.js` (`handleBalance()`, ~line 1170-1183)

**Intent**: The response already carries gold under `coin`; add it again under the literal key `gold`, which is the key the bundle actually looks up for `priceFrom: 'gold'` cases. Purely additive — `coin` stays for whatever already depends on it.

**Contract**: `{ pkt: bal, price: bal, PLN: bal, currency: 'PLN', coin: getGold(), gold: getGold() }`.

### Success Criteria:

#### Automated Verification:

- [ ] `npm run verify` passes (existing suite unaffected — purely additive field)

#### Manual Verification:

- [ ] With a low gold balance (below any of the 15 cases' prices), loading `ruby.html` shows "ADD FUNDS TO OPEN" with the correct price, same as before
- [ ] With gold balance set above `ruby.html`'s price (1,300), reloading the page shows the Open button enabled (not stuck disabled) — this is the actual bug fix, confirmed by contrast with the broken pre-fix state (button stayed disabled even at gold balance 5000)
- [ ] Repeat the enabled-button check on one game-key-type gold case (`wild.html`, price 590) to confirm the fix isn't skins-specific

---

## Phase 2: Charge the correct currency, and keep admin stats honest

### Overview

Fix `handleOpen()` to check and deduct gold (not points) when a case's `priceFrom` is `'gold'`, tag its history entry accordingly, and fix the admin panel's spent-total calculation to exclude gold-paid opens the same way it already excludes gold-won items.

### Changes Required:

#### 1. Currency-aware affordability and deduction

**File**: `public/keydrop/simulator.js` (`handleOpen()`, ~line 1185-1251)

**Intent**: Branch on `caseData.priceFrom` once at the top of the function: `'gold'` cases check and deduct against `getGold()`/`setGold()`; everything else keeps today's exact behavior against `getBalance()`/`setBalance()`. Tag the history record with the real currency instead of the hardcoded `'points'`, and correct the now-stale comment claiming gold never reaches this function.

**Contract**: A single `var currency = caseData.priceFrom === 'gold' ? 'gold' : 'points';` drives three existing call sites to branch on it: the affordability check at line 1216 (compare `totalCost` against `getGold()` when `currency === 'gold'`, else `getBalance()` as today), the per-roll deduction at line 1248 (`setGold`/`getGold` vs `setBalance`/`getBalance`), and the `buildHistoryRecord` call at line 1247 (pass `currency` instead of the literal `'points'`). No other line in `handleOpen` changes — the draw logic, inventory recording, and response shape are untouched.

#### 2. Admin stats: exclude gold-paid opens from Total Spent

**File**: `public/keydrop/kd-admin-7f3a91.html` (`computeStats()`, ~line 202-247)

**Intent**: `actionSpent`/`totalSpent` must not count a gold-currency history entry's `casePrice`, mirroring the guard the won-side total (`totalWonPoints`) already has at line 220-226. Track spent gold separately (a `totalSpentGold` figure, unused by any existing display but keeping the accounting honest) rather than silently dropping it.

**Contract**: The `actionSpent[e.actionId] = parseFloat(e.casePrice) || 0` line (currently unconditional) must only populate/count when the entry's `currency !== 'gold'` — since `actionSpent` is keyed and deduped per `actionId` already, this needs the currency check applied at the same point without breaking the existing multi-roll dedup behavior (a 5-roll gold-priced open must still only count once, just into the gold bucket instead of `totalSpent`).

### Success Criteria:

#### Automated Verification:

- [ ] `npm run verify` passes
- [ ] Structural check: `grep -c "priceFrom" public/keydrop/simulator.js` returns ≥1 (the branch is actually present)

#### Manual Verification:

- [ ] Seed a gold balance above 1,300, open `ruby.html`: gold balance decreases by exactly 1,300, points balance is unchanged, the won skin appears in the inventory page and is sellable normally
- [ ] Attempt to open `ruby.html` with gold balance below its price: refused, neither gold nor points balance changes (matches the existing points-case refusal behavior)
- [ ] Repeat the successful-open check on `wild.html` (game-key-type gold case) to confirm both item shapes are handled
- [ ] Open the admin panel after a gold-priced open: "Total spent" / "Net profit" are unaffected by the gold case's cost; opening a normal points-priced case still increases Total Spent exactly as before

---

## Testing Strategy

### Manual Testing Steps:

1. With gold balance below any of the 15 cases' prices, confirm every gold-priced case page shows a correctly-disabled "Add funds" button with the right price.
2. Top up gold above a case's price (admin panel), confirm the button enables and the case opens normally — spin, reveal, correct sound — same as any other case.
3. Confirm gold decreases by exactly the case price and points balance is untouched.
4. Confirm the won item appears in inventory, sellable, priced normally.
5. Confirm the admin panel's Total Spent / Net Profit figures are not affected by a gold-priced open, but still update correctly for a normal points-priced open.
6. Repeat steps 2-4 on one game-key-type gold case in addition to a skins-type one.

## References

- Related prior work: `context/changes/daily-free-case/plan.md` (gold currency introduced), `context/changes/gold-area/plan.md` (incorrectly assumed gold had no client-side spend mechanic), `context/changes/opening-history-stats/plan.md` (existing won-side currency guard this plan mirrors on the spent side)

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands.

### Phase 1: Expose gold to the front-end affordability check

#### Automated

- [x] 1.1 `npm run verify` passes — 6e5ad66

#### Manual

- [x] 1.2 Low gold balance still shows correct disabled "Add funds" state on `ruby.html` — 6e5ad66
- [x] 1.3 Gold balance above price enables the Open button on `ruby.html` (the actual bug fix) — 6e5ad66
- [x] 1.4 Same enabled-button check confirmed on `wild.html` (game-key type) — 6e5ad66

### Phase 2: Charge the correct currency, and keep admin stats honest

#### Automated

- [x] 2.1 `npm run verify` passes — 03dbf2c
- [x] 2.2 `priceFrom` branch present in `simulator.js` — 03dbf2c

#### Manual

- [x] 2.3 Opening `ruby.html` deducts gold exactly, leaves points unchanged, item lands in sellable inventory — 03dbf2c
- [x] 2.4 Insufficient gold refuses the open with no state change — 03dbf2c
- [x] 2.5 Same deduction check confirmed on `wild.html` (game-key type) — 03dbf2c
- [x] 2.6 Admin panel Total Spent / Net Profit unaffected by gold-priced opens, still correct for points-priced opens — 03dbf2c
