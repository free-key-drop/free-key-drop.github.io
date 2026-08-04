# Daily Free Case — Plan Brief

> Full plan: `context/changes/daily-free-case/plan.md`
> Research: `context/changes/daily-free-case/research.md`

## What & Why

Make the daily free case openable, and add gold — the currency it pays out — to the wallet. Covers FR-020 and FR-022.

## Starting Point

`Daily_free.html` already loads the same spinner bundle the paid cases use, so the animation path is proven. Its data lives under `window.__loser` (not `__case`), carrying 22 items awarding 5–500 GOLD at `price: 0`. Two gaps: the items have **no `pfPercent`** — weights were server-side — and `simulator.js` models no gold at all, though the balance payload already carries a vestigial `coin: 0` field. All 22 item images are missing entirely.

## Desired End State

Opening the daily case spins the real reel and credits gold to a balance that persists, shows beside points, and is controllable from the admin panel.

## Key Decisions Made

| Decision           | Choice                                             | Why (1 sentence)                                                                | Source   |
| ------------------ | --------------------------------------------------- | ---------------------------------------------------------------------------------- | -------- |
| Gold modelling     | A sibling balance, never interchangeable with points | Points buy cases and stake upgrades; gold does neither, and conflating them would let gold be spent where the real site forbids. | Plan     |
| Award distribution | Invented, value-weighted, defined in one place        | The only unavoidable invented data in the project — so it is labelled rather than passed off as keydrop's. | Research |
| Captcha gate       | Bypassed, not satisfied                              | `onEnter` opens a captcha modal that cannot be completed offline.                 | Research |
| Gold spending      | Out of scope                                          | The real gold sinks were server-side; `gold-area` covers that page separately.    | Plan     |

## Scope

**In scope:** gold balance with persistence, header display and admin controls; intercepting `Free_money/odbierz`; a local award distribution; bypassing the captcha gate.

**Out of scope:** making gold spendable; promo codes; gold in the upgrader or case purchasing; inventing artwork.

## Architecture / Approach

Gold gets its own key and its own write path mirroring the wallet's rounding rules, surfaced through the balance payload's existing `coin` field and displayed beside points in the header element S-03 builds. The free-case endpoint joins the existing interception routing, draws from `__loser.items`, and credits gold.

## Phases at a Glance

| Phase                       | What it delivers                          | Key risk                                                        |
| --------------------------- | ------------------------------------------ | ------------------------------------------------------------------ |
| 1. Gold currency             | A persistent, admin-controllable gold balance | Gold becoming spendable by accident through a shared write path  |
| 2. Opening the daily case    | The free case spins and awards gold          | The invented distribution being mistaken later for real keydrop data |

**Prerequisites:** `wallet-session-integrity` (S-03) — gold extends the header balance element it builds.
**Estimated effort:** Medium; Phase 1 is the substance.

## Open Risks & Assumptions

- **This is the project's only unavoidable invented data.** The plan requires the curve to be defined in one commented place so it is never mistaken for captured values.
- All 22 items depend on `graceful-missing-art` for a decent look, and their placeholders must render an *amount* ("500 GOLD"), not a skin name.
- A once-per-day cooldown was left as an open question — it doesn't block the mechanic.
- An earlier pass wrongly concluded this page had no drop table, having searched for `__case`; secondary pages use different globals for the same concept.

## Success Criteria (Summary)

- Opening the daily case spins and credits gold by exactly the awarded amount, leaving points untouched.
- Gold persists, shows in the header beside points, and is settable and resettable from the admin panel.
- Large awards are visibly rarer than small ones.
