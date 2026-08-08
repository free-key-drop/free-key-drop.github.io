# Post-Open Upgrader Prompt Implementation Plan

## Overview

Fix the two broken "upgrade this item" links shown after opening a case: a generic "Upgrade all" button (bundle-rendered, targets a malformed root-absolute URL) and a per-item win-modal link (targets the real, dead `key-drop.com` host). Both are plain anchor navigations, invisible to `simulator.js`'s existing fetch/XHR/`$.ajaxPrefilter`-only interception. Fix them with one delegated click handler, following the exact pattern already established for the daily-free-case's dead login link (`wireLoserOpenButton()`). Also fix a one-line type bug so the per-item link's pre-stake handoff — a mechanism that already exists and works in the real, shipped upgrader bundle — actually lands the item staked, not just navigates correctly.

## Current State Analysis

- Generic button: rendered by the shared case bundle (`public/keydrop/web/KD/jsm/case.889fc8cb8525e49ba5f7.bundle.js`, offset ~134237-134780), only for skin-type wins, literal `href="/skins/Upgrader"` — a root-absolute clean URL that relied on the live server's routing. 404s in this static mirror.
- Per-item link: set via inline jQuery in each of the 87 CS:GO skins case pages' `renderSingleWinModal()` (e.g. `public/keydrop/en/skins/category/ak-47.html:2938`): `$('.win-modal-upgrade-link').attr('href', \`${SITE_URL}/skins/Upgrader?item=${v.ID_base}\`)`, where `SITE_URL` is hardcoded to `https://key-drop.com/en/` and never localized on these pages.
- Both are plain `<a>` elements — real browser navigation, not `fetch`/XHR — so none of `simulator.js`'s three interception surfaces (`simulator.js:1995-2013,2019-2074,2077-2092`) ever see them.
- The header's own "UPGRADER" nav link already works correctly today (`href="../skins/Upgrader.html"`, relative, resolves to the real local page) — any fix here must not touch it.
- The real upgrader bundle (`public/keydrop/web/KD/jsm/upgrader.305b88b30a0e10765408.bundle.js`) already has a working `?item=<id>` pre-selection mechanism: an XState entry action (`selectSkinFromQueryString`, offset ~40895) reads `?item=` on load, finds the matching skin by `id` in the already-loaded inventory, and pre-stakes it — then strips the query param via `history.replaceState`.
- The match is strict (`===`). `URLSearchParams.get()` always returns a string. `simulator.js`'s `handleUpgraderUserSkins()` (`simulator.js:1533`) currently emits `id: r.loser_id` — a bare Number (from `nextLoserId()`'s `parseInt`, `simulator.js:44-48`) — so the match silently fails today even with a correct URL. Every other `loser_id` comparison in `simulator.js` already coerces both sides to `String(...)` first (`simulator.js:1613,1622,1642-1643,1883,1912-1913`); this is the one inconsistent spot.
- `wireLoserOpenButton()` (`simulator.js:2191-2199`) is the exact precedent to follow: a delegated `document.addEventListener('click', ..., true)` handler using `ev.target.closest(selector)`, `ev.preventDefault()`, and custom redirect logic, registered once in the `DOMContentLoaded` boot sequence (`simulator.js:2232-2242`).
- The existing `swapHeaderToLoggedIn()`/`account-nav-icon` fix already established the convention of using an absolute, mirror-rooted path (`/keydrop/kd-account.html`) for navigation targets rather than computing relative depth per page — the same convention applies here (`/keydrop/en/skins/Upgrader.html`).

## Desired End State

Clicking either the "Upgrade all" button or a specific won item's "upgrade" link on any skins case page's win modal navigates to the real local upgrader page. For the per-item link, the won item arrives genuinely pre-staked in the upgrader's selection — not just a correct URL, but the actual item checked and ready, matching what the button visually promises. The header's existing "UPGRADER" nav link is untouched and still works exactly as it does today.

### Key Discoveries:

- No new mechanism needs to be invented — the pre-selection handoff is real and already shipped in the upgrader bundle; the fix is entirely about (a) getting the right URL in front of it and (b) fixing the one type mismatch that silently defeats its own string comparison.
- Matching by the anchor's *resolved* `.href` (not `getAttribute('href')`, not a class selector) is the robust discriminator: the browser auto-resolves relative hrefs, so the already-correct header link resolves to a path ending in `.html` under the local `en/` tree, while both broken variants resolve to either the dead host or a root-absolute path with no `.html` — cleanly distinguishable without needing a fragile class-name match (the bundle-rendered button's classes are generic Tailwind utilities with no unique identifier, per research).

## What We're NOT Doing

- Not making "Upgrade all" pre-stake multiple items — confirmed with the user: it matches the real bundle's actual behavior (no item id available to it at all), not an invented enhancement.
- Not touching the header's own "UPGRADER" nav link — it already works.
- Not adding a static `audit.js` check for this — confirmed with the user: the fix operates at the click-handler level regardless of the raw `href` value, so a static grep would be redundant; the real end-to-end browser test is the meaningful proof.
- Not patching the compiled case bundle or the 87 pages' inline scripts directly — the click-handler approach fixes the symptom centrally, the same way `wireLoserOpenButton()` already does for a different dead link, without touching minified bundle source or 87 individual files.

## Implementation Approach

