# Daily Free Case Implementation Plan

## Overview

Make the daily free case openable and introduce gold as a second currency. This is roadmap **S-10**, covering FR-020 and FR-022.

## Current State Analysis

`en/Daily_free.html` is patched and loads the same `loser` spinner bundle the paid cases use, so the animation path is already proven by S-01 and S-02.

Its data lives under `window.__loser` rather than `window.__case` — a different global with a different shape, which is why an earlier pass wrongly concluded the page had no drop table. It carries 22 items awarding 5 to 500 GOLD, `price: 0`, `maxRowCount: 1`, and `endpoint: 'Free_money/odbierz'`.

Two gaps:

- **No weights.** The items carry no `pfPercent`; the distribution lived server-side and was never captured.
- **No gold.** `simulator.js` models only `kd_balance`. Gold appears nowhere, though the balance payload already carries a vestigial `coin: 0` field.

Artwork is entirely missing — every item points at `/web/assets/daily-case/`, a directory that does not exist.

## Desired End State

Opening the daily case spins the real reel and credits a gold award to a gold balance that persists, displays alongside points, and is controllable from the admin panel.

### Key Discoveries:

- `__loser.endpoint` is `Free_money/odbierz` — a fifth endpoint for the interception layer S-01 established.
- `price: 0` and `maxRowCount: 1` — free, single-roll, so no affordability gate applies.
- `__loserImplementation.onEnter()` opens a `captchafree-modal` and returns `false`, gating the flow behind a captcha by default. `__promoCode` on the same page sets `useRecaptcha: false`, so this is configuration rather than a hard requirement.
- `simulator.js:196` already returns `coin: 0` in the balance payload — the natural carrier for gold.
- All 22 items depend on `graceful-missing-art` (S-05), and their placeholders must render an **amount** ("500 GOLD"), not a skin name.

## What We're NOT Doing

- Not making gold spendable — the real site's gold sinks were server-side, and `gold-area` (S-11) covers that page separately.
- Not implementing promo codes; `__promoCode` is out of scope here.
- Not adding gold to the upgrader or case purchasing — points remain the only spendable currency.
- Not inventing artwork for the daily case.

## Implementation Approach

Treat gold as a sibling balance to points: its own stored value, its own display, its own admin controls — but explicitly not interchangeable with points and not spendable anywhere.

Serve the `Free_money/odbierz` endpoint through the existing interception routing, drawing from `__loser.items` with a chosen distribution, and credit gold rather than points.

## Critical Implementation Details

**The distribution is invented, and must be labelled as such.** Every other value in this project replicates captured data; this one cannot, because the weights were server-side. Whatever curve is chosen should be defined in one visible place with a comment saying it is a local approximation, so nobody later mistakes it for keydrop's real numbers.

**Gold must not become spendable by accident.** Points buy cases and stake upgrades; gold does neither. Keeping them in separate keys with separate write paths prevents a later slice from casually treating them as one pool.

**The captcha gate must be bypassed, not satisfied.** `onEnter` returns `false` and opens a modal. The flow needs that path neutralised so the spin can start.

---

## Phase 1: Gold currency

### Overview

Add a gold balance with persistence, display, and admin control.

### Changes Required:

#### 1. Gold balance state

**File**: `public/keydrop/simulator.js`

**Intent**: Track gold as a first-class balance distinct from points.

**Contract**: A new `localStorage` key holds the gold balance, read and written through helpers mirroring the wallet's rounding and clamping rules but kept entirely separate from `kd_balance`. Gold is exposed in the balance response payload via the existing `coin` field. No code path converts between gold and points.

#### 2. Gold display

**File**: `public/keydrop/simulator.js`

**Intent**: Show gold where the site shows it, alongside the points balance.

**Contract**: The header balance element introduced by `wallet-session-integrity` (S-03) is extended to show gold beside points, using the same construction approach and updating through the same refresh path.

#### 3. Admin controls for gold

**File**: `public/keydrop/kd-admin-7f3a91.html`

**Intent**: Give the owner the same control over gold as over points.

**Contract**: The panel gains add, set, and display for gold, using the shared rounding rule. The gold key joins the panel's single reset key list.

### Success Criteria:

#### Automated Verification:

- Gold persists across reloads independently of points
- Setting gold does not alter points, and vice versa
- Gold appears in the balance payload's `coin` field
- Admin add and set produce exact gold values, with negatives clamped to zero
- Admin reset zeroes both balances
- No code path converts gold to points or spends gold

#### Manual Verification:

- Gold is visible in the header alongside points on a case page and the daily page
- Admin panel gold controls behave like the points controls

