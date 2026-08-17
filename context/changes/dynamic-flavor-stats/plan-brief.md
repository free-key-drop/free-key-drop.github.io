# Last Top Drop Freshening — Plan Brief

> Full plan: `context/changes/dynamic-flavor-stats/plan.md`

## What & Why

The "Last top drop" widget on case pages shows a real item but a date frozen at July 2021. Separately, footer stats (case opened/upgrades/users/online) were reported as not changing — but that turned out to already be fixed, as a side effect of the previous change in this backlog (the homepage now loads `simulator.js`, which already drives these stats live on every other page).

## Starting Point

`livedrop-ticker` already established the pattern for "freshen a frozen 2021 timestamp so it feels current" for the drop-feed ticker. `topDrops` (87 of 101 case pages ship a populated array) never got the same treatment — confirmed via a full code search, nothing touches it today.

## Desired End State

Every case page's "Last top drop" widget shows a recent-looking date, freshly randomized on each page load, instead of a fixed 2021 date.

## Key Decisions Made

| Decision | Choice | Why (1 sentence) | Source |
| --- | --- | --- | --- |
| Footer stats (item 13) | No work needed | Already correctly live-driven by existing code, confirmed working on case pages and now on the homepage too, after the prior change in this backlog | Plan |
| Update cadence | Fresh random date on every page load, not a real-time in-page ticker | Matches the user's own "very rarely, but still" framing and the homepage-countdown precedent from this same backlog — simple beats inventing live-ticking infrastructure for a decorative widget | Plan |

## Scope

**In scope:** Rewriting `droppedAt` on `topDrops` entries via the existing `window.__case` interception point.

**Out of scope:** Tying `topDrops` to real case-opening outcomes; footer stats (already resolved).

## Architecture / Approach

One function, `simulator.js`'s existing `window.__case` setter, gains one more field transform — the same place `items` already gets localized image URLs today.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Freshen topDrops dates | Recent-looking "Last top drop" date on all 87 populated case pages | Low — single setter extension, established pattern |

**Prerequisites:** None.
**Estimated effort:** Small — one short session.

## Open Risks & Assumptions

- None of note.

## Success Criteria (Summary)

- "Last top drop" shows a recent date, re-randomized on every page load
- No change to which item is shown, only the date
- No regression on game-key pages (empty topDrops, no-op)
