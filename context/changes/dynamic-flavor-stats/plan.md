# Last Top Drop Freshening Implementation Plan

## Overview

87 of 101 case pages ship a populated `topDrops` array (the "Last top drop" widget's data) with every `droppedAt` timestamp frozen between 2021-07-08 and 2021-07-11. This plan freshens those dates the same way `livedrop-ticker` already freshens the ticker's seed timestamps — by intercepting the existing `window.__case` assignment and rewriting dates before the bundle ever renders them, so the fix lands once in `simulator.js` and applies to all 87 pages automatically.

## Current State Analysis

- `window.__case`'s setter (`simulator.js:653-692`) already transforms `items` on every assignment (localizing image URLs, mirroring `winPercent`) before storing the value — this is the established interception point for "fix data before the bundle reads it."
- `topDrops` is untouched by any existing code — confirmed by a full grep of `simulator.js` for "topDrops"/"top_drop"/"highestDrop": zero hits. It is pure static scraped content.
- No hook currently ties case-opening results into `topDrops` — this plan does not add one (see What We're NOT Doing); it only refreshes the dates on the existing static entries.
- 14 game-key case pages ship an empty `topDrops: []` (or `null`) — nothing to freshen there; the fix is a no-op on those pages, not a special case to handle.

### Key Discoveries:

- The scraped date format is a plain `"YYYY-MM-DD HH:mm:ss"` string (e.g. `"2021-07-08 20:01:00"`), no timezone — the replacement values must match this exact format so the bundle's own date parsing (whatever it does with this string) keeps working unchanged.

## Desired End State

Every case page's "Last top drop" widget shows its same real item (title, price, rarity — unchanged), with a `droppedAt` date that reads as recent (within roughly the last two weeks) rather than a fixed 2021 date. A fresh page load draws a new randomized recent date each time — "occasionally updates," per the user's own framing, rather than a real-time in-page ticker for a decorative widget.

Verified by: loading a case page with a known-populated `topDrops` array (e.g. `dream.html`) and confirming the displayed date is recent, not `9 Jul 2021`; reloading and confirming the date changes to a different (still recent) value.

## What We're NOT Doing

- **Not tying `topDrops` to real case-opening outcomes** (e.g. updating it live when a player opens that exact case) — the user's ask was specifically about the frozen *date* looking wrong, not about making it a live leaderboard; a fresh-per-load date is the agreed-sufficient fix, matching the "reset on each visit" approach already used for the homepage countdown in this same backlog.
- **Not touching the 14 game-key pages' empty `topDrops`** — nothing to freshen there.
- **Not changing which item is shown** — title, price, rarity, and image are untouched; only `droppedAt` changes.

## Implementation Approach

Single phase: extend the existing `__case` setter.

## Phase 1: Freshen topDrops dates on assignment

### Overview

Add a `topDrops` transform to the same `window.__case` setter that already transforms `items`, rewriting each entry's `droppedAt` to a randomized recent date.

### Changes Required:

#### 1. `topDrops` date freshening

**File**: `public/keydrop/simulator.js` (`window.__case` setter, ~line 653-692)

**Intent**: Before storing the assigned value, rewrite every `topDrops` entry's `droppedAt` to a plausible recent timestamp, leaving every other field untouched.

**Contract**: If `val.topDrops` is a non-empty array, map it to a new array where each entry keeps all its original fields except `droppedAt`, which becomes a freshly-formatted `"YYYY-MM-DD HH:mm:ss"` string for a randomly chosen moment between roughly 1 hour and 14 days before the current time (re-rolled on every page load, not persisted). Formatting must match the original string shape exactly (zero-padded, space-separated, no timezone) since the bundle parses this string as-is.

### Success Criteria:

#### Automated Verification:

- [ ] `npm run verify` passes

#### Manual Verification:

- [ ] Load `dream.html`: the "Last top drop" widget shows a real item with a `droppedAt` date within the last ~2 weeks, not `9 Jul 2021` or any 2021 date
- [ ] Reload the page: the displayed date changes to a different (still recent) value, confirming it's re-rolled per load rather than a second frozen constant
- [ ] Spot-check one more skins-type case page with a populated `topDrops` array to confirm the fix applies via the shared setter, not just on `dream.html`
- [ ] Load a game-key case page (empty `topDrops`): confirm no error and no change in behavior (the fix is a no-op there)

## Testing Strategy

### Manual Testing Steps:

1. Load `dream.html`, note the displayed "Last top drop" date.
2. Reload, confirm the date changed to a different recent value.
3. Load a second skins case page, confirm its own top-drop date is also recent.
4. Load a game-key case page, confirm nothing broke.

## References

- Related prior work: `context/changes/livedrop-ticker/plan.md` (established the "freshen a frozen 2021 timestamp on assignment" precedent this plan reuses)

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands.

### Phase 1: Freshen topDrops dates on assignment

#### Automated

- [x] 1.1 `npm run verify` passes — 11aeb09

#### Manual

- [x] 1.2 `dream.html` shows a recent "Last top drop" date, not 2021 — 11aeb09
- [x] 1.3 Reloading changes the date to a different recent value — 11aeb09
- [x] 1.4 A second skins case page also shows a recent date — 11aeb09
- [x] 1.5 A game-key case page (empty topDrops) is unaffected, no error — 11aeb09
