---
date: 2026-08-04
researcher: Claude (Opus 5)
git_commit: 5354dc8
branch: main
repository: free-key-drop.github.io
topic: "What it takes to keep won items, and what three downstream slices need from that record"
tags: [research, codebase, inventory, persistence, localstorage, substrate]
status: complete
last_updated: 2026-08-04
last_updated_by: Claude (Opus 5)
---

# Research: Inventory (S-07)

## Research Question

Won items are currently discarded. What must be stored, in what shape, so that viewing, selling, the upgrader, the skin changer, and opening history can all be built on it?

## Summary

There is **no inventory anywhere** — not in the simulator, not in the archive. `simulator.js` writes exactly two `localStorage` keys, neither of which holds items, and no inventory or profile page was ever scraped.

This makes the slice's *shape* more consequential than its size: three later slices (`opening-history-stats`, `upgrader`, `skin-changer`) all read from whatever record this establishes. The upgrader imposes the tightest constraint, because it values stakes against a target and therefore needs a per-instance price.

The archive does provide one useful primitive: `loser_id`, a monotonically increasing integer the simulator already mints per awarded roll. It is a natural unique instance identifier.

## Detailed Findings

### Nothing persists today

`grep -n localStorage simulator.js` returns four lines, all wallet:

```
7,14   kd_balance        (get / set)
19,20  kd_next_loser_id  (get / increment)
```

The open handler builds `wonItems` (lines 152-158), returns them in the response, and lets them fall out of scope. Nothing writes them anywhere.

### `loser_id` is already a per-instance identifier

`nextLoserId()` (lines 20-24) increments from a default of `1000` and stamps each awarded roll as both `loser_id` and `id_loser`. Two rolls of the same catalogue item get different `loser_id` values — which is exactly the identity an inventory needs, because a five-roll can award the same skin repeatedly and each copy must be sellable independently.

### What each consumer needs from the record

| Consumer                          | Needs                                                       |
| --------------------------------- | ----------------------------------------------------------- |
| Inventory view (this slice)       | title, image, rarity `color`, price                          |
| Sell (this slice)                 | per-instance id, price                                       |
| `upgrader` (S-08)                 | **price** (to value the stake), title, image, per-instance id |
| `opening-history-stats` (S-06)    | timestamp, source case, price, what was won                  |
| `skin-changer` (S-12)             | title and weapon type — its config carries a `types` list     |

The union is small and every field is already present on the item objects in `__case.items`: `id`, `title`, `fullTitle`, `cover`, `color`, `price`, `platform`. Only a timestamp and the source case are not.

### Sell already exists and must stay consistent

`simulator.js:165-175` handles `sell/{id}` by looking the item up in `__case.items` and crediting `parseFloat(item.price)`. Lines 177-184 handle `sell_all` off `_lastWon`. Once an inventory exists, both must also remove the sold instance — otherwise an item can be sold repeatedly.

The post-opening winnings modal exists on skins pages (10 references in `ak-47.html`) but **not on game-key pages** (0 in `brass.html`), which is consistent: game keys are not sellable skins. The inventory should therefore expect a mixed population and not assume every entry is sellable.

### Storage-size constraint

`localStorage` is typically capped around 5MB per origin. A record carrying an image URL, title, price, colour, and timestamp is roughly 200 bytes; even 10,000 items stays near 2MB. Practical, but unbounded growth is not free — hence the open question about capping.

### Two writers already planned

`hidden-admin-panel` (S-04) introduces a second writer to the wallet and a reset that clears a defined key list. That reset must extend to inventory keys, and its plan already anticipates this: *"the set of keys cleared is defined in one place so `opening-history-stats` can extend it."* The same hook serves inventory.

## Code References

- `public/keydrop/simulator.js:7-24` — the complete set of persisted state; no items
- `public/keydrop/simulator.js:20-24` — `nextLoserId()`, the per-instance id source
- `public/keydrop/simulator.js:152-158` — where awarded items exist and are then dropped
- `public/keydrop/simulator.js:165-175` — sell handler, resolves against `__case.items`
- `public/keydrop/simulator.js:177-184` — sell-all handler, reads `_lastWon`
- `public/keydrop/en/skins/category/ak-47.html` — winnings modal present (10 refs)
- `public/keydrop/en/category/brass.html` — winnings modal absent (0 refs)
- `context/changes/skins-cases-open/plan.md` §Phase 2 — introduces in-memory award recording this slice makes durable
- `context/changes/hidden-admin-panel/plan.md` §Phase 2 — the reset key-list hook

## Architecture Insights

- **This is a substrate slice, so its contract outlives its implementation.** Three downstream slices read it. Getting the per-instance identity and the price field right matters more than the view layer.
- **`loser_id` should be the primary key.** It already exists, it is already unique per award, and it is already what the sell endpoint receives. Inventing a second identifier would create a mapping problem for no gain.
- **Sell must become a removal, not just a credit.** Today's handler credits and forgets, which is harmless only because nothing remembers. The moment items persist, a non-removing sell becomes an infinite money exploit.
- **Kept deliberately vertical.** A pure persistence foundation would store items nobody could see — the horizontal pattern the roadmap format warns against. Bundling persist + view + sell makes the slice independently useful.

## Historical Context (from prior changes)

- `context/changes/simulator-skins-nav/plan.md` — no prior change ever addressed item persistence; the simulator was built balance-first.
- `context/foundation/archive-recon.md` §Interception surface — documents the wallet-only persistence.

## Open Questions

1. **Should the inventory be capped, and what happens at the cap?** Owner: builder. Block: no — uncapped is workable for single-user play, and a cap can be added later without changing the record shape.
2. **Are game-key awards inventory items or history-only?** They are not sellable and have no upgrader use. Recommend storing them (so history is complete) but marking them non-sellable. A plan-level decision.
