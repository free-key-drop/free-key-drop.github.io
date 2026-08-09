# Homepage Simulator Wiring — Plan Brief

> Full plan: `context/changes/livedrop-freshness-and-sourcing/plan.md`

## What & Why

The homepage's livedrop ticker showed absurd "2670186 minutes ago" timestamps and never updated. Root cause: the homepage is the only interactive page in the whole mirror that never got the core `simulator.js` script included at all — not a livedrop-specific bug.

## Starting Point

`simulator.js` already correctly freshens seed timestamps and feeds new ticker rows on every other page (built and verified by the earlier `livedrop-ticker` change) — it just never runs on the homepage because the script tag itself was missing, a gap dating back to the very first patching pass on this project.

## Desired End State

The homepage loads `simulator.js` like every other page. The ticker shows fresh timestamps immediately and keeps gaining new rows live, matching every other page.

## Key Decisions Made

| Decision | Choice | Why (1 sentence) | Source |
| --- | --- | --- | --- |
| Scope | Fix the missing script tag only, no curated Steam account data | Confirmed with the user — the ticker being genuinely live resolves the core complaint without extra data work | Plan (user-confirmed) |
| Verification depth | Broader than a typical one-line fix (balance widget, console errors, navigation) | This one tag activates everything simulator.js provides on a page that's never exercised any of it before | Plan |

## Scope

**In scope:** Adding the missing script tag to `index.htm`, verifying the ticker and general homepage health.

**Out of scope:** `policy.html`/`tos.html` (same gap, no interactive functionality to fix), curated ticker account data.

## Architecture / Approach

One script tag, in the exact position/form every other page already uses it.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Add the script tag | Live, fresh ticker + everything else simulator.js provides, active on the homepage for the first time | Low mechanically, but broad in effect — verified with a wider regression pass than the diff size alone would suggest |

**Prerequisites:** None.
**Estimated effort:** Trivial diff, moderate verification.

## Open Risks & Assumptions

- Since the homepage has never run simulator.js before, there's a small chance something homepage-specific interacts oddly with a patch built and tested against other page types — mitigated by the broader-than-usual manual regression pass in this plan.

## Success Criteria (Summary)

- Livedrop ticker shows fresh timestamps and genuinely gains new rows live
- Wallet balance widget appears in the homepage header for the first time
- No regressions to homepage navigation or console cleanliness
