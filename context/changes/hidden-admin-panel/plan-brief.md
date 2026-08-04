# Hidden Admin Panel — Plan Brief

> Full plan: `context/changes/hidden-admin-panel/plan.md`
> Research: `context/changes/hidden-admin-panel/research.md`

## What & Why

The owner needs a way to load up the virtual wallet without playing for it. This adds a login-free page at an obscure path with add, set, and reset — covering FR-009 through FR-011 and FR-013. It's the "admin panel" the whole simulator premise depends on.

## Starting Point

The wallet is two `localStorage` keys (`kd_balance`, `kd_next_loser_id`) written only by `simulator.js`, which rounds to two decimals then clamps negatives to zero. There is no admin surface at all — the previous change deferred it and accepted a fixed starting balance. Nothing currently listens for storage changes from another tab.

## Desired End State

Loading the panel's path shows the current balance and offers add, set, and reset. Changes appear immediately in an already-open game tab, and the panel's arithmetic is indistinguishable from the simulator's.

## Key Decisions Made

| Decision            | Choice                                        | Why (1 sentence)                                                                          | Source   |
| ------------------- | ---------------------------------------------- | -------------------------------------------------------------------------------------------- | -------- |
| Rounding rule       | Exported from `simulator.js`, not reimplemented | Two independent copies of `Math.round(v*100)/100` is exactly how rounding drift enters a system. | Plan     |
| Reset semantics     | **Write** `0`; never delete the key             | `getBalance()` treats a missing value as `100`, so deleting restores a full wallet.          | Research |
| Cross-tab sync      | Add a `storage` listener to `simulator.js`      | Avoids the confusing "I topped up and nothing happened" experience.                          | Plan     |
| Authentication      | None                                            | The PRD explicitly specifies a secret URL with no credentials on a static site.               | PRD      |
| Styling             | Plain, not keydrop-themed                       | It's an owner tool, not part of the simulated experience.                                     | Plan     |

## Scope

**In scope:**
- A self-contained admin page at an unlinked, obscure path
- Add to balance, set absolute balance, reset to zero
- Input rejection for non-numeric values; clamp on negatives
- A `storage` listener so open game tabs update live

**Out of scope:**
- Any authentication
- History and stats display (`opening-history-stats`)
- Changes to mirrored keydrop pages
- Keydrop-matched styling

## Architecture / Approach

One self-contained HTML file inside the mirror, reading and writing the same two `localStorage` keys the simulator uses. The canonical rounding-and-clamp rule is exposed from `simulator.js` and consumed by the panel so there is exactly one definition. A `storage` event listener in `simulator.js` refreshes the display in other tabs without re-entering the write path.

## Phases at a Glance

| Phase                              | What it delivers                            | Key risk                                                              |
| ---------------------------------- | -------------------------------------------- | ------------------------------------------------------------------------ |
| 1. Panel: display, add, set         | Owner can top up and overwrite the balance    | A second writer drifting from the simulator's rounding rule             |
| 2. Reset + cross-tab propagation    | Reset to zero; live updates across tabs        | Reset by deletion silently restores 100; storage-event loops between tabs |

**Prerequisites:** `static-serve-baseline` (F-01) so the page is served.
**Estimated effort:** Small. Fully parallel with the gameplay track — it creates one file and touches `simulator.js` only additively.

## Open Risks & Assumptions

- **The reset trap is the likeliest bug.** Clearing the key yields `100`, not `0`, because of the default fallback.
- This makes the wallet a two-writer system for the first time; the shared-rule decision exists to keep that safe.
- The panel has no protection beyond its path, by design — so it must not be linked from any page or index.
- Reset's key list is deliberately structured so `opening-history-stats` can extend it in one line.

## Success Criteria (Summary)

- Add and set produce exact values with no rounding drift across repeated fractional operations.
- Reset leaves the balance at `0` — not absent, not `100`.
- A top-up in the panel is visible in an open game tab without a reload.
