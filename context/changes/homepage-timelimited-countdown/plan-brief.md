# Homepage Time-Limited Countdown — Plan Brief

> Full plan: `context/changes/homepage-timelimited-countdown/plan.md`

## What & Why

The homepage's "TIME LIMITED" badge is frozen at `00:00:00:00` instead of counting down. Two stacked causes found: the countdown script never runs (a known, previously-deferred Cloudflare Rocket Loader mangling issue), and even if it did run, it's seeded from an already-expired July 2021 timestamp.

## Starting Point

The exact same script-mangling defect was already fixed on 13 game-key case pages by an earlier change, which explicitly logged `index.htm` as a known instance left out of scope at the time. This plan is that deferred follow-up, plus the additional fix (a live clock seed) needed to make the countdown actually count down once the script can run.

## Desired End State

The "TIME LIMITED" badge shows a real, ticking countdown from a fresh ~6-hour window every time the homepage loads.

## Key Decisions Made

| Decision | Choice | Why (1 sentence) | Source |
| --- | --- | --- | --- |
| Countdown duration | 6 hours, reset on every page load | No real duration is recoverable from the archive; this is a decorative badge, not a real time-gated mechanic, so simple always-fresh beats inventing persistence | Plan |
| Regression guard | New dedicated audit check, mirroring the existing `Login_page.html` one | Matches this project's established pattern for page-specific Rocket Loader guards rather than widening the case-page check's scope | Plan |

## Scope

**In scope:** Un-mangle `index.htm`'s script tags, rewrite the countdown's clock seed to a live target, add a matching audit check.

**Out of scope:** `policy.html`/`tos.html` (same defect, unrelated to this complaint), any persistent/real countdown deadline.

## Architecture / Approach

One file (`index.htm`) gets two coupled fixes in the same inline script region, plus one new check in `scripts/audit.js` so `npm run verify` catches any future regression.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Unmangle + live seed | A genuinely ticking countdown badge | Low — small, self-contained script edit; verified by watching the seconds value actually change, not a fixed sleep |

**Prerequisites:** None.
**Estimated effort:** Small — one short session.

## Open Risks & Assumptions

- The 6-hour duration is an arbitrary but reasonable choice for a decorative badge — easy to tune later if it turns out to feel wrong.

## Success Criteria (Summary)

- The homepage countdown shows a real, non-zero, genuinely-ticking value
- `npm run verify` gains a structural guard against this specific defect recurring on `index.htm`
