# Currency Display Consistency — Plan Brief

> Full plan: `context/changes/currency-display-consistency/plan.md`

## What & Why

The inventory/account page shows every price with a `$` sign, while the rest of the simulator (case-opening results, drop tables) already correctly shows PLN for the exact same numbers. This makes the site feel inconsistent — like it's mixing two currencies when it's really one. Separately, the wallet balance shown in the corner of every page uses generic placeholder icons instead of the game's own gold-coin artwork.

## Starting Point

Prices are already correct PLN values everywhere — this is a labeling bug, not a math bug. `kd-account.html` hardcodes `$` in four places. The corner wallet widget is built by one shared function in `simulator.js` that runs on nearly every page, so fixing it there fixes the whole site at once. Real gold-coin and cash-stack icon artwork already exists on disk (used elsewhere in the game) but isn't wired into the wallet display.

## Desired End State

Every price and balance on the account page reads `<amount> PLN`, matching the same suffix convention the case-opening results already use. The wallet balance in the corner of every page shows the real gold coin and cash icons instead of a generic star/dollar symbol.

## Key Decisions Made

| Decision | Choice | Why (1 sentence) | Source |
| --- | --- | --- | --- |
| Gold icon in the corner wallet | The exact coin icon from the daily-free-case win popup | Matches what the user asked for and fits the small corner space | Plan (user-confirmed) |
| Text label next to corner balance | Icon + number only, no "PLN" text | Keeps the tightest, most space-constrained spot on the page clean | Plan (user-confirmed) |
| "Sell All" `$$$` button icon | Left unchanged | It's a decorative button icon, not a displayed price | Plan (user-confirmed) |
| Currency label format | `<amount> PLN` (suffix) | Reuses the exact convention the (untouched) case-opening results already use, instead of inventing a new one | Plan |

## Scope

**In scope:**
- Relabel every `$` price on the account page to the existing `PLN` suffix convention
- Add an explicit PLN label to the "YOUR BALANCE" pill, which currently shows a bare number
- Swap the corner wallet's gold/cash icons for the game's real artwork (one shared fix, applies site-wide)
- Swap the account page's own gold-balance icon (currently a plain colored dot) for the same coin artwork

**Out of scope:**
- The gold→PLN exchange rate itself (separate change: `gold-to-pln-rate`)
- The "Sell All" button's decorative `$$$` icon
- Adding text labels to the corner wallet widget
- The case-opening reveal panel (already correct, untouched)

## Architecture / Approach

Two files change: `kd-account.html` (currency label text, 4 spots + 1 icon swap) and `simulator.js` (one shared function that builds the corner wallet on every page, 2 icon swaps). No data, API, or numeric changes — purely markup and label edits following conventions already established elsewhere in the codebase.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Currency labels | Every price/balance on the account page reads in PLN | None — pure text swap on values already correct |
| 2. Wallet and gold icons | Real gold/cash icons in the corner widget (site-wide) and on the account page | Icon sizing in the tight corner slot; verified visually in-browser |

**Prerequisites:** None — both phases are independent, low-risk edits to files already fully understood.
**Estimated effort:** Small — one session, two phases.

## Open Risks & Assumptions

- Assumes the existing icon slot in the corner widget is large enough to comfortably fit an `<img>` in place of the current SVG without a layout shift; confirmed visually during Phase 2's manual verification rather than assumed up front.

## Success Criteria (Summary)

- No `$` sign appears anywhere on the account page except the intentionally-unchanged "Sell All" button icon
- Every price/balance on the account page reads `<amount> PLN`
- The corner wallet on every page shows the real gold-coin and cash icons, confirmed on at least 3 different page types
