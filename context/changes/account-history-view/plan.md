# Account History View Implementation Plan

## Overview

Make My Account's item grid a permanent record: every item ever won stays visible — held, sold, or staked into an upgrade — instead of disappearing on sell. Add the real key-drop triangle-pattern background decoration behind the profile card. This requires backend changes first: today, the upgrader never writes to history at all, and selling never marks what happened to an item's history entry.

## Current State Analysis

- `kd_history` (`simulator.js:108-161`) is written by `handleOpen` (case-opens, `currency: 'points'`) and the daily free case handler (`currency: 'gold'`). It is documented as append-only and today genuinely never mutates after being written.
- `handleUpgrade` (`simulator.js:1560+`) never calls `appendHistoryRecord`. Staked source items are removed from `kd_inventory` (`simulator.js:1608-1611`) with no trace left anywhere; a won target item is added to `kd_inventory` only (`simulator.js:1616-1629`), with no history entry at all.
- `handleSell`/`handleSellAll` (`simulator.js:1232-1264`) only mutate `kd_inventory` — the matching history entry (if any) is left untouched, so there is no durable record that a sale happened.
- `kd-account.html`'s current item grid renders from `window.__simWallet.getInventory()` only — an item's card is literally removed from the DOM the moment it's sold, which is the exact behavior this change replaces.
- The real key-drop triangle decoration is a genuine local asset: an inline SVG with class `triangles` (`public/keydrop/en/Login_page.html:1180-1229`, 49 small triangle `<path>` elements, `viewBox="0 0 931.3 148.7"`), styled by `.triangles{width:58.20625rem;height:9.29375rem;position:absolute;...fill:hsla(0,0%,100%,.05)}` in `public/keydrop/web/KD/scss/index-d8649c668b.css`. Used today inside a modal (`kyc-modal`), not on any account-style page — reusing it here is a new but faithful application of a real, already-local asset.
- `kd-admin-7f3a91.html` already has a proven pattern for keeping a large, ever-growing log responsive: batched incremental rendering with a "Show more" button (`HISTORY_PAGE_SIZE = 40`, `appendHistoryBatch()`, `kd-admin-7f3a91.html:422-447`).

## Desired End State

Opening My Account shows every item ever won, newest first, paginated. A still-held sellable item shows its price and a working Sell button (unchanged from today). A sold item shows a green-bordered "SOLD" tag with the exact credited amount. An item staked into an upgrade shows a pink-bordered "UPGRADE" tag. A won upgrade target item shows up in the grid the same as a case-won item, tagged "RECEIVED". "Total held value" and "Sell all" continue to apply only to currently-held sellable items — unchanged in meaning. A subtle triangle-pattern decoration sits behind the profile card, matching the real site's use of the same asset.

### Key Discoveries:

