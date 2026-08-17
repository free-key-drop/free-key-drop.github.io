# Opening History and Stats Implementation Plan

## Overview

Record every case opening in an append-only log and surface history plus summary stats in the admin panel. This is roadmap **S-06**, covering FR-012 — explicitly a nice-to-have, and the safest slice to cut if the window tightens.

## Current State Analysis

Nothing records openings. `inventory` (S-07) will persist a per-award record carrying the item, its price, its source case, and a timestamp — but it **removes records on sell**, because it models holdings. History needs the opposite property: once something happened, it stays recorded.

`hidden-admin-panel` (S-04) supplies the page this displays in, and its plan already anticipates this slice extending its single reset key list.

## Desired End State

Every opening is durably recorded whether or not the item is later sold, and the admin panel shows both the raw history and derived statistics — including a comparison of observed rarity outcomes against the drop tables' advertised probabilities.

### Key Discoveries:

- The inventory record shape is nearly the history record shape, but the two stores cannot be shared: holdings shrink on sell, history must not.
- The archive embeds **real advertised `pfPercent` values** for all 2635 items, so observed-versus-expected rarity is a genuine correctness check on `weightedDraw`, not decoration.
- Skins pages allow `maxRollsLength: 5`: one action, five awards. Recording per-roll with a shared action identifier satisfies both "openings" and "items won" without duplication.
- `daily-free-case` (S-10) awards **gold**, a separate currency that must not be summed into points totals.
- `upgrader` (S-08) also produces economic outcomes; leaving room in the record shape now avoids a migration later.

## What We're NOT Doing

- Not recording ticker drops — they represent other players and would corrupt every statistic.
- Not building charts or visualisations; a legible table and summary figures satisfy FR-012.
- Not implementing upgrade-attempt recording in this slice, though the shape must accommodate it.
- Not exporting history to any external format.

## Implementation Approach

Append to a dedicated log at the same point awards are created, then render it in the admin panel with derived aggregates computed on read. Statistics are derived rather than maintained incrementally, so a corrupted counter is impossible and the log stays the single source of truth.

## Critical Implementation Details

**History is append-only; only reset clears it.** Selling an item must not remove its history entry. This is the property that forces a separate store from inventory, and it is easy to get wrong by reusing the inventory helpers.

**Never sum gold into points totals.** Daily-case awards are denominated in gold. A "total won" figure that adds them to points is meaningless, and the mistake is invisible in a table of numbers.

**Ticker drops are not player events.** `livedrop-ticker` (S-09) generates synthetic drops for display; if they ever reach this log, every statistic becomes fiction.

---

## Phase 1: Append-only history log

### Overview

Record every award durably at the point it is created.

### Changes Required:

#### 1. History log

**File**: `public/keydrop/simulator.js`

**Intent**: Keep a permanent record of what was opened, independent of what is still owned.

**Contract**: A dedicated `localStorage` key holds an append-only array of entries. Each entry carries the award (catalogue id, title, rarity `color`, price at time of award), the source case and its price, a timestamp, the currency the award is denominated in, and a shared action identifier grouping the rolls of a single multi-roll opening. Entries are appended in the open handler alongside the inventory write, and are **never** removed by selling. The history key joins the admin panel's reset key list.

### Success Criteria:

#### Automated Verification:

- Opening a case appends one entry per roll; a five-roll appends five sharing one action id
- Entries persist after the corresponding item is sold
- Entries persist across reloads and are readable from another page
- Daily-case awards are recorded with gold as their currency
- Ticker-generated drops never appear in the log
- Admin reset clears the history
- Nothing but reset removes an entry

#### Manual Verification:

- Open, sell, reload — the opening is still in the record
- Multi-roll openings group sensibly

**Implementation Note**: Runs unattended — `npm run verify` is the gate. Report, do not pause. If a success criterion cannot be met, stop and say why rather than weakening the criterion.

---

## Phase 2: History and stats in the admin panel

### Overview

Display the log and the aggregates derived from it.

### Changes Required:

#### 1. History view

**File**: `public/keydrop/kd-admin-7f3a91.html`

**Intent**: Let the owner review what has actually happened.

**Contract**: A section listing entries newest-first showing time, case, item, rarity, and price, with multi-roll openings visibly grouped. Items with missing artwork use the `graceful-missing-art` (S-05) fallback. The view remains usable with a large log.

