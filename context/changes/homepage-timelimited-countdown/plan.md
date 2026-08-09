# Homepage Time-Limited Countdown Implementation Plan

## Overview

The homepage's "TIME LIMITED" badges (one header badge + one per case card, 11 total) are frozen at `00:00:00:00`. Two stacked causes: the countdown script never runs at all (Rocket Loader mangling, the same D1 defect class already fixed on the 13 game-key case pages but explicitly deferred for `index.htm`), and even once running, its clock is seeded from a hardcoded July 2021 timestamp that's already long expired. Both are fixed together — fixing only one would still leave the badge stuck at zero, just for a different reason.

## Current State Analysis

- All 30 `<script>` tags on `public/keydrop/en/index.htm` carry `type="fac85324589c3f129bc75ae7-text/javascript"` (one shared hex token, unlike the per-page-varying tokens on the 13 game-key case pages). Browsers don't execute a `<script>` with an unrecognized `type`, so nothing on this page's own inline scripts or bundle-defined functions (including `serverCountdown`, defined in `web/KD/es6/main-21450636ba.js`) ever runs.
- `gamekey-cases-open/plan.md` already fixed this exact defect class on the 13 game-key case pages and explicitly logged `index.htm` as a known, deliberately out-of-scope instance at the time ("index.htm/policy.html/tos.html still carry the same mangling but are out of scope for this change").
- The countdown-invoking inline script (`index.htm:2549-2567`) reads every `[data-case-counter]` element and calls `serverCountdown({ currentTime: 1625981102000, startTime: 1625981102, endTime: el.dataset.caseCounter, onTick: ... })`. `serverCountdown`'s internal clock increments from the `currentTime` seed it's given — it never reads `Date.now()` itself. Both `currentTime` (hardcoded July 2021) and every card's `data-case-counter` attribute (`1626552000000`/`1626897600000` — July 2021) are already-expired static values baked into the scraped HTML.
- `scripts/audit.js`'s `rocket-loader-mangling` check is deliberately scoped to the 101 case pages only; a sibling check, `login-page-rocket-loader-mangling`, was added when `Login_page.html` got its own dedicated fix (`my-account-page`) — this plan follows that same precedent rather than widening the case-page check's scope.

### Key Discoveries:

- Fixing the script-tag mangling alone would make the countdown script *run*, but it would immediately compute an already-negative/zero time difference against the frozen 2021 target — still displaying `00:00:00:00`. Both fixes are required together for any visible effect.
- The fix can stay entirely inside the existing inline script block (`index.htm:2549-2567`) — no need to touch the 11 static `data-case-counter` attributes elsewhere in the page; the script already reads that attribute at runtime, so overwriting it there (before calling `serverCountdown`) is the minimal-diff approach.
- No duration is dictated anywhere in the archive (the real site's actual promo end-time was server-side and isn't recoverable) — this plan picks a fixed 6-hour window from page-load time, refreshed on every visit, matching how a "time limited" flash-offer badge reads to a player without inventing fake persistence infrastructure for a decorative homepage element.

## Desired End State

The "TIME LIMITED" badge (header + all 10 case cards) shows a live, ticking-down countdown starting from a real, always-in-the-future time on every page load, instead of a frozen `00:00:00:00`.

Verified by: loading the homepage, confirming the countdown shows a plausible non-zero value, and confirming the seconds value actually changes over a real wait (not a fixed-sleep assumption) — matching this project's "never assert an animation with a fixed sleep" convention.

## What We're NOT Doing

- **Not touching `policy.html` or `tos.html`** — they carry the same mangling but are unrelated to this complaint (no countdown/timer content) and out of scope.
- **Not adding persistent countdown state** — the target time resets to "now + 6h" on every page load; this is a decorative marketing badge, not a real limited-time mechanic gating anything.
- **Not widening `scripts/audit.js`'s existing `rocket-loader-mangling` check's scope** — following the established `login-page-rocket-loader-mangling` precedent, this adds a new, separately-owned check instead.

## Implementation Approach

