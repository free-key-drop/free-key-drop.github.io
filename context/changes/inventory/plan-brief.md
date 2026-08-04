# Inventory — Plan Brief

> Full plan: `context/changes/inventory/plan.md`
> Research: `context/changes/inventory/research.md`

## What & Why

Every skin you win is currently thrown away — the simulator persists only your balance. This slice keeps what you win, shows it to you, and lets you sell it back. It's also the substrate three later slices need: history, the upgrader, and the skin changer all read from the record defined here.

## Starting Point

`simulator.js` writes two `localStorage` keys, neither holding items. The open handler builds its won-items array, returns it, and lets it fall out of scope. No inventory page exists anywhere in the archive — it was never scraped. Selling exists but only credits; it removes nothing, which is harmless today only because nothing remembers.

## Desired End State

Every award is retained with a stable per-instance identity, a page lists what you own, and selling credits the price and removes that instance — permanently.

## Key Decisions Made

| Decision              | Choice                                          | Why (1 sentence)                                                                              | Source   |
| --------------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------ | -------- |
| Primary key           | The existing `loser_id`                           | Already unique per award, already what the sell endpoint receives — a second identifier would only add a mapping problem. | Research |
| Record contents       | Self-contained snapshot, not a catalogue reference | `__case` is page-scoped, so a reference can't be rendered on the inventory page or valued by the upgrader. | Plan     |
| Sell semantics        | Credit **and remove**                              | A non-removing sell becomes an unlimited money exploit the moment items persist.                | Plan     |
| Slice shape           | Vertical: persist + view + sell                    | A bare persistence foundation would store items nobody can see — the horizontal pattern to avoid. | Plan     |
| Game-key awards       | Stored, flagged non-sellable                       | Omitting them would leave history incomplete, but they have no sell UI and no upgrader use.     | Research |

## Scope

**In scope:**
- Durable per-instance award records written in the open handler
- Sell and sell-all as removals, with double-sell refused
- An inventory page listing holdings with per-item and bulk sell
- Admin reset extended to clear inventory

**Out of scope:**
- Keydrop-styled inventory UI (functional surface, like the admin panel)
- The upgrader, history, or skin changer themselves
- Trade, withdrawal, or any Steam-facing concept
- Inventory caps

## Architecture / Approach

Awards are persisted at the one point they're created — the open handler — keyed by the `loser_id` the simulator already mints, storing a self-contained snapshot including the localised image URL so any page can render it. Selling resolves the instance in the inventory rather than in `__case.items`, credits the stored price, and deletes the record. The inventory page reuses that same removal path rather than duplicating it.

## Phases at a Glance

| Phase                                  | What it delivers                                | Key risk                                                        |
| -------------------------------------- | ------------------------------------------------ | ------------------------------------------------------------------ |
| 1. Persist awards; sell becomes removal | Wins survive; selling consumes the instance      | **Double-sell** — an unlimited money exploit if removal is missed |
| 2. Inventory page                       | View holdings, sell individually or in bulk       | Rendering a large inventory; missing artwork must use the S-05 fallback |

**Prerequisites:** `skins-cases-open` (S-01) and `gamekey-cases-open` (S-02) — the recording point is the open handler those slices rewrite.
**Estimated effort:** Medium; Phase 1 carries the correctness weight, Phase 2 is a straightforward page.

## Open Risks & Assumptions

- **Double-sell is the defining correctness property.** It's asserted explicitly because the failure is economic rather than visible — the balance just quietly climbs.
- Storing a snapshot rather than a reference is load-bearing: `__case` doesn't exist outside the case page.
- The record shape is a contract three later slices depend on; the upgrader is the tightest constraint because it needs a per-instance price.
- Inventory growth is unbounded by design. At ~200 bytes per record against a ~5MB cap this is fine for single-user play, but a cap was deliberately deferred rather than ruled out.

## Success Criteria (Summary)

- A five-roll produces five distinct, independently sellable entries that survive a reload.
- Selling an instance credits its exact price and removes it; selling it again is refused.
- The inventory page shows holdings and total value, and admin reset empties it.
