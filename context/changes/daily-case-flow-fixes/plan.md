# Daily Free Case Flow Fixes Implementation Plan

## Overview

Four bugs in the daily-free-case flow (`public/keydrop/en/Daily_free.html` + `public/keydrop/simulator.js`), grouped into two phases by where in the flow they sit: before opening (no 24h cooldown enforcement, wrong button label) and after opening (broken gold-win image, non-scrollable result popup).

## Current State Analysis

**Before opening:**
- **No cooldown exists anywhere.** The complete set of `localStorage` keys simulator.js tracks (`kd_balance`, `kd_next_loser_id`, `kd_inventory`, `kd_history`, `kd_gold`, `kd_nickname`) has nothing timestamp-shaped. `handleLoserOpen()` (`simulator.js:1363-1426`) draws and credits gold unconditionally on every call — calling it twice, or a hundred times, in a row always succeeds with zero rate-limiting.
- **The button reads "Log in to open"** — static, unconditional archive markup (`Daily_free.html:1078-1079`, scraped while logged out) that nothing currently rewrites. `simulator.js` already has the exact pattern needed nearby — `wireLoserOpenButton()` (`simulator.js:2220-2228`) already intercepts this button's *click* (cancels navigation to the dead `log-key.com` href, sends `DRAW`/`PRESS_ENTER` to `window.loserService`) — it just never touches the button's `textContent`.

**After opening:**
- **Gold-win popup shows an empty image.** Root cause, confirmed by reading both the bundle and the page, not guessed: `Daily_free.html`'s `renderSingleWinModal` (`Daily_free.html:2045-2046`) hardcodes the win-modal `<img>` src to the literal string `/web/assets/daily-case/3a.jpg` for every `Type: 'gold'` winner — it never reads `v.Image`/`won.itemImg` at all, so no per-win data can reach it. That path 404s (the directory doesn't exist anywhere in the archive), and `simulator.js`'s existing recovery path (`patchImgElement`'s error handler, `simulator.js:530-539`) falls back to `placeholderForSrc('/web/assets/daily-case/3a.jpg', ...)`, which looks up `__itemsByImageUrl['/web/assets/daily-case/3a.jpg']` — a key that is **never registered**. A prior fix attempt (`simulator.js:1394-1414`, `registerForPlaceholder(awarded.icon, awarded)`) registers the *wrong* key: by the time `handleLoserOpen` runs, `awarded.icon` (`= won.itemImg`) has already been rewritten to `/keydrop/web/KD/static/images/freegold.png` by the `window.__loser` setter (`simulator.js:698-711`, done so the canvas-drawn reel strip shows a real coin icon instead of a blank tile — a real, working fix for a *different* rendering path). `freegold.png` loads fine and never errors, so that registration is dead weight for the modal's purposes; the modal keeps requesting the literal, never-registered `/web/assets/daily-case/3a.jpg` and always gets the title-less, neutral placeholder (img.alt is empty, no `[data-title]` ancestor) — the "empty image" the user sees, with the correct amount rendering fine underneath it (sourced from `v.Name`, a separate DOM element unaffected by the image bug).
- **The win popup isn't scrollable.** `Daily_free.html`'s `#win-modal` and `#win-modal-case-skin` containers (`Daily_free.html:1205`, `:1305`) are the only 2 of 10 `.modal__container` instances in the file carrying an `overflow-visible` class *and* missing the `data-simplebar=""` attribute every other modal on the page uses to get scrollable content (a vendor script auto-initializes scroll behavior off that attribute). The base site CSS already sets `max-height` + `overflow-y: auto` on `.modal__container` generally; `overflow-visible`, applied only to these two, overrides that.

### Key Discoveries:

- `buildHistoryRecord`'s `currency` parameter and `setGold`/`getGold` round-then-clamp helpers (already used by `handleLoserOpen`) need no changes — this plan only adds a new gate in front of the existing, already-correct award logic.
- The fix for the image bug is additive (register one more map key), not a replacement of the existing `freegold.png` registration — that registration stays, since `awarded.icon` is what history/inventory rendering reads for past daily-case wins, and it already works correctly there.
- The scroll fix has a working, in-file precedent to copy exactly: 8 other modals in the same page already use `data-simplebar=""` with no `overflow-visible` override.

## Desired End State

The daily-case button reads "Open" (not "Log in to open") and is only clickable once per 24 hours; while on cooldown it shows a live countdown to the next available time instead of being clickable. A gold win shows the correct gold-coin art in the result popup, not a blank placeholder. The result popup scrolls its own content instead of clipping.

Verified by: opening the daily case once, confirming the button then shows a live countdown and a second open attempt (including a direct call to the underlying endpoint) is refused; confirming a gold win's popup shows real art; confirming the popup's content area scrolls when it overflows the viewport.

## What We're NOT Doing

