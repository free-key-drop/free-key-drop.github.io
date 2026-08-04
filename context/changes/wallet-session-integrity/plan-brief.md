# Wallet and Session Integrity — Plan Brief

> Full plan: `context/changes/wallet-session-integrity/plan.md`
> Research: `context/changes/wallet-session-integrity/research.md`

## What & Why

You can currently open a case you can't afford — the simulator deducts unconditionally and the balance just floors at zero. And the balance shows in a floating box overlapping the header rather than in it. This change closes both, covering FR-001, FR-005, FR-006, FR-007, and FR-008.

## Starting Point

FR-005 was never implemented: there's no affordability check anywhere, and `setBalance`'s clamp-to-zero quietly converts "should have been refused" into "succeeded at a floor" — the phantom-deduction class the PRD guardrail forbids.

The balance UI problem runs deeper than it looks. `simulator.js` targets `.saldo_punkty` and `updateBalanceNumbers`, and **neither exists anywhere in `en/`** — because the whole archive was scraped *logged out* (`isLoggedIn: false`, `LOGIN = 0` in every original page). Flipping those flags didn't conjure markup the scraper never saw, so the floating box is a fallback firing because the real path is dead.

FR-001 and FR-008 already work and need regression coverage only.

## Desired End State

The balance sits in the header as a natural part of it, and an unaffordable opening is refused clearly — balance untouched, and visibly not an error.

## Key Decisions Made

| Decision            | Choice                                            | Why (1 sentence)                                                                        | Source   |
| ------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------ | -------- |
| Gate placement      | Before the loop, on `price × count`                 | A per-iteration check would allow a partial five-roll — a state the real site never produces. | Plan     |
| Refusal surface     | **Disable the control + inline reason**              | Keeps a legitimate refusal clearly distinct from the generic "Something went wrong" toast that D2 produced. | Plan     |
| Header balance      | **Constructed**, not restored                        | The logged-in markup was never captured, so there is nothing to restore.                   | Research |
| Zero-clamp          | Kept as a safety net                                 | Correct defensive behaviour; it just must stop being the only thing preventing overdraft.  | Plan     |
| FR-001 / FR-008     | Regression coverage only                             | Both already work — verified in-browser.                                                   | Research |

> **Worth your override if you disagree:** the refusal surface. I chose disable-and-explain over a keydrop-native modal. Swapping it is straightforward — the gate logic is unaffected.

## Scope

**In scope:**
- Atomic affordability gate on total cost, before any state write
- A refusal surface that re-evaluates when balance or roll count changes
- A balance element built into the header's existing flex row
- Regression coverage for session bypass and persistence

**Out of scope:**
- Restoring keydrop's original logged-in markup (it doesn't exist)
- The admin top-up flow (`hidden-admin-panel`)
- The header's broken CDN background image
- History and stats (`opening-history-stats`)

## Architecture / Approach

One comparison added at the single point where total cost is known and before anything is written. The balance element is inserted into the header's `container flex` row reusing the surrounding utility classes so it inherits the palette and `h-20 md:h-24` sizing, and `refreshBalanceUI` is repointed at it — replacing two selectors that never matched anything.

## Phases at a Glance

| Phase                          | What it delivers                                | Key risk                                                                  |
| ------------------------------ | ------------------------------------------------ | ---------------------------------------------------------------------------- |
| 1. Affordability enforcement    | Unaffordable openings refused atomically          | Refusal routed through the page's error handler, making it look like a bug  |
| 2. Balance in the real header   | Balance rendered as part of the header            | No reference markup exists, so "correct" is a visual judgement at two breakpoints |

**Prerequisites:** `skins-cases-open` (S-01) and `gamekey-cases-open` (S-02) — a working open flow on both page types is needed to verify the gate. The files edited exist today; the dependency is for verification, not code.
**Estimated effort:** Medium; Phase 1 is exact and testable, Phase 2 is visual.

## Open Risks & Assumptions

- **The header element is constructed from scratch**, so acceptance is "reads as part of the header at both breakpoints" rather than a match against a reference.
- Assumes the page's open control can be disabled without fighting the bundle's own state handling; if it re-enables itself, the refusal moves to intercepting the click.
- The header's background image points at the dead CDN and will fail — cosmetic and out of scope, but easy to mistake for a regression from this change.
- Players whose balance was previously driven to `0` by the unenforced overdraft keep that value; the admin panel is the way back.

## Success Criteria (Summary)

- A case that costs more than the balance cannot be opened, awards nothing, and leaves the wallet untouched.
- A five-roll is refused while a single roll succeeds at the same balance.
- The balance renders inside the header at both viewports and updates immediately after an opening.
