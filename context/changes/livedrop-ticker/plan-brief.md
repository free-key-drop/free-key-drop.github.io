# Live-Drop Ticker — Plan Brief

> Full plan: `context/changes/livedrop-ticker/plan.md`
> Research: `context/changes/livedrop-ticker/research.md`

## What & Why

The drop ticker across the top of every page is frozen on 2021 seed rows and renders timestamps like "2,664,577 min. ago" — the clearest single tell that the site is a dead copy. This drives it from local data instead. Purely perceptual, but visible above the fold on all 101 case pages plus every hub page.

## Starting Point

Seed rows sit inline in `window.__livedrop.bestDrops`. Live updates come from `window.__livedropSocket`, which subscribes to a `drop` event on `io('https://key-drop.io:3001')` — a host that appears **222 times across `en/`** and never connects. The same socket carries a `stats` event driving the online-user and case counters.

## Desired End State

The ticker populates with plausible drops from real local items, keeps moving as if other players were opening cases, shows sensible timestamps, and no page attempts a dead connection.

## Key Decisions Made

| Decision            | Choice                                          | Why (1 sentence)                                                                  | Source   |
| ------------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------ | -------- |
| Injection point     | Override `__livedropSocket.invoke`                | It's defined in page HTML, so this is a supported extension rather than a patch against minified code. | Research |
| Drop source         | Synthetic rows from the 2635 known items          | Real images, rarities, prices and case names already exist locally.                 | Research |
| Player state        | Ticker drops touch **nothing**                     | They represent other players; writing them would corrupt inventory and history.     | Plan     |
| Cadence             | A drop every few seconds                          | The original's 100ms throttle is a ceiling for a busy live site, not a target.       | Plan     |
| Stats channel       | Stubbed with static plausible figures             | Shares the same dead socket and leaves counters blank on the upgrader page.          | Research |

## Scope

**In scope:**
- Overriding the socket with a local generator emitting the same `ADD_ITEMS` shape
- Rewriting seed timestamps to a recent window
- Stubbing the `stats` channel so counters populate

**Out of scope:**
- Any real websocket or server
- Ticker drops interacting with wallet, inventory, or history
- Restyling the ticker; modifying case-page HTML

## Architecture / Approach

`simulator.js` traps assignment of `__livedropSocket` — the same pattern it already uses for `__case` — and substitutes an implementation whose `invoke` starts a local interval emitting synthetic drops. Seed rows get fresh timestamps before the bundle reads them.

## Phases at a Glance

| Phase                                | What it delivers                                | Key risk                                                          |
| ------------------------------------ | ------------------------------------------------ | -------------------------------------------------------------------- |
| 1. Local generator and socket stub    | A moving ticker with no dead connections          | Trapping the assignment too late, after the bundle has read it      |

**Prerequisites:** `static-serve-baseline` (F-01) only — so this is parallel with almost everything.
**Estimated effort:** Small, and unusually high visual payoff for the work.

## Open Risks & Assumptions

- Timing is the main risk: `__livedropSocket` is set by inline page script, so the override must trap the assignment rather than overwrite at `DOMContentLoaded`.
- Assumes the bundle needs only the `ADD_ITEMS` message shape; if it reads other socket events, the stub expands.
- This slice also removes the biggest source of network noise in the running site, which makes every other slice's browser testing cleaner.

## Success Criteria (Summary)

- The ticker has rows on load and gains more over time, with sensible relative timestamps.
- No page attempts a connection to `key-drop.io`.
- Generated drops never appear in the player's inventory, wallet, or history.