- **Not changing the gold award distribution or weighting** (`LOSER_GOLD_WEIGHT_BY_VALUE`) — untouched, already correct per `daily-free-case`.
- **Not changing anything about `handleOpen`/paid cases** — this plan is scoped to the free daily case only.
- **Not adding a "gold is worth X PLN" display** — that was explicitly ruled out of scope in the prior `gold-to-pln-rate` change and remains out of scope here too.
- **Not touching the reel-strip's own `freegold.png`/`freemoney.png` canvas art** — already correct, unrelated to the modal bug.

## Implementation Approach

Two phases against `simulator.js` and `Daily_free.html`, split by where in the flow the bug lives: Phase 1 covers everything the player sees *before* clicking Open (cooldown gate + button label), Phase 2 covers everything they see *after* a win (image + scroll).

## Critical Implementation Details

**Cooldown UX, confirmed with the user**: a live countdown (e.g. "Available in 23h 41m"), not a static "already opened today" message — it should visibly count down, not just be a disabled label. The archive has no captured UI state for this (the scrape only ever caught the single "ready to open" button state), so this is new UI built to match the existing button's visual style, not a hidden state being unlocked.

## Phase 1: Cooldown gate and correct button label

### Overview

Track when the daily case was last opened, enforce a 24h gate both client-side (a live countdown replacing the button when on cooldown) and server-side (`handleLoserOpen` refuses if called before 24h has elapsed, as a backstop for a direct call — mirroring the existing affordability-gate backstop pattern already established in `handleOpen`'s case-affordability check), and fix the button's label from the archive's logged-out "Log in to open" to "Open".

### Changes Required:

#### 1. Last-opened tracking

**File**: `public/keydrop/simulator.js`

**Intent**: Add a new persisted timestamp, following the existing key/getter/setter convention (`BALANCE_KEY`, `GOLD_KEY`, etc.) other wallet state already uses. Written once, at the moment `handleLoserOpen` successfully credits an award.

**Contract**: A new key (e.g. `kd_daily_last_open`) holding the epoch-ms timestamp of the last successful daily-case open; absent means "never opened, eligible now." A helper computing milliseconds remaining until the next eligible time (0 or negative means eligible) is used by both the button-label/countdown logic and `handleLoserOpen`'s own gate, so the two can never disagree about what "24h" means.

#### 2. Server-side gate

**File**: `public/keydrop/simulator.js` (`handleLoserOpen()`, ~line 1363-1426)

**Intent**: Refuse the draw if less than 24h has passed since the last successful open, before any weighted draw or gold credit happens — the same "refuse atomically, before any state changes" shape `handleOpen`'s affordability check already uses. On success, write the new last-opened timestamp.

**Contract**: Add the elapsed-time check at the top of the function, returning a refusal response that does not award anything and does not trigger the bundle's generic error toast (mirror the `status: true`-not-`false` reasoning `handleOpen`'s own affordability refusal comment already documents, for the same reason: a rejected promise there fires a "Something went wrong" toast indistinguishable from a real failure). On the existing success path, write the new timestamp key.

#### 3. Button label and live countdown

**File**: `public/keydrop/simulator.js` (near `wireLoserOpenButton()`, ~line 2220-2228, or the surrounding boot sequence)

**Intent**: On page load (and after a successful open), check the same elapsed-time helper from item 1. If eligible: rewrite `.js-loser-open-btn`'s text from "Log in to open" to "Open" (the button's click-handling already works via the existing `wireLoserOpenButton`, only the label is wrong). If on cooldown: replace the button's content with a live countdown (updating at least once a minute) reading something like "Available in Xh Ym", and ensure it's not clickable in this state (either by disabling the element or by the click handler no-opping while on cooldown — pick whichever the existing `wireLoserOpenButton` structure makes simpler, since its current unconditional `DRAW`/`PRESS_ENTER` dispatch must not fire during cooldown).

### Success Criteria:

#### Automated Verification:

- [ ] `npm run verify` passes
- [ ] A new test confirms: opening the daily case, then calling the open endpoint again immediately, is refused with no additional gold credited and no second history entry
- [ ] A new test confirms: seeding a last-open timestamp ≥24h in the past allows a normal open to proceed

#### Manual Verification:

- [ ] On a fresh session (never opened), the button reads "Open" (not "Log in to open") and is clickable
- [ ] After opening, the button/area now shows a live countdown instead of being clickable, and the displayed time decreases as time passes
- [ ] Reloading the page mid-cooldown still shows the correct remaining countdown (survives a reload, not just an in-memory timer)
- [ ] Manually setting the last-open timestamp to 24h+ in the past and reloading restores the clickable "Open" button

---

## Phase 2: Fix the gold-win image and make the result popup scroll

### Overview

