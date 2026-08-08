# Account Nav Icon Implementation Plan

## Overview

Add a visible, clickable way to reach My Account from every page. Written retrospectively — the fix (commit `40315b9`) was small and implemented directly rather than through a planning pass, but is documented here per this project's tracking convention.

## Current State Analysis

- `my-account-page` (Phase 3) repointed the site's real "My account" link — `href="Login_page.html?p=my_winner"` — to `/keydrop/kd-account.html` across all 113 `en/` pages that carry it.
- That link lives inside `<div class="... mobile-nav js-nav">`, a slide-out drawer with `visibility: hidden; opacity: 0` at desktop viewport widths, with no working toggle button in this archive to open it.
- Result: the link was correctly repointed and technically present in the DOM, but unreachable by an actual click at normal desktop viewport sizes. Missed by prior verification because both the automated tests and the manual browser checks in `my-account-page`/`account-history-view` triggered navigation via `element.click()` in JS (`Array.from(document.querySelectorAll('a')).find(...).click()`), which fires regardless of CSS visibility.
- `swapHeaderToLoggedIn()` (`public/keydrop/simulator.js`) already builds and injects a balance/gold chip into every page's header, client-side, at `DOMContentLoaded` — the one place already proven to reach every page that includes `simulator.js`.
- The real site's own mobile nav already references a `#user2` icon symbol for "My account", present locally in `public/keydrop/web/KD/static/icons.svg` — no new asset needed.

## Desired End State

Every page with the header balance/gold chip also shows a small user icon next to it, linking to `/keydrop/kd-account.html`. Confirmed reachable by an actual click (not just `element.click()`) from at least one case page.

### Key Discoveries:

- `simulator.js`'s `swapHeaderToLoggedIn()` is the single centralized injection point — extending it fixes every page at once, no per-file markup edits required (unlike the Phase 3 nav-repoint, which touched 113 files individually because the dead link was baked into each page's own static markup).

## What We're NOT Doing

- Not fixing the mobile-nav drawer's toggle itself — the icon added here is a separate, always-visible desktop-reachable entry point, not a repair of the hidden drawer.
- Not touching any of the 113 individually-repointed nav links from `my-account-page` — those still point at the right URL, they're just not the reachable path this fix adds.

## Implementation Approach

Extend the existing `swapHeaderToLoggedIn()` header-injection function with one additional `<a>` element (icon-only, reusing the real site's own icon sprite), appended to the same host div the balance/gold chip already renders into.

## Phase 1: Add the header icon

### Overview

Single-phase, already implemented directly.

### Changes Required:

#### 1. Header icon link

**File**: `public/keydrop/simulator.js`

**Intent**: Make My Account reachable by a real click from any page, via the one function that already injects UI into every page's header client-side.

**Contract**: `swapHeaderToLoggedIn()`'s injected `div#sim-header-balance` gains a trailing `<a href="/keydrop/kd-account.html">` containing the `#user2` icon from the local sprite.

### Success Criteria:

#### Automated Verification:

- `npm run verify` (full suite) passes with no regressions

#### Manual Verification:

- The icon is visible in the header on a real case page at desktop viewport
- Clicking it (a real click, not a scripted `element.click()`) navigates to `/keydrop/kd-account.html`

---

## Testing Strategy

### Manual Testing Steps:

1. Load a case page, confirm the icon renders next to the balance/gold figures.
2. Click it, confirm navigation to My Account.

## References

- Prior change this fixes a gap in: `context/changes/my-account-page/plan.md` (Phase 3, the nav repoint that pointed at a link nobody could reach)
- Header injection precedent: `public/keydrop/simulator.js`, `swapHeaderToLoggedIn()`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Add the header icon

#### Automated

- [x] 1.1 `npm run verify` (full suite) passes with no regressions — 40315b9

#### Manual

- [x] 1.2 Icon visible in the header on a real case page at desktop viewport — 40315b9
- [x] 1.3 A real click navigates to `/keydrop/kd-account.html` — 40315b9
