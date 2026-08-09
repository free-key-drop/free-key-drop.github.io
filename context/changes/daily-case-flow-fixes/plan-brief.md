# Daily Free Case Flow Fixes — Plan Brief

> Full plan: `context/changes/daily-case-flow-fixes/plan.md`

## What & Why

Four bugs in the daily-free-case flow the user hit directly: no real "once per day" limit (you can open it over and over today), the button confusingly says "Log in to open" even though you're already logged in, a gold win shows a blank image instead of a coin, and the win popup doesn't scroll.

## Starting Point

The daily case flow (`daily-free-case`, already implemented) works for the core spin-and-win loop, but these four polish/correctness gaps were never caught. Research traced each to a precise root cause: no cooldown state exists anywhere; the button text is untouched scraped-while-logged-out markup; the win-modal's image bug is a subtle key mismatch in an already-half-attempted fix; the scroll bug is a one-class CSS mismatch versus 8 other working modals on the same page.

## Desired End State

The button reads "Open" and works once per 24 hours, showing a live countdown after each use. A gold win shows real gold-coin art. The result popup scrolls if its content is taller than the screen.

## Key Decisions Made

| Decision | Choice | Why (1 sentence) | Source |
| --- | --- | --- | --- |
| Cooldown display | A live countdown ("Available in 23h 41m"), not a static message | Confirmed with the user — matches what they expect from "when 24h passes I can open again" | Plan (user-confirmed) |
| Gold-image fix | Register the placeholder map under the exact literal path the popup hardcodes, alongside the existing (correct, unrelated) registration | A prior fix attempt registered the wrong key — the popup never reads the data field that registration targeted | Plan |
| Scroll fix | Copy the working pattern from 8 other modals already in the same file | No new CSS needed — the fix is removing one conflicting class and adding one attribute, matching in-file precedent | Plan |

## Scope

**In scope:**
- A real, persisted 24h cooldown, enforced both in the UI and on the server side (as a backstop)
- Correct button label ("Open" instead of "Log in to open")
- Fixing the gold-win popup's broken image
- Making the win popup scrollable

**Out of scope:**
- The gold award amounts/weighting (unchanged, already correct)
- Anything about paid cases (`handleOpen`) — daily case only
- Any "gold is worth X PLN" display (ruled out in the prior change)

## Architecture / Approach

Two files change: `simulator.js` (new cooldown timestamp + gate + button-label/countdown logic + the image-registration fix) and `Daily_free.html` (the two-class CSS/attribute fix for scrolling). Phase 1 covers everything before you click Open; Phase 2 covers everything you see after a win.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Cooldown gate + label | Real once-a-day limit with a live countdown, correct button text | New state (a timestamp) and a live-updating UI — verified it survives reload |
| 2. Image + scroll fix | Real gold art in the win popup; scrollable results | Low — both are small, precisely-diagnosed, precedent-matching fixes |

**Prerequisites:** None.
**Estimated effort:** Small-to-medium — one session, two phases.

## Open Risks & Assumptions

- The exact wording/format of the countdown ("23h 41m" vs. other phrasing) and its update frequency are left to the implementer's judgment within the plan's "live countdown, not static" constraint — no further design decision needed, but worth a glance when it ships.

## Success Criteria (Summary)

- The daily case can only be opened once per 24 hours, with a visible, live countdown in between
- The button says "Open"
- A gold win shows real art, and the result popup scrolls when it needs to