#### 2. Derived statistics

**File**: `public/keydrop/kd-admin-7f3a91.html`

**Intent**: Turn the log into the summary FR-012 asks for.

**Contract**: Figures computed on read from the log, never from stored counters: total openings, total spent, total value won, net profit or loss, best drop by price, and openings per case. Points and gold are reported separately and never combined. Plus an observed-versus-advertised rarity comparison, aggregating wins by `color` and contrasting them with the summed `pfPercent` for that rarity band in the relevant drop tables.

### Success Criteria:

#### Automated Verification:

- Total spent equals the sum of case prices across recorded actions
- Total won equals the sum of awarded item prices, points only
- Net profit equals won minus spent, with no rounding drift
- Gold awards appear in a separate total and never in the points totals
- Best drop matches the highest-priced entry
- Openings per case sums to total openings
- With an empty log, all figures render as zero rather than erroring
- The rarity comparison reports observed and advertised figures for each `color` band

#### Manual Verification:

- The history table is legible and correctly ordered
- Statistics match a hand-checked short session
- Observed rarity converges toward advertised probabilities over many openings
- The panel stays responsive with a large history

**Implementation Note**: Runs unattended — `npm run verify` is the gate. Report, do not pause. If a success criterion cannot be met, stop and say why rather than weakening the criterion.

---

## Testing Strategy

Verified through `verification-harness` (F-02). The strongest assertion available is the rarity comparison: because the archive publishes real probabilities, a systematically skewed observed distribution indicates a real defect in `weightedDraw` rather than a display bug.

### Manual Testing Steps:

1. Open several cases across both page types; confirm each appears in history.
2. Sell an item; confirm its history entry survives.
3. Do a five-roll; confirm five grouped entries.
4. Open the daily case; confirm gold is recorded separately.
5. Hand-check total spent and net profit against a short session.
6. Reset; confirm the history empties.

## Performance Considerations

Statistics are computed on read over the whole log, so the panel's cost grows with history length. This is acceptable at single-user scale but means the aggregation should be a single pass rather than repeated scans per figure.

## Migration Notes

The log starts empty; openings before this slice are not retroactively recorded. The key is additive.

## References

- Related research: `context/changes/opening-history-stats/research.md`
- Prerequisites: `context/changes/inventory/plan.md`, `context/changes/hidden-admin-panel/plan.md`, `context/changes/wallet-session-integrity/plan.md`
- Must not record: `context/changes/livedrop-ticker/plan.md`
- Separate currency: `context/changes/daily-free-case/plan.md`
- Placeholder rendering: `context/changes/graceful-missing-art/plan.md`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles.

### Phase 1: Append-only history log

#### Automated

- [x] 1.1 One entry per roll; five-roll shares one action id — d800a43
- [x] 1.2 Entries persist after the item is sold — d800a43
- [x] 1.3 Entries persist across reloads and pages — d800a43
- [x] 1.4 Daily-case awards recorded with gold as currency — d800a43
- [x] 1.5 Ticker drops never appear in the log — d800a43
- [x] 1.6 Admin reset clears the history — d800a43
- [x] 1.7 Nothing but reset removes an entry — d800a43

#### Manual

- [x] 1.8 Open, sell, reload — opening still recorded — d800a43
- [x] 1.9 Multi-roll openings group sensibly — d800a43

### Phase 2: History and stats in the admin panel

#### Automated

- [x] 2.1 Total spent equals summed case prices — 9aecdea
- [x] 2.2 Total won equals summed award prices, points only — 9aecdea
- [x] 2.3 Net profit equals won minus spent, no drift — 9aecdea
- [x] 2.4 Gold totals kept separate from points — 9aecdea
- [x] 2.5 Best drop matches the highest-priced entry — 9aecdea
- [x] 2.6 Openings per case sums to total openings — 9aecdea
- [x] 2.7 Empty log renders zeros without erroring — 9aecdea
- [x] 2.8 Rarity comparison reports observed and advertised per band — 9aecdea

#### Manual

- [x] 2.9 History table legible and correctly ordered — 9aecdea
- [x] 2.10 Statistics match a hand-checked session — 9aecdea
- [x] 2.11 Observed rarity converges toward advertised over many openings — 9aecdea
- [x] 2.12 Panel responsive with a large history — 9aecdea
