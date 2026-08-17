# Fix "Chance NaN%" on the spin reveal card — Plan Brief

> Full plan: `context/changes/item-chance-percent/plan.md`

## What & Why

After a case finishes spinning, the winner card and the multi-roll results panel show "Chance
NaN%" for the won item — on every case, every item, both game-key and skins pages. The static
item list further down the page shows the correct percentages, which is why the bug is easy to
miss until you actually open a case.

## Starting Point

The compiled keydrop bundle's winner-spotlight and win-results components read a field called
`data.winPercent` / `f[t].winPercent`. Nothing in the archived page data or in `simulator.js`
ever sets that field — items only ever carry `pfPercent`, which a *different* bundle component
(the static item list) reads correctly.

## Desired End State

Spin any of the 101 case pages and the winner card / results panel shows the item's real drop
percentage, matching what's already shown correctly in the page's own item list.

## Key Decisions Made

| Decision | Choice | Why (1 sentence) |
| --- | --- | --- |
| Where to fix it | `simulator.js`'s `__case` property setter, not the bundle | Bundles must run unmodified (CLAUDE.md); the setter already localizes other per-item fields at the exact point the bundle first reads them |
| What value to use | Copy `pfPercent` straight into a new `winPercent` field | Confirmed on a live page that each item's own `pfPercent` already equals its `pf[]` variant's `odds` — no aggregation needed |
| Daily free case (`__loser`) | Out of scope | `Daily_free.html` has no "Chance" label anywhere in its UI (grep-confirmed) — nothing to fix there |

## Scope

**In scope:** all 101 `en/category/*.html` + `en/skins/category/*.html` case pages, via one shared code path in `simulator.js`.

**Out of scope:** `Daily_free.html` / `window.__loser`, the compiled bundle itself, and the drop-odds math (`weightedDraw`) — all untouched.

## Architecture / Approach

One-line addition inside the existing `__case` setter's per-item `.map()` in `simulator.js`: add `winPercent: item.pfPercent` next to the existing `cover`/`icon`/`photo` localization. Because `handleOpen` draws winners from these same patched items and preserves unknown fields through `Object.assign`, the fix reaches both the winner card and the results panel from a single edit.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Mirror `pfPercent` → `winPercent` | Real Chance % on every winner card and results panel | Low — single-field addition to an existing, well-understood code path |

**Prerequisites:** none — root cause fully traced, fix location confirmed against the live running app.
**Estimated effort:** one short session, single file, single phase.

## Open Risks & Assumptions

- Assumes no other bundle component depends on `winPercent` meaning something *other* than `pfPercent` (e.g. a live, dynamically-shifting odds value). Not observed — the only two consumers found both display it as a static per-item chance label identical in spirit to the page's own Cases Contents list.

## Success Criteria (Summary)

- Spinning any case (game-key or skins) shows a real numeric Chance % on the winner card, not "NaN%"
- A multi-roll open's results panel shows real Chance % for every awarded item
- `npm run verify` stays green
