# Inventory Implementation Plan

## Overview

Keep the skins won from cases, let the player see everything they own, and let them sell any of it back. This is roadmap **S-07**, covering FR-014 through FR-016.

It is also the substrate for three later slices — `opening-history-stats` (S-06), `upgrader` (S-08), and `skin-changer` (S-12) — so the record shape defined here is a contract, not an implementation detail.

## Current State Analysis

Nothing persists but the wallet. `simulator.js` writes exactly two `localStorage` keys — `kd_balance` and `kd_next_loser_id` — and neither holds items. The open handler builds its `wonItems` array, returns it in the response, and lets it fall out of scope. No inventory or profile page exists anywhere in the archive; it was never scraped.

Selling exists but is credit-only: `sell/{id}` (lines 165-175) looks the item up in `__case.items` and credits its price without removing anything, which is harmless today precisely because nothing remembers.

The post-opening winnings modal is present on skins pages (10 references in `ak-47.html`) and absent on game-key pages (0 in `brass.html`) — game keys are not sellable skins.

## Desired End State

Every award is retained with a stable per-instance identity. A page lists what the player owns, and selling an item credits its price and removes that instance. Sold items cannot be sold twice.

### Key Discoveries:

- `simulator.js:20-24` — `nextLoserId()` already mints a unique, monotonic `loser_id` per awarded roll, stamped onto each item as `loser_id`/`id_loser`. This is the natural primary key: a five-roll can award the same catalogue item repeatedly, and each copy must be independently sellable.
- Every field the downstream consumers need already exists on `__case.items` entries — `id`, `title`, `fullTitle`, `cover`, `color`, `price`, `platform`. Only a timestamp and the source case are missing.
- `upgrader` (S-08) imposes the tightest constraint: it values a stake against a target, so a **per-instance price** must be stored, not looked up later.
- `skins-cases-open` (S-01) Phase 2 introduces in-memory award recording for sell-all; this slice makes that record durable rather than replacing it.
- `hidden-admin-panel` (S-04) Phase 2 defines a single reset key list explicitly so later slices can extend it — that is this slice's hook.
- `localStorage` is capped near 5MB; a record is roughly 200 bytes, so growth is a non-issue at single-user scale but is unbounded in principle.

## What We're NOT Doing

- Not building a keydrop-styled inventory page — like the admin panel, this is a functional surface, not part of the simulated site.
- Not implementing the upgrader, history, or skin changer — this slice only provides what they read.
- Not adding trade, withdrawal, or any Steam-facing concept.
- Not capping the inventory (see Open Questions in research — deliberately deferred).
- Not changing drop logic, interception routing, or artwork behaviour.

## Implementation Approach

Persist awards at the single point where they are created — the open handler — keyed by the `loser_id` the simulator already generates. Store a self-contained snapshot of each item rather than a reference into `__case`, because `__case` only exists on the page of the case that produced it; an inventory page has no access to it.

Then make selling a removal, and add a plain page that lists holdings.

## Critical Implementation Details

**Store a snapshot, not a reference.** `__case` is page-scoped. An entry that records only a catalogue `id` cannot be rendered on the inventory page or valued by the upgrader, because neither has the originating case's drop table in memory.

**Sell must remove.** Today's handler credits and forgets. Once items persist, a sell that does not remove the instance is an unlimited money exploit — sell the same `loser_id` repeatedly and the balance climbs forever. This is the single most important correctness property in the slice.

**Game-key awards are stored but not sellable.** They have no sell UI on their own pages and no upgrader use, but omitting them would leave `opening-history-stats` with an incomplete record. Store them, flag them, and refuse sells against them.

---

## Phase 1: Persist awards and make selling a removal

### Overview

Record every award durably and make the sell paths operate on that record.

### Changes Required:

#### 1. Inventory record and write path

**File**: `public/keydrop/simulator.js`

**Intent**: Retain each awarded item so it survives the page it was won on, and so later slices can read a complete, self-contained record.

**Contract**: A new `localStorage` key holds an array of award records. Each record is keyed by `loser_id` and carries a self-contained snapshot: catalogue `id`, `title`, image URL (the **localised** one, so the inventory page can render it without re-running URL rewriting), `color`, `price` at time of award, the source case title, a timestamp, and a flag distinguishing sellable skins from game keys. Records are appended in the open handler at the same point `loser_id` is minted.

#### 2. Sell as removal

**File**: `public/keydrop/simulator.js`

**Intent**: Make selling consume the instance so it cannot be sold twice.

**Contract**: The `sell/{id}` handler resolves the instance by `loser_id` **in the inventory** rather than by catalogue id in `__case.items`, credits the stored per-instance price, and removes the record. A sell against an unknown, already-sold, or non-sellable instance credits nothing and is reported as refused rather than succeeding silently. `sell_all` removes every instance it credits.

#### 3. Reset integration

**File**: `public/keydrop/kd-admin-7f3a91.html`

**Intent**: Keep the admin reset honest now that there is more state than the wallet.

**Contract**: The inventory key is added to the admin panel's single reset key list. Reset clears inventory alongside the wallet.

### Success Criteria:

#### Automated Verification:

