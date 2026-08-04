# Opening History and Stats — Plan Brief

> Full plan: `context/changes/opening-history-stats/plan.md`
> Research: `context/changes/opening-history-stats/research.md`

## What & Why

Record every opening permanently and show history plus summary stats in the admin panel. Covers FR-012 — explicitly a nice-to-have and the safest slice on the roadmap to cut.

## Starting Point

Nothing records openings. `inventory` (S-07) will persist per-award records with item, price, source case, and timestamp — but it *removes* them on sell, because it models holdings. History needs the opposite: once it happened, it stays. The admin panel from S-04 supplies the display surface and already anticipates this slice extending its reset key list.

## Desired End State

Every opening is durably recorded whether or not the item was later sold, and the panel shows the raw history plus derived figures — including observed rarity against the drop tables' advertised probabilities.

## Key Decisions Made

| Decision              | Choice                                       | Why (1 sentence)                                                                    | Source   |
| --------------------- | --------------------------------------------- | -------------------------------------------------------------------------------------- | -------- |
| Store                 | A separate append-only log, not a view over inventory | Holdings shrink on sell; history must not — neither can be derived from the other.  | Research |
| Stats computation     | Derived on read, never stored counters         | A counter can drift or corrupt; the log stays the single source of truth.             | Plan     |
| Multi-roll recording  | Per-roll with a shared action id                | Satisfies both "openings" and "items won" without duplicating data.                   | Research |
| Gold                  | Reported separately, never summed into points   | Daily-case awards are a different currency; combining them makes totals meaningless.  | Plan     |
| Ticker drops          | Excluded entirely                               | They represent other players; including them would make every statistic fiction.       | Plan     |

## Scope

**In scope:** an append-only log written alongside awards; a history view in the admin panel; totals, net profit, best drop, openings per case; observed-versus-advertised rarity comparison.

**Out of scope:** recording ticker drops; charts or visualisations; upgrade-attempt recording (though the shape accommodates it); exporting history.

## Architecture / Approach

Entries are appended in the open handler at the same moment inventory records are written, into a dedicated key that only reset clears. The admin panel renders the log newest-first and computes every aggregate in a single pass on read.

## Phases at a Glance

| Phase                              | What it delivers                        | Key risk                                                            |
| ---------------------------------- | ---------------------------------------- | ---------------------------------------------------------------------- |
| 1. Append-only history log          | Openings recorded permanently             | Reusing inventory's helpers, so selling deletes history too           |
| 2. History and stats in the panel   | Review and summary figures                 | Summing gold into points totals — invisible in a table of numbers     |

**Prerequisites:** `inventory` (S-07), `hidden-admin-panel` (S-04), `wallet-session-integrity` (S-03).
**Estimated effort:** Medium, and genuinely droppable.

## Open Risks & Assumptions

- **The most valuable stat is unique to this project:** the archive publishes real `pfPercent` values, so observed-versus-advertised rarity is a genuine correctness check on `weightedDraw` rather than decoration. A systematic skew means a real defect.
- Stats are computed over the whole log on every panel load, which is fine at single-user scale but should be a single pass.
- Room is left in the record shape for upgrade attempts so S-08 doesn't force a migration later.

## Success Criteria (Summary)

- An opening stays in the record after its item is sold, and survives reloads.
- Total spent, total won, and net profit reconcile by hand for a short session, with gold reported separately.
- Observed rarity converges toward the advertised probabilities over many openings.
