# CS:GO Skin Cases Open — Plan Brief

> Full plan: `context/changes/skins-cases-open/plan.md`
> Research: `context/changes/skins-cases-open/research.md`

## What & Why

All 87 CS:GO skin case pages show "Something went wrong" instead of opening. This is the roadmap's north star: it covers the bulk of the archive and is exactly what the PRD's Primary success criterion describes. The cause is confirmed — the simulator intercepts one hardcoded URL and these pages declare a different one.

## Starting Point

The 87 pages are structurally perfect: de-mangled, `simulator.js` injected, session flags patched. But `simulator.js:144` matches only `/game/cases/open`, while skins pages declare `.../en/skins/open`. The request escapes to a dead domain and the page renders a generic error toast with nothing in the console — which is why it passed review. Reproduced in-browser: `TypeError: Failed to fetch` on `ak-47.html`, `status 200` on `brass.html`.

## Desired End State

Opening works identically on both page types, and interception is driven by the endpoint table each page declares — so a page with an unseen endpoint works without a code change. Selling and sell-all credit correct amounts.

## Key Decisions Made

| Decision                  | Choice                                                   | Why (1 sentence)                                                                          | Source   |
| ------------------------- | -------------------------------------------------------- | -------------------------------------------------------------------------------------------- | -------- |
| Fix shape                 | Route by each page's declared endpoint table              | Makes "we forgot a URL" structurally impossible instead of merely fixed for this one case. | Research |
| Loosened regex            | Rejected                                                  | `/skins/` also matches the sell endpoints, which would route every sale into the opener.    | Research |
| XHR coverage              | Patch it defensively                                      | XHR is currently unpatched, so any XHR code path escapes to the network exactly like the bug. | Research |
| `_lastWon` bug            | Fixed in scope, Phase 2                                    | It's in the same handler and would ship a visibly broken sell-all the moment openings work. | Research |
| Page HTML                 | Untouched                                                  | The defect is entirely in `simulator.js`; keeping it single-file makes revert trivial.      | Plan     |

## Scope

**In scope:**
- Endpoint-table-driven routing for `balance`, `open`, `sell`, `sellAll`
- `XMLHttpRequest` interception alongside `fetch`
- Recording awarded items so sell and sell-all price correctly
- Multi-roll (count 1–5) deduction correctness

**Out of scope:**
- The 13 mangled game-key pages (`gamekey-cases-open`)
- Affordability gate and balance header (`wallet-session-integrity`)
- Artwork and placeholders (`graceful-missing-art`)
- Any page HTML change; upgrader and skin-changer features

## Architecture / Approach

`simulator.js` already traps `__case` assignment before the bundle issues any request, so the page's own endpoint table is in hand early. Routing compares request pathnames against those declared values — `sellAll` before `sell`, `sell` by prefix up to `{id}` — and the existing handler bodies are reused unchanged. The same routing is applied to XHR so nothing can reach the network.

## Phases at a Glance

| Phase                          | What it delivers                                     | Key risk                                                                       |
| ------------------------------ | ----------------------------------------------------- | -------------------------------------------------------------------------------- |
| 1. Contract-driven interception | All 87 skins pages open; XHR covered                   | Ordering — `sell_all` must be tested before `sell/{id}` or sell-all misroutes    |
| 2. Record awarded items         | Sell and sell-all credit correct amounts                | Multi-roll can award the same catalogue item twice; each instance must sell once |

**Prerequisites:** `static-serve-baseline` (F-01) and `verification-harness` (F-02) — the harness's endpoint invariant and `ak-47.html` test are this change's acceptance signal.
**Estimated effort:** Medium; Phase 1 is the substance, Phase 2 is small.

## Open Risks & Assumptions

- **The tempting shortcut is wrong.** Broadening the open regex to `/skins/` captures the sell endpoints; the plan calls this out explicitly because it is the obvious move.
- URL forms vary — endpoints appear absolute, and `balance` also appears relative — so comparison must normalise to pathname rather than raw string.
- Assumes the bundle's consumers tolerate a synthesised XHR response; if a consumer needs more of the XHR surface than provided, Phase 1 expands.
- `_lastWon` being unassigned is verified, but its intended shape is inferred from the sell-all handler's usage.

## Success Criteria (Summary)

- A CS:GO case opens with the real spin, reveal sound, and won skin displayed.
- Balance falls by exactly the case price — and by exactly `price × 5` on a five-roll — with no rounding drift.
- No request leaves for keydrop domains during an opening, and `brass.html` still works.