- Opening a case appends exactly one record per roll; a five-roll appends five
- Each record carries a distinct `loser_id`
- Records survive a page reload and are readable from a different page
- Selling an instance credits its stored price exactly and removes it from the inventory
- **Selling the same `loser_id` twice credits only once** — the second attempt is refused
- Sell-all credits the exact sum and leaves no sold instance behind
- A sell against a game-key award is refused and credits nothing
- Game-key awards are still recorded
- Admin reset clears the inventory
- Balance arithmetic across open → sell round-trips shows no rounding drift

#### Manual Verification:

- Open several cases across both page types, reload, and confirm nothing is lost
- Sell from the post-opening modal on a skins page and confirm the item disappears from holdings

**Implementation Note**: Runs unattended — `npm run verify` is the gate. Report, do not pause. If a success criterion cannot be met, stop and say why rather than weakening the criterion.

---

## Phase 2: Inventory page

### Overview

A page listing what the player owns, with per-item sell.

### Changes Required:

#### 1. Inventory page

**File**: `public/keydrop/kd-inventory.html` (new)

**Intent**: Give the player a place to see and liquidate their holdings, satisfying FR-015 and FR-016.

**Contract**: A self-contained page (no build step, no external requests) that lists every stored instance showing image, title, rarity colour, price, and source case; displays the total held value; and offers a per-item sell plus a sell-all. Selling goes through the same removal path as Phase 1 rather than duplicating the logic. Items with missing artwork use the same rarity-card fallback `graceful-missing-art` (S-05) establishes. Game-key entries are listed but not sellable.

### Success Criteria:

#### Automated Verification:

- The page lists exactly the stored instances, including duplicates of the same catalogue item as separate rows
- Total held value equals the sum of stored prices
- Selling from the page credits the balance and removes the row
- Sell-all empties the inventory and credits the exact total
- An empty inventory renders an empty state rather than erroring
- Items with missing artwork render the rarity-card fallback, not a broken image
- The page issues no external network requests

#### Manual Verification:

- Holdings are legible and duplicates are distinguishable
- Selling updates the displayed total immediately
- The page is usable with a large inventory (hundreds of items)

**Implementation Note**: Runs unattended — `npm run verify` is the gate. Report, do not pause. If a success criterion cannot be met, stop and say why rather than weakening the criterion.

---

## Testing Strategy

The correctness risk here is economic, not visual: double-sell is an unlimited money exploit and is asserted explicitly. Verification runs through `verification-harness` (F-02), extended with inventory assertions.

### Manual Testing Steps:

1. Open a five-roll on a skins case; confirm five distinct entries appear.
2. Sell one; confirm the balance rises by exactly that item's price and four remain.
3. Attempt to sell the same instance again; confirm it is refused.
4. Open a game-key case; confirm the award is recorded but not sellable.
5. Reload and navigate to the inventory page; confirm nothing was lost.
6. Reset from the admin panel; confirm the inventory empties.

## Performance Considerations

The inventory is read on every sell and rendered in full on the inventory page. At single-user scale this is trivial, but the write path sits inside the open handler, which runs during the spin — keeping the append cheap matters so it cannot affect animation smoothness.

## Migration Notes

Players with an existing balance keep it; the inventory simply starts empty. No existing key changes meaning, so the change is additive and revertible without data loss.

## References

- Related research: `context/changes/inventory/research.md`
- Prerequisites: `context/changes/skins-cases-open/plan.md`, `context/changes/gamekey-cases-open/plan.md`
- Reset hook: `context/changes/hidden-admin-panel/plan.md` §Phase 2
- Placeholder treatment reused: `context/changes/graceful-missing-art/plan.md`
- Downstream consumers: `context/changes/upgrader/`, `context/changes/opening-history-stats/`, `context/changes/skin-changer/`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles.

### Phase 1: Persist awards and make selling a removal

#### Automated

- [x] 1.1 One record appended per roll; five-roll appends five — 27c1a77
- [x] 1.2 Each record carries a distinct `loser_id` — 27c1a77
- [x] 1.3 Records survive reload and are readable from another page — 27c1a77
- [x] 1.4 Selling credits the stored price exactly and removes the instance — 27c1a77
- [x] 1.5 Selling the same `loser_id` twice credits only once — 27c1a77
- [x] 1.6 Sell-all credits the exact sum and leaves nothing behind — 27c1a77
- [x] 1.7 Sell against a game-key award is refused — 27c1a77
- [x] 1.8 Game-key awards are still recorded — 27c1a77
- [x] 1.9 Admin reset clears the inventory — 27c1a77
- [x] 1.10 No rounding drift across open → sell round-trips — 27c1a77

#### Manual

- [x] 1.11 Awards survive reload across both page types — 27c1a77
- [x] 1.12 Selling from the post-opening modal removes the holding — 27c1a77

### Phase 2: Inventory page

#### Automated

- [x] 2.1 Page lists exactly the stored instances, duplicates as separate rows — 3da93f1
- [x] 2.2 Total held value equals the sum of stored prices — 3da93f1
- [x] 2.3 Selling from the page credits and removes the row — 3da93f1
- [x] 2.4 Sell-all empties the inventory and credits the total — 3da93f1
- [x] 2.5 Empty inventory renders an empty state — 3da93f1
- [x] 2.6 Missing artwork uses the rarity-card fallback — 3da93f1
- [x] 2.7 Page issues no external network requests — 3da93f1

#### Manual

- [x] 2.8 Holdings legible; duplicates distinguishable — 3da93f1
- [x] 2.9 Total updates immediately on sell — 3da93f1
- [x] 2.10 Usable with hundreds of items — 3da93f1
