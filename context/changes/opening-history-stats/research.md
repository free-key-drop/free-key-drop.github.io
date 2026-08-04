---
date: 2026-08-04
researcher: Claude (Opus 5)
git_commit: 5354dc8
branch: main
repository: free-key-drop.github.io
topic: "What an opening history needs to record and where it can be displayed"
tags: [research, codebase, history, stats, admin]
status: complete
last_updated: 2026-08-04
last_updated_by: Claude (Opus 5)
---

# Research: Opening history and stats (S-06)

## Research Question

FR-012 asks for opening history and stats in the admin panel. What has to be recorded, and how much of it comes free from other slices?

## Summary

Most of it comes free. `inventory` (S-07) already persists a per-award record carrying the item, its price, its source case, and a timestamp — which is most of a history. The gap is that inventory records are **removed on sell**, whereas history must be immutable. So history needs its own append-only log, not a view over holdings.

The display surface already exists: `hidden-admin-panel` (S-04) ships a page and its plan explicitly anticipates this slice extending its reset key list.

## Detailed Findings

### What inventory already gives us

Per `context/changes/inventory/plan.md`, each award record carries catalogue id, title, localised image URL, rarity `color`, price at award time, source case title, a timestamp, and a sellable flag — keyed by `loser_id`.

That is nearly the whole history record. But the same plan makes selling a **removal**, which is correct for holdings and wrong for history: a sold item must still appear in the record of what was opened.

### Therefore: an append-only log

History must be written separately at the same moment, and never deleted except by an explicit reset. Cost per entry is comparable to an inventory record — roughly 200 bytes against a ~5MB `localStorage` cap.

### What "stats" can mean without inventing anything

Everything below is derivable from an append-only log plus the wallet:

- total openings, and openings per case
- total spent (sum of case prices) versus total value won
- net profit or loss
- best drop by price
- rarity distribution of wins versus the drop table's advertised `pfPercent`

The last is the most interesting, because the archive gives real advertised probabilities to compare observed results against — a genuine check that the weighted draw is behaving.

### Multi-roll shape question

Skins pages support `maxRollsLength: 5`. A five-roll is one *action* costing `price × 5` but produces five *awards*. Recording per-roll keeps arithmetic simple and matches how inventory stores them; recording per-action better represents "openings". Recording per-roll with a shared action identifier satisfies both without duplication.

### Other slices that will want to write here

- `upgrader` (S-08) — upgrade attempts are the other event with an economic outcome; a history that omits them would misreport net profit.
- `daily-free-case` (S-10) — awards gold, a different currency, so it must not be summed into points totals.

Neither is a prerequisite, but the log's shape should not make them awkward to add.

## Code References

- `context/changes/inventory/plan.md` §Phase 1 — the award record this mirrors, and the removal-on-sell behaviour that forces a separate log
- `context/changes/hidden-admin-panel/plan.md` §Phase 2 — the reset key list and the page this displays in
- `public/keydrop/simulator.js:145-162` — the open handler, the single write point
- `public/keydrop/simulator.js:38-47` — `weightedDraw`, whose behaviour the rarity-distribution stat can validate
- `context/foundation/prd.md` FR-012 — nice-to-have, explicitly demoted

## Architecture Insights

- **History and inventory look similar and must not be the same store.** Holdings shrink; history does not. Deriving one from the other in either direction loses information.
- **The rarity-versus-advertised comparison is the highest-value stat** and is unique to this project: real published probabilities are embedded in the archive, so observed-versus-expected is checkable rather than decorative.
- **This slice is genuinely optional.** It is the PRD's clearest nice-to-have and the safest thing to cut.

## Open Questions

1. **Per-roll or per-action recording for multi-rolls?** Owner: builder. Block: no — per-roll with a shared action id satisfies both readings.
2. **Should upgrade attempts be recorded here too?** Owner: builder. Block: no — but leaving room in the record shape costs nothing now and avoids a migration later.
