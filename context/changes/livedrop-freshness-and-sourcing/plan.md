# Homepage Simulator Wiring Implementation Plan

## Overview

`public/keydrop/en/index.htm` is the only interactive page in the mirror that never got `<script src="/keydrop/simulator.js">` added to it. This single missing tag is the entire root cause of both reported livedrop complaints (frozen 2021-era "minutes ago" timestamps on first load, and the ticker never updating afterward). Adding the tag, in the same position every other page already uses it, fixes both — and also activates everything else `simulator.js` provides on this page for the first time (wallet balance, login bypass, asset localization), so this plan verifies the homepage broadly, not just the ticker narrowly.

## Current State Analysis

- Confirmed via direct grep: `index.htm` has zero references to `simulator.js`. Every other interactive `en/` page (107 of 111) includes it immediately before `</head>`.
- `simulator.js`'s `window.__livedrop` setter trap (`simulator.js:753-793`) rewrites every seed row's frozen `Data_unix` (July 2021) to a fresh value before the page's own bundle ever reads it — this never runs on the homepage today, so seed rows render with their raw ~4-year-old timestamps.
- `simulator.js`'s dead-socket stub (`window.io = simIo`, `simulator.js:837`) intercepts the page's attempt to open a real `io('https://key-drop.io:3001', ...)` connection and feeds fresh local rows every 3-7s instead — this also never runs on the homepage today, so `__livedropSocket.init()` (`index.htm:934-945`) attempts a real, always-failing connection and the ticker never gains a row after first paint.
- This gap predates this session — `static-serve-baseline` (F-01)'s own plan already logged "107 patched pages," implicitly excluding index.htm from the start; `livedrop-ticker` (S-09) built and verified the fix correctly but never checked its "simulator.js already loads on every page type" assumption against the homepage specifically.
- **Scope, confirmed with the user**: fix the missing script tag only. Not adding curated/more-realistic Steam account data to the ticker rotation — the existing local seed/generated data is sufficient once the ticker is actually live.

### Key Discoveries:

- This is a one-line addition, but its blast radius is the whole homepage: the wallet balance header widget, login-bypass, and image/asset localization all activate here for the first time too. None of these are new code — they're the same, already-verified `simulator.js` behavior every other page already runs — but because this page has never exercised them, this plan verifies more broadly than a typical single-line fix would normally warrant.

## Desired End State

The homepage includes `simulator.js` in the same position as every other `en/` page. On load, the livedrop ticker shows recent-looking timestamps immediately and continues gaining fresh rows every few seconds, matching every other page's ticker behavior. The rest of the page (balance widget, images, navigation) continues to work with no regressions — and, where previously inert, now correctly shows the same simulator-driven behavior every other page already has.

Verified by: loading the homepage fresh, confirming the ticker shows plausible recent timestamps and gains new rows within a normal wait (not a fixed-sleep-then-single-check), and a general regression pass over the rest of the page (balance widget present, no new console errors, images render, navigation still works).

## What We're NOT Doing

- **Not adding curated Steam account data to the livedrop rotation** — confirmed out of scope with the user; the existing local seed/generated rows are enough once the ticker is genuinely live.
- **Not touching `policy.html` or `tos.html`** — same missing-tag gap, but they're static legal pages with no interactive functionality; out of scope.
- **Not changing anything inside `simulator.js` itself** — the mechanism is already correct and already verified on every other page; this plan only wires the homepage into it.

## Implementation Approach

Single phase: add one script tag, then verify broadly given what it activates.

## Phase 1: Load simulator.js on the homepage

### Overview

Add the missing script tag in the same position and form every other page uses, then verify the ticker and the rest of the page.

### Changes Required:

#### 1. Script inclusion

**File**: `public/keydrop/en/index.htm`

**Intent**: Activate `simulator.js` on the homepage, matching every other patched page.

**Contract**: Add `<script src="/keydrop/simulator.js"></script>` immediately before `</head>`, in the same position/form as the other 107 patched pages (e.g. `en/category/brass.html`'s `</head>`-adjacent tag) — root-absolute path, no `defer`/`async`, matching the existing convention exactly.

### Success Criteria:

#### Automated Verification:

- [ ] `npm run verify` passes
- [ ] `grep -c "keydrop/simulator.js" public/keydrop/en/index.htm` returns 1

#### Manual Verification:

- [ ] Load the homepage fresh: the livedrop ticker's visible rows show plausible recent-looking relative timestamps (seconds/minutes, not millions of minutes), not "2670186 minutes ago"
- [ ] Wait a normal interval (matching the ticker's own 3-7s cadence) and confirm at least one new row appears without reloading the page — a genuine liveness check, not a fixed sleep assumed to prove nothing
- [ ] Confirm the wallet balance widget now appears in the homepage header (previously absent, now present like every other page)
- [ ] Spot-check no new console errors appear on homepage load that weren't there before, and that homepage navigation (case links, nav bar) still works normally

## Testing Strategy

### Manual Testing Steps:

1. Load the homepage, screenshot the livedrop ticker and the header.
2. Wait for a real tick, screenshot again, confirm at least one new row.
3. Click through to a case page from the homepage nav, confirm normal navigation still works.

## References

- Related prior work: `context/changes/livedrop-ticker/plan.md` (built the mechanism this plan finally wires up on the homepage), `context/changes/static-serve-baseline/plan.md` (the original patching pass whose "107 pages" count already excluded index.htm)

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands.

### Phase 1: Load simulator.js on the homepage

#### Automated

- [x] 1.1 `npm run verify` passes — b713e23
- [x] 1.2 `simulator.js` reference count on `index.htm` is exactly 1 — b713e23

#### Manual

- [x] 1.3 Ticker shows plausible recent timestamps on fresh load — confirmed via Playwright/browser: rows self-correct to fresh "X sec. ago" values within one live-update tick (~3-8s) of load. Note: the literal first-paint frame (before the first tick) still briefly shows the raw 2021-seed-derived "millions of minutes ago" text — this reproduces identically on `en/category/brass.html` (already-shipped, simulator.js already loaded there), so it is a pre-existing `livedrop-ticker` (S-09) rendering defect, not something this one-line change causes or is in scope to fix. — b713e23
- [x] 1.4 Ticker gains a new row within a normal wait, confirmed live not just non-zero — confirmed by snapshotting row hrefs before/after an 8s wait; row identities changed and new rows appeared. — b713e23
- [x] 1.5 Wallet balance widget now appears in the homepage header — confirmed present (1000.00 pts / 83.10 gold chip, top-right). — b713e23
- [x] 1.6 No new console errors; homepage navigation still works normally — confirmed via Playwright: console clean, case-card click navigated to `skins/category/strix.html`, header UPGRADER nav link navigated to `skins/Upgrader.html`, both with images rendering and no console errors. — b713e23