One new function in `simulator.js`, `wireUpgradeLinks()`, registered alongside `wireLoserOpenButton()` in the boot sequence. One delegated click listener catches both broken link shapes by resolved-href inspection, prevents the native navigation, extracts any `?item=` param from the original href, and performs the real redirect to the correct local URL. One line changed in `handleUpgraderUserSkins()` to stringify `id`.

## Phase 1: Fix both broken upgrade links

### Overview

Add the click handler, fix the type bug, verify end-to-end in the browser.

### Changes Required:

#### 1. Delegated click handler for both broken links

**File**: `public/keydrop/simulator.js`

**Intent**: Intercept clicks on either broken upgrade link shape, before the browser's native navigation fires, and redirect to the correct local upgrader URL — carrying the item id through when the original link had one.

**Contract**: New function `wireUpgradeLinks()`, same shape as `wireLoserOpenButton()` (`simulator.js:2191-2199`): `document.addEventListener('click', function (ev) { ... }, true)`, using `ev.target.closest('a')` to find the clicked anchor. Match condition: the anchor's resolved `.href` (read via the DOM property, which the browser auto-resolves) either (a) has `hostname` `key-drop.com` or `key-drop.io` with a `pathname` containing `/skins/Upgrader`, or (b) has `pathname` exactly `/skins/Upgrader` on the local origin (the root-absolute case, no `.html`, no locale prefix). Explicitly does NOT match the header's own link, since that resolves to a `pathname` ending in `Upgrader.html`. On match: `ev.preventDefault()`, extract `item` via `new URL(anchor.href, location.href).searchParams.get('item')` (works uniformly for both matched shapes), build the target as `/keydrop/en/skins/Upgrader.html` plus `?item=<value>` when present, and navigate via `window.location.href = target`. Call `wireUpgradeLinks()` once in the `DOMContentLoaded` boot sequence (`simulator.js:2232-2242`), alongside the existing `wireLoserOpenButton()` call.

#### 2. Fix the id type mismatch

**File**: `public/keydrop/simulator.js`

**Intent**: The real upgrader bundle's `?item=` matcher does a strict `===` against a string from `URLSearchParams.get()`. `handleUpgraderUserSkins()` currently emits a bare Number, so the match always silently fails even with a correct URL.

**Contract**: `simulator.js:1533`, change `id: r.loser_id` to `id: String(r.loser_id)` — matching the `String(...)` coercion already used everywhere else `loser_id` is compared in this file (`simulator.js:1613,1622,1642-1643,1883,1912-1913`).

### Success Criteria:

#### Automated Verification:

- `npm run verify:audit` passes
- A new browser test drives a real case open on a skins page, forces a skin win, clicks the resulting per-item upgrade link, and confirms: the browser navigates to `/keydrop/en/skins/Upgrader.html` (not the dead host, not the malformed root-absolute path) with the correct `?item=` value, and the upgrader's own UI shows that item genuinely pre-selected/staked (not just present in inventory)
- A second test confirms clicking the generic "Upgrade all" button navigates to the same corrected local URL with no `item` param
- A test confirms the header's own "UPGRADER" nav link is unaffected — clicking it still navigates to the same working `../skins/Upgrader.html` path as before, not intercepted or redirected differently
- `npm run verify` (full suite) passes end to end with no regressions

#### Manual Verification:

- Open a real case in the browser, win a skin, click "Upgrade all" — confirm it lands on the real local upgrader page
- Win a skin, click its specific "upgrade" link — confirm it lands on the upgrader with that exact item visibly checked/staked, ready to use immediately

---

## Testing Strategy

### Integration Tests:

- Full case-open → win → click → land-on-upgrader-with-item-staked flow (the core scenario)
- "Upgrade all" → land on upgrader, nothing pre-staked
- Header nav link regression check

### Manual Testing Steps:

1. Open any CS:GO skins case, win an item, click "Upgrade all" — confirm real navigation to the local upgrader.
2. Open another case, win an item, click that item's own "upgrade" link — confirm it lands on the upgrader with the item pre-staked and visibly selected.
3. From any page, click the header's "UPGRADER" nav link — confirm it still works exactly as before.

## Performance Considerations

None — a single delegated click listener, same cost profile as the existing `wireLoserOpenButton()`.

## Migration Notes

None — no persistent state changes, purely navigation and one server-response field.

## References

- Related research: `context/changes/post-open-upgrader-prompt/research.md`
- Precedent for delegated click-handler dead-link fixes: `public/keydrop/simulator.js:2191-2199` (`wireLoserOpenButton`)
- Precedent for absolute mirror-rooted navigation targets: `context/changes/account-nav-icon/plan.md`
- Upgrader endpoint contract: `context/changes/upgrader/plan.md`, `context/changes/upgrader/research.md`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Fix both broken upgrade links

#### Automated

- [x] 1.1 `npm run verify:audit` passes — ca78a58
- [x] 1.2 Per-item link test: correct navigation + item genuinely pre-staked in the upgrader — ca78a58
- [x] 1.3 "Upgrade all" test: correct navigation, no item param — ca78a58
- [x] 1.4 Header "UPGRADER" nav link regression test passes unchanged — ca78a58
- [x] 1.5 `npm run verify` (full suite) passes end to end — ca78a58

#### Manual

- [x] 1.6 "Upgrade all" click lands on the real local upgrader — ca78a58
- [x] 1.7 Per-item upgrade click lands on the upgrader with that item visibly pre-staked — ca78a58