**Implementation Note**: Runs unattended — `npm run verify` is the gate. Report, do not pause. If a success criterion cannot be met, stop and say why rather than weakening the criterion.

---

## Phase 2: Opening the daily case

### Overview

Make the free case spin and award gold.

### Changes Required:

#### 1. `Free_money/odbierz` interception

**File**: `public/keydrop/simulator.js`

**Intent**: Serve the daily case's award locally so the reel resolves.

**Contract**: The endpoint is routed through the interception layer alongside the existing case endpoints. It draws one item from `__loser.items` using the local distribution, credits the award to the gold balance, and returns a response in the shape the `loser` bundle expects for a single-row result. Nothing is deducted — `price` is 0.

#### 2. Local award distribution

**File**: `public/keydrop/simulator.js`

**Intent**: Supply the weights the archive does not contain.

**Contract**: A weighting over the 22 award values in which small awards are common and large awards rare, defined in one place and explicitly commented as a local approximation rather than keydrop's real distribution.

#### 3. Captcha gate bypass

**File**: `public/keydrop/simulator.js`

**Intent**: Allow the flow to start, since the captcha it defers to cannot be satisfied offline.

**Contract**: `__loserImplementation.onEnter` is neutralised so the spin proceeds, and the `onError` recaptcha branch cannot be reached by the local response path.

### Success Criteria:

#### Automated Verification:

- Opening the daily case completes a spin and returns one award
- The awarded amount matches one of the 22 defined values
- Gold increases by exactly the awarded amount
- Points are unchanged by a daily-case opening
- Over many draws, small awards occur more often than large ones
- No captcha modal blocks the flow
- No request reaches `key-drop.com`
- Items render via the rarity-card fallback showing the gold amount, not a broken image

#### Manual Verification:

- The spin looks and sounds like a paid case opening
- The win modal shows the gold amount sensibly
- The header gold value updates immediately after the award

**Implementation Note**: Runs unattended — `npm run verify` is the gate. Report, do not pause. If a success criterion cannot be met, stop and say why rather than weakening the criterion.

---

## Testing Strategy

Verified through `verification-harness` (F-02), extended with gold assertions. The distribution check is deliberately loose — the curve is a local approximation, so the assertion is directional (small awards more common) rather than exact.

### Manual Testing Steps:

1. Note the gold balance, open the daily case, confirm it rises by the awarded amount.
2. Confirm the points balance is untouched.
3. Open repeatedly; confirm large awards are visibly rarer.
4. Set gold from the admin panel; confirm the header updates.
5. Reset; confirm both balances zero.

## Performance Considerations

None meaningful — a single draw over 22 items.

## Migration Notes

Existing players' point balances are untouched. Gold starts at zero. The new key is additive.

## References

- Related research: `context/changes/daily-free-case/research.md`
- Prerequisite: `context/changes/wallet-session-integrity/plan.md` — the header balance element gold extends
- Interception routing: `context/changes/skins-cases-open/plan.md`
- Placeholder rendering: `context/changes/graceful-missing-art/plan.md`
- Admin reset hook: `context/changes/hidden-admin-panel/plan.md`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles.

### Phase 1: Gold currency

#### Automated

- [x] 1.1 Gold persists across reloads independently of points — 5c57217
- [x] 1.2 Setting gold does not alter points, and vice versa — 5c57217
- [x] 1.3 Gold appears in the balance payload's `coin` field — 5c57217
- [x] 1.4 Admin add and set produce exact values, negatives clamped — 5c57217
- [x] 1.5 Admin reset zeroes both balances — 5c57217
- [x] 1.6 No code path converts gold to points or spends gold — 5c57217

#### Manual

- [x] 1.7 Gold visible in the header alongside points — 5c57217
- [x] 1.8 Admin gold controls behave like the points controls — 5c57217

### Phase 2: Opening the daily case

#### Automated

- [x] 2.1 Opening completes a spin and returns one award — 16f94ba
- [x] 2.2 Awarded amount matches one of the 22 defined values — 16f94ba
- [x] 2.3 Gold increases by exactly the awarded amount — 16f94ba
- [x] 2.4 Points unchanged by a daily-case opening — 16f94ba
- [x] 2.5 Small awards occur more often than large ones — 16f94ba
- [x] 2.6 No captcha modal blocks the flow — 16f94ba
- [x] 2.7 No request reaches `key-drop.com` — 16f94ba
- [x] 2.8 Items render via the rarity-card fallback with the gold amount — 16f94ba

#### Manual

- [x] 2.9 Spin looks and sounds like a paid case opening — 16f94ba
- [x] 2.10 Win modal shows the gold amount sensibly — 16f94ba
- [x] 2.11 Header gold updates immediately — 16f94ba
