---
date: 2026-08-04
researcher: Claude (Opus 5)
git_commit: 5354dc8
branch: main
repository: free-key-drop.github.io
topic: "What contract an admin panel must honour to control the simulator's virtual wallet"
tags: [research, codebase, admin, localstorage, wallet]
status: complete
last_updated: 2026-08-04
last_updated_by: Claude (Opus 5)
---

# Research: Hidden admin panel (S-04)

## Research Question

The owner needs a hidden, login-free page to add to, overwrite, and reset the virtual balance. What is the exact storage contract it must honour, and what can it safely assume?

## Summary

The wallet is **entirely `localStorage`**, with two keys and a small set of rules. An admin panel is therefore a standalone HTML page that reads and writes those keys — it needs no build step, no server, no framework, and touches no existing file. That makes this slice fully parallel with the gameplay work.

The one hard requirement is that the panel's write path must reproduce `simulator.js`'s rounding and clamping *exactly*, or the PRD's no-phantom-deduction guardrail breaks at the seam between panel and game.

## Detailed Findings

### The complete storage contract

| Key                | Type   | Default | Written by                       |
| ------------------ | ------ | ------- | -------------------------------- |
| `kd_balance`       | number | `100`   | `setBalance()`                   |
| `kd_next_loser_id` | int    | `1000`  | `nextLoserId()`, incremented per roll |

Rules extracted from `simulator.js`:

- **Read** (`getBalance`, lines 7-10): `parseFloat`; if `NaN`, fall back to `STARTING_BALANCE` (100). So deleting the key resets to 100, not to 0.
- **Write** (`setBalance`, lines 12-18): `Math.round(val * 100) / 100`, then clamp negatives to `0`, then persist, then refresh the UI.

The panel must apply the same rounding on both "add" and "set". Naively writing `String(x)` for a float like `0.1 + 0.2` would introduce exactly the drift the PRD forbids.

### Cross-tab refresh is not automatic

`refreshBalanceUI()` runs on `DOMContentLoaded` and after each `setBalance` **within the same document**. A game tab open alongside the admin panel will not observe the panel's write until reload — `localStorage` changes in another tab fire a `storage` event that nothing currently listens for. Either the panel documents "reload the game tab", or a `storage` listener is added. Worth deciding explicitly rather than leaving as a surprise.

### "Hidden" means obscure path only

Per `prd.md` §Access Control, the panel is reached via a secret URL with **no credentials**. Since the site is served statically, the page is readable by anyone who knows or guesses the path, and it cannot be otherwise. This is an accepted product decision for a single-user local simulator, not an oversight. No authentication should be built.

### Reset scope

FR-013 requires resetting *balance and history* to zero. History does not exist yet — it is `S-06`/`opening-history-stats`. So reset today means clearing `kd_balance` and `kd_next_loser_id`. The reset implementation should be written so adding history keys later is a one-line change, not a rewrite.

Note the asymmetry: clearing `kd_balance` yields 100 (the default), not 0. "Reset to zero" therefore means *writing* `0`, not removing the key. This is an easy bug to introduce.

### Placement

The panel must live under `public/keydrop/` to be served, and its path must not collide with a mirrored keydrop route. The mirror occupies `en/`, `pl/`, `web/`, `csgo_icons/`, `uploads/`, `images/`, `game/`, and the other locale folders. A path at the mirror root is safe.

## Code References

- `public/keydrop/simulator.js:2-4` — key names and `STARTING_BALANCE = 100`
- `public/keydrop/simulator.js:7-10` — `getBalance()`; `NaN` → 100 fallback
- `public/keydrop/simulator.js:12-18` — `setBalance()`; rounding then clamp-at-zero
- `public/keydrop/simulator.js:20-24` — `nextLoserId()`; default 1000
- `public/keydrop/simulator.js:26-39` — `refreshBalanceUI()`; same-document only
- `context/foundation/prd.md` §Access Control — no-login decision and admin capabilities

## Architecture Insights

- **The wallet has exactly one writer today.** Introducing a second writer (the panel) is the first time the invariant is shared across documents, which is why the rounding rule must be duplicated faithfully or extracted into something both can use.
- **This slice is genuinely decoupled.** It creates one new file and modifies none, so it can be implemented and verified before, during, or after the gameplay fixes — valuable given `capacity` is the roadmap's top blocker.
- **The default-100 fallback is load-bearing.** It is why the simulator is usable before the panel exists, and it is the trap in the reset path.

## Historical Context (from prior changes)

- `context/changes/simulator-skins-nav/plan.md` §"What We're NOT Doing" — explicitly deferred a balance top-up UI, noting *"user accepted 100 PLN shared balance"*. This slice is that deferred work.

## Open Questions

1. **Should the panel push updates to an already-open game tab via a `storage` listener, or is "reload to see changes" acceptable?** Owner: builder. Non-blocking — either is defensible; the listener is a small addition to `simulator.js`.
2. **What secret path?** A plan-level choice; only needs to avoid mirror collisions.