- `simulator.js:121-125` (`appendHistoryRecord`) and `simulator.js:108-119` (`getHistory`/`setHistory`) are the only functions that ever touch `kd_history` — a new `markDisposition` helper alongside them is the single place disposition gets set, guarded so it only ever fires once per entry.
- `simulator.js:1232-1264` (`handleSell`/`handleSellAll`) already have the exact loser_id and price needed to mark disposition at the moment of sale — no new lookup required.
- `simulator.js:1576-1611` (`handleUpgrade`'s stake-consumption) already isolates `stakedRecords` (the exact items being consumed) before removing them from inventory — the natural point to mark each one's history entry as staked.
- Every item that can ever appear in `kd_inventory` already gets a `kd_history` entry at award time, **except** an upgrade-won target item — Phase 1 closes that one gap so history becomes a complete superset of everything ever held.

## What We're NOT Doing

- Not distinguishing "staked and won" from "staked and lost" on the staked item's own badge — confirmed with the user: a single generic "UPGRADE" tag, matching the real site's badge language, not a custom win/loss-aware label.
- Not capping or pruning historical entries — every item stays visible forever (paginated, not deleted). The admin panel's "Reset everything" remains the only way to clear it, unchanged from today.
- Not tiling the triangle pattern across the whole page — confirmed with the user: behind the profile card only, matching how the real site actually uses this asset (a focused accent in a modal, not page-wide texture).
- Not changing what "Total held value" or "Sell all" count — both stay scoped to currently-held sellable items, exactly as today.

## Implementation Approach

Extend `kd_history` with a one-time-settable `disposition` field rather than introducing a second log — the original award facts (title, price, case, wonAt) never change; disposition is written once, when an item's fate is decided, and never again. `handleUpgrade` gains the one missing `appendHistoryRecord` call it needs to make history complete. `kd-account.html`'s grid switches its data source from `getInventory()` to `getHistory()`, cross-referencing current `getInventory()` only to decide whether a given entry is still held (and thus sellable).

## Phase 1: History disposition model

### Overview

Add disposition tracking to `kd_history` and wire it into every place an item's status changes: sold, staked into an upgrade, or won from an upgrade.

### Changes Required:

#### 1. Disposition helper

**File**: `public/keydrop/simulator.js`

**Intent**: A single function that marks a history entry's fate exactly once, by `loser_id`. Guarded so a second call for the same entry is a no-op — disposition, once set, is terminal.

**Contract**: `markDisposition(loserId, disposition)`, placed alongside `appendHistoryRecord`/`getHistory`/`setHistory` (`simulator.js:108-125`). `disposition` shape: `{ type: 'sold', at: <ms>, credited: <number> }` or `{ type: 'staked', at: <ms> }`. Internal only — not exposed via `window.__simWallet`, since only `simulator.js`'s own handlers ever need to call it.

#### 2. Mark sold items

**File**: `public/keydrop/simulator.js`

**Intent**: `handleSell` and `handleSellAll` call `markDisposition` with the exact credited price at the moment of sale, immediately after (or alongside) their existing inventory mutation.

**Contract**: `handleSell` (`simulator.js:1232-1248`) and `handleSellAll` (`simulator.js:1250-1264`) each gain one `markDisposition(loserId, { type: 'sold', at: Date.now(), credited: price })` call per sold item — same `price`/`loser_id` values already in scope, no new lookups.

#### 3. Mark staked items and log upgrade wins

**File**: `public/keydrop/simulator.js`

**Intent**: Every item consumed as upgrade stake gets marked `staked`, regardless of whether the upgrade is won or lost — the stake is gone either way. A won target item gets a brand-new history entry (it never had one before), so it shows up in the permanent grid at all.

**Contract**: In `handleUpgrade` (`simulator.js:1560+`), after the existing stake-consumption (`simulator.js:1608-1611`), call `markDisposition` for every `stakedRecords` entry. In the win branch (`simulator.js:1616-1629`), add one `appendHistoryRecord(buildHistoryRecord(...))` call for the target item — `currency: 'points'`, `caseTitle: 'Upgrader'`, a fresh `nextActionId()` (this is a single-item award, not a multi-roll open, so a shared actionId across rolls doesn't apply here).

### Success Criteria:

#### Automated Verification:

- `npm run verify:audit` passes
- New/extended browser tests confirm: selling an item marks its history entry `{ type: 'sold', credited: <exact price> }` and the entry is never removed from `kd_history`; staking items into an upgrade (win and lose cases) marks each staked entry `{ type: 'staked' }`; a won upgrade target produces a new `kd_history` entry with `caseTitle: 'Upgrader'`; a lost upgrade produces no new history entry (only the staked marks); admin reset clears disposition along with everything else in `kd_history` (already covered by the existing `resetHistory()` wipe — confirm this explicitly)
- Existing `upgrader.spec.js` and `inventory.spec.js` suites still pass unmodified where their assertions are about balance/inventory, not history

#### Manual Verification:

- None required for this phase — fully covered by automated checks (no UI changes yet)

---

## Phase 2: Rewrite the item grid and add the background

### Overview

`kd-account.html`'s "Your items" grid renders from full history (paginated), with status badges per the disposition model from Phase 1. Add the triangle background behind the profile card.

### Changes Required:

#### 1. Grid renders from history, paginated

**File**: `public/keydrop/kd-account.html`

**Intent**: Replace the current `getInventory()`-driven render with one driven by `getHistory()` (newest first), batched the same way `kd-admin-7f3a91.html`'s history log already is (`HISTORY_PAGE_SIZE`, a "Show more" button revealing more on demand) rather than building hundreds of cards at once. For each history entry, look it up in current `getInventory()` by `loser_id`: if found, render exactly as today (price + Sell button, or "Not sellable" tag for game-key items); if not found, render a status tag from `entry.disposition` — green "RECEIVED"-style tag repurposed as unavailable... no: if not found and `disposition.type === 'sold'`, a green-bordered "SOLD — $<credited>" tag; if `disposition.type === 'staked'`, a pink-bordered "UPGRADE" tag; if disposition is missing (defensive fallback for any pre-existing entry from before this change shipped), a neutral "No longer held" tag rather than crashing or misrepresenting it.

**Contract**: `[data-inv="list"]` keeps rendering `[data-inv-item]`/`[data-loser-id]` cards (existing selectors preserved for continuity), but the render function's data source and per-card status logic change as described. `[data-inv="total"]` and the `sell-all-btn`'s enabled state continue to derive from `getInventory()` only, unchanged. A new `[data-inv="more-btn"]` button (mirroring `kd-admin-7f3a91.html`'s `[data-admin="history-more"]` pattern) drives the batch reveal.

#### 2. Triangle background

**File**: `public/keydrop/kd-account.html`

**Intent**: Add the real `triangles`-class SVG (copied verbatim from `Login_page.html:1180-1229` — same 49 paths, same viewBox) as a low-opacity decorative layer positioned behind the profile section only, matching its real-site sizing/opacity (`width:58.20625rem;height:9.29375rem;...fill:hsla(0,0%,100%,.05)`).

**Contract**: A `<svg class="triangles">` element (with the matching CSS rule added to this page's own `<style>` block, not a shared stylesheet) placed immediately before or behind `.profile-section` with `position: absolute` / appropriate stacking so it sits behind the profile card content without intercepting clicks (`pointer-events: none`).

### Success Criteria:

#### Automated Verification:

- `npm run verify:audit` passes
- Rewritten `tests/browser/account-page.spec.js` item-grid suite passes: a sold item's card persists with a "SOLD" tag and its exact credited price instead of disappearing; a staked item's card persists with an "UPGRADE" tag; a held item still shows its Sell button and sells correctly; pagination reveals more entries on "Show more" click; `[data-inv="total"]` and `sell-all-btn` still reflect only currently-held sellable items
- The page issues zero external network requests (existing check, re-confirmed — the triangle SVG is inline, not fetched)

#### Manual Verification:

- The account page visually shows the triangle decoration behind the profile card, subtle and not overwhelming, matching the real site's use of the same asset
- Selling an item leaves its card visible with a correct SOLD tag instead of vanishing
- Staking items into the upgrader (both a win and a loss) leaves the staked cards visible with an UPGRADE tag, and a win adds a new RECEIVED-tagged card for the target
- With a large seeded history, the grid paginates cleanly via "Show more" rather than rendering everything at once

---

## Phase 3: Full verification pass

### Overview

Run the complete suite and do one real end-to-end browser pass tying case-opening, selling, and the upgrader together through the rebuilt account page.

### Changes Required:

No new file changes expected — this phase is verification-only. If `npm run verify` surfaces a regression from Phase 1 or 2, fix it here.

### Success Criteria:

#### Automated Verification:

- `npm run verify` (full suite: audit + all browser tests) passes end to end with zero regressions

#### Manual Verification:

- End-to-end pass in the browser: open a case and win an item → see it RECEIVED in My Account → sell it → see it SOLD with the correct credited amount, still visible → open the upgrader, stake a different held item → see it UPGRADE-tagged in My Account afterward (both a win and a loss run, to see both outcomes) → confirm total held value and Sell all still only reflect what's actually still held

---

## Testing Strategy

### Unit Tests:

- Disposition marking: sold, staked (win and lose), and the upgrade-win history entry (Phase 1)

### Integration Tests:

- Full account-page grid behavior against the new history-driven render, including pagination (Phase 2)

### Manual Testing Steps:

1. Open a case, win an item, confirm it shows RECEIVED in My Account.
2. Sell it, confirm it stays visible with a SOLD tag and the exact price credited.
3. Open a case again, win a different item, stake it in the upgrader for a loss, confirm it shows UPGRADE-tagged afterward.
4. Repeat staking for a win, confirm both the staked item (UPGRADE tag) and the newly won target (RECEIVED tag) appear.
5. Seed a large history (30+ entries) and confirm "Show more" paginates correctly.
6. Confirm Total held value and Sell all still only count currently-held sellable items.

## Performance Considerations

Batched/incremental rendering (Phase 2) keeps the grid responsive regardless of history size, following the exact pattern already proven in `kd-admin-7f3a91.html`.

## Migration Notes

No migration needed. Existing `kd_history` entries simply have no `disposition` field (`undefined`), which Phase 2's render logic treats as the defensive "No longer held" fallback if such an entry is ever found outside current inventory — this only affects entries created before this change ships, in a browser profile that already has play history.

## References

- Related research: this plan was written from direct codebase investigation (see `change.md` Notes) rather than a separate `/10x-research` pass — the exact call sites, line numbers, and existing patterns were confirmed by reading `simulator.js`, `kd-admin-7f3a91.html`, and `Login_page.html` directly.
- Precedent for batched rendering: `public/keydrop/kd-admin-7f3a91.html:422-447`
- Precedent for append-only history discipline: `context/changes/opening-history-stats/plan.md`
- Real triangle asset: `public/keydrop/en/Login_page.html:1180-1229`, `public/keydrop/web/KD/scss/index-d8649c668b.css`
- Prior change this builds on: `context/changes/my-account-page/plan.md`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: History disposition model

#### Automated

- [x] 1.1 `npm run verify:audit` passes — 07cd9a8
- [x] 1.2 Disposition marking (sold/staked/upgrade-win-logged) covered and passing — 07cd9a8
- [x] 1.3 Existing `upgrader.spec.js`/`inventory.spec.js` suites still pass unmodified — 07cd9a8

### Phase 2: Rewrite the item grid and add the background

#### Automated

- [x] 2.1 `npm run verify:audit` passes — bd0ef6d
- [x] 2.2 Rewritten `account-page.spec.js` item-grid suite passes (sold/staked persistence, pagination, held-item Sell still works) — bd0ef6d
- [x] 2.3 Zero external network requests confirmed — bd0ef6d

#### Manual

- [x] 2.4 Triangle decoration visible behind the profile card, subtle — bd0ef6d
- [x] 2.5 Sold item stays visible with correct SOLD tag — bd0ef6d
- [x] 2.6 Staked items (win and lose) show UPGRADE tag; a win also adds a new RECEIVED card — bd0ef6d
- [x] 2.7 Large seeded history paginates cleanly — bd0ef6d

### Phase 3: Full verification pass

#### Automated

- [x] 3.1 `npm run verify` (full suite) passes end to end — 61295c9

#### Manual

- [x] 3.2 End-to-end pass: open → win → sell → SOLD; stake → win/lose → UPGRADE tags; totals still correct — 61295c9