Register the placeholder map under the literal path the win-modal actually requests for gold wins (fixing the empty-image bug precisely, not by guessing), and align the win-modal's container markup with the scrollable-modal convention every other modal on the page already uses.

### Changes Required:

#### 1. Gold-win image registration

**File**: `public/keydrop/simulator.js` (`handleLoserOpen()`, ~line 1394-1414)

**Intent**: In addition to the existing `registerForPlaceholder(awarded.icon, awarded)` call (which stays — it correctly serves history/inventory rendering elsewhere), also register the placeholder map under the literal string the win-modal's `renderSingleWinModal` hardcodes for every gold win (`/web/assets/daily-case/3a.jpg`), so when that `<img>` 404s, `patchImgElement`'s existing error-fallback resolves to the actually-awarded item (correct amount, gold rarity colour) instead of finding no match and falling back to a title-less, blank placeholder.

**Contract**: `registerForPlaceholder('/web/assets/daily-case/3a.jpg', awarded)` alongside the existing registration — both point at the same `awarded` object, just under the two different keys each consumer (history rendering vs. the win-modal) actually requests.

#### 2. Scrollable win-modal container

**File**: `public/keydrop/en/Daily_free.html`

**Intent**: Remove the `overflow-visible` class and add `data-simplebar=""` on the two win-modal containers, matching the 8 other modals in the same page that already scroll correctly this way.

**Contract**: `#win-modal` (`Daily_free.html:1205`) and `#win-modal-case-skin` (`Daily_free.html:1305`) — drop `overflow-visible` from each container's class list, add `data-simplebar=""` as an attribute, matching the exact pattern of a working modal elsewhere in this same file (e.g. the one at `Daily_free.html:1446`).

### Success Criteria:

#### Automated Verification:

- [ ] `npm run verify` passes
- [ ] Structural check: `grep -c 'data-simplebar=""' public/keydrop/en/Daily_free.html` increases by exactly 2 versus the pre-fix count; `grep -c "overflow-visible" public/keydrop/en/Daily_free.html` decreases by exactly 2

#### Manual Verification:

- [ ] Force a gold win and confirm the win-modal shows real gold-coin art, not a blank/placeholder image, for at least 2 different gold amounts (to rule out a coincidental single-value fix)
- [ ] Confirm the popup's content area scrolls (via mouse wheel or the visible scrollbar) when its content is taller than the viewport, rather than clipping or overflowing the page
- [ ] Confirm no regression on the case-opening win popups (paid cases) — they use a different modal, untouched by this phase, but worth a quick spot-check

---

## Testing Strategy

### Manual Testing Steps:

1. On a fresh session, load `Daily_free.html` and confirm the button reads "Open".
2. Open the case, force a gold-typed result if possible (or repeat until one lands), confirm the win-modal shows real gold art and the amount underneath.
3. Confirm the button/area immediately switches to a live countdown.
4. Reload the page — countdown persists correctly, not reset.
5. Attempt to hit the open endpoint directly (bypassing the disabled button) — confirm it's refused server-side too.
6. Wind the last-open timestamp back 24h+ (via localStorage or the admin panel if it exposes wallet keys) and confirm the case becomes openable again.
7. Resize the browser window small enough that the win-modal's content overflows, confirm it scrolls.

## References

- Related prior work: `context/changes/daily-free-case/plan.md` (the flow these bugs live in), `context/changes/graceful-missing-art/plan.md` and `context/changes/image-recovery/plan.md` (the placeholder/registration mechanism Phase 2 extends)

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands.

### Phase 1: Cooldown gate and correct button label

#### Automated

- [x] 1.1 `npm run verify` passes — 3a64a1e
- [x] 1.2 New test: immediate re-open attempt is refused, no double-credit — 3a64a1e
- [x] 1.3 New test: a ≥24h-old timestamp allows a normal open — 3a64a1e

#### Manual

- [x] 1.4 Fresh session shows "Open" (not "Log in to open"), clickable — 3a64a1e
- [x] 1.5 After opening, live countdown replaces the clickable button and decreases over time — 3a64a1e
- [x] 1.6 Countdown survives a page reload with the correct remaining time — 3a64a1e
- [x] 1.7 Backdating the last-open timestamp 24h+ restores the clickable "Open" button — 3a64a1e

### Phase 2: Fix the gold-win image and make the result popup scroll

#### Automated

- [x] 2.1 `npm run verify` passes — 3eeb001
- [x] 2.2 `data-simplebar=""` count +2 / `overflow-visible` count -2 in `Daily_free.html` — 3eeb001

#### Manual

- [x] 2.3 Gold win shows real art (checked across ≥2 gold amounts), not a blank placeholder — 3eeb001
- [x] 2.4 Win-modal content scrolls when it overflows — 3eeb001
- [x] 2.5 Paid-case win popups spot-checked, unaffected — 3eeb001
