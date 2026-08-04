# Gold Area — Plan Brief

> Full plan: `context/changes/gold-area/plan.md`
> Research: `context/changes/gold-area/research.md`

## What & Why

Make `Gold.html` render cleanly, show the gold balance, and answer its promo-code form locally instead of hanging on dead endpoints. Covers FR-023.

This is deliberately the thinnest slice in the roadmap, and the research says so plainly: the page's real function was selling gold for money, which is permanently out of scope.

## Starting Point

The page has no case data, no drop table, and no spinner — it doesn't even load the `loser` bundle. Its only interactive surface is a promo-code form whose two endpoints were account-bound server APIs, with no code list anywhere in the archive. It also carries the same dead `key-drop.io:3001` socket as every other page.

## Desired End State

Correct rendering, a visible gold balance, and a promo-code form that responds instantly and locally instead of failing.

## Key Decisions Made

| Decision              | Choice                                        | Why (1 sentence)                                                               | Source   |
| --------------------- | ---------------------------------------------- | ---------------------------------------------------------------------------------- | -------- |
| Scope ceiling         | Render + balance + local form response          | There is no captured behaviour to replicate; the rest was a payment funnel.       | Research |
| Promo codes           | Grant nothing                                   | A code that credits the wallet creates a second undocumented balance-granting path and undermines the admin panel. | Plan     |
| Where the handling lives | Shared interception, not page-specific         | The same `__promoCode` block appears on three pages, so one treatment covers all.  | Research |

## Scope

**In scope:** intercepting `Api/activation_code` and `Api/promocode_history`; displaying the gold balance; making the page network-silent.

**Out of scope:** gold purchase or any real-money funnel; making gold spendable; a promo-code economy; the shared dead socket (that's S-09).

## Architecture / Approach

Both promo-code endpoints route through the existing interception layer, returning well-formed rejection and empty-history responses so the form renders its own states. The gold balance is surfaced through the same refresh path used in the header.

## Phases at a Glance

| Phase                                    | What it delivers                          | Key risk                                                   |
| ---------------------------------------- | ------------------------------------------ | ------------------------------------------------------------- |
| 1. Local promo-code handling and gold display | A page that works and is network-silent  | A promo code accidentally minting currency                  |

**Prerequisites:** `daily-free-case` (S-10) — supplies the gold balance to display.
**Estimated effort:** Smallest slice in the roadmap.

## Open Risks & Assumptions

- Promo-code behaviour is invented, like the daily-case distribution, and the plan requires it to be labelled as such.
- Assumes the promo-code chunk renders its own rejection state given a well-formed response; if it needs a specific shape, that's a small expansion.
- Most success criteria here are negative — no network calls, no balance changes, no error states.

## Success Criteria (Summary)

- The page renders correctly and issues no request to `key-drop.com`.
- Submitting a code gives an immediate local rejection and changes no balance.
- The displayed gold matches the header, and the same handling works on the two other pages carrying the form.