Single phase, two coupled edits to the same file plus one new audit check.

## Phase 1: Unmangle the homepage scripts and drive the countdown from a live target

### Overview

Strip the Rocket Loader type mangling from all of `index.htm`'s script tags so they execute, and rewrite the countdown script to seed from `Date.now()` with a real future target instead of the frozen 2021 values.

### Changes Required:

#### 1. Unmangle script tags

**File**: `public/keydrop/en/index.htm`

**Intent**: Let every script on the page actually execute — same fix class already applied to the 13 game-key case pages.

**Contract**: Every `type="[a-f0-9]+-text/javascript"` occurrence (30 total, all sharing the token `fac85324589c3f129bc75ae7`) becomes `type="text/javascript"`, matching the exact un-mangled form the existing `legit-script-type-survives` audit check already expects elsewhere.

#### 2. Live countdown target

**File**: `public/keydrop/en/index.htm` (inline script, ~line 2549-2567)

**Intent**: Replace the frozen 2021 clock seed and target with a real, always-in-the-future window computed at page-load time.

**Contract**: Inside the existing `counters.forEach(el => { ... })` loop, before the `serverCountdown` call: overwrite `el.dataset.caseCounter` with `Date.now() + 6 * 60 * 60 * 1000` (a fresh 6-hour window from the moment the page loads). Change the `serverCountdown` call's `currentTime` from the hardcoded `1625981102000` to `Date.now()`, and `startTime` from `1625981102` to `Math.floor(Date.now() / 1000)` (mirroring the original ms/seconds relationship between the two).

#### 3. New audit guard

**File**: `scripts/audit.js`

**Intent**: Give this fix the same structural regression guard `login-page-rocket-loader-mangling` already gives `Login_page.html`, so a future re-mangling of `index.htm` is caught by `npm run verify`, not rediscovered manually.

**Contract**: A new check, e.g. `homepage-rocket-loader-mangling` (owned by `homepage-timelimited-countdown`), reusing the identical generic hex-pattern regex (`/type="[a-f0-9]+-text\/javascript"/g`) against `index.htm`, following the exact structure of the existing `login-page-rocket-loader-mangling` check.

### Success Criteria:

#### Automated Verification:

- [ ] `npm run verify` passes
- [ ] New `homepage-rocket-loader-mangling` audit check passes (0 mangled script tags on `index.htm`)

#### Manual Verification:

- [ ] Load the homepage: the "TIME LIMITED" badge (header and case cards) shows a non-zero, plausible countdown (well under 6h:00m:00s, not `00:00:00:00`)
- [ ] Wait a real few seconds and reload the countdown display (not the page): confirm the seconds value has actually decreased — a genuine ticking check, not a fixed-sleep assumption
- [ ] Reload the page: countdown resets to a fresh ~6h window rather than continuing from where it left off or breaking

## Testing Strategy

### Manual Testing Steps:

1. Load the homepage, screenshot the header countdown badge.
2. Wait ~10 real seconds, screenshot again, confirm the seconds value decreased by roughly that amount (not frozen, not wildly wrong).
3. Reload the page, confirm the countdown is back near a full 6-hour window.

## References

- Related prior work: `context/changes/gamekey-cases-open/plan.md` (fixed the same defect class on case pages, explicitly deferred `index.htm`), `context/changes/my-account-page/plan.md` (precedent for a page-specific audit check), `context/changes/livedrop-ticker/plan.md` (precedent for replacing a frozen 2021 timestamp with something that feels live)

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands.

### Phase 1: Unmangle the homepage scripts and drive the countdown from a live target

#### Automated

- [x] 1.1 `npm run verify` passes — 42dd1b7
- [x] 1.2 New `homepage-rocket-loader-mangling` audit check passes — 42dd1b7

#### Manual

- [x] 1.3 Homepage countdown shows a plausible non-zero value on load — 42dd1b7
- [x] 1.4 Countdown genuinely ticks down over a real wait — 42dd1b7
- [x] 1.5 Reloading resets to a fresh ~6h window without breaking — 42dd1b7
