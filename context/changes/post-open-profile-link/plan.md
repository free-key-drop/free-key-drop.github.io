# Post-Open Profile Link Implementation Plan

## Overview

Fix the "profile" link in the post-open reveal panel's tip text ("You can withdraw these items in your profile,"), which currently hard-errors by navigating to a genuinely nonexistent local path. Same defect class and same fix shape as `post-open-upgrader-prompt`: a real, plain anchor navigation, invisible to `simulator.js`'s fetch/XHR/`$.ajaxPrefilter`-only interception.

## Current State Analysis

- Present on all 101 case pages (both the 87 skins pages and the 14 game-key pages — confirmed via `grep -rl "panel/profil?p=my_winner" public/keydrop/en/category public/keydrop/en/skins/category`), unlike the upgrade links which were skin-only.
- Rendered as a real, styled, clickable anchor: `<a class="text-red underline hover:text-white transition-colors duration-200" href="/panel/profil?p=my_winner">profile</a>` — confirmed live in the browser, not dead/unreachable code (unlike the per-item upgrade link from the prior change).
- Clicking it navigates to `http://localhost:3000/panel/profil?p=my_winner` — confirmed live to hard-error (no `panel/` directory exists anywhere in this mirror).
- Source varies by page type but the resolved destination is identical either way: skins pages carry the route hardcoded directly in a `tip:` translation string (e.g. `public/keydrop/en/skins/category/ak-47.html`); the 14 game-key pages additionally carry the same route in a separate `inventoryUrl` config field (e.g. `public/keydrop/en/category/brass.html:960`) passed into the bundle. The click-handler approach matches by *resolved href*, not by source, so this distinction doesn't matter for the fix — whatever anchor either path produces ends up pointing at the same dead route and gets caught the same way.
- `/keydrop/kd-account.html` already exists as the real local equivalent (built in `my-account-page`) — this is exactly where the link should go instead.
- `wireLoserOpenButton()` (`simulator.js`) and `wireUpgradeLinks()` (added in `post-open-upgrader-prompt`) are the two existing precedents for this exact defect class: a delegated `document.addEventListener('click', ..., true)` handler using `ev.target.closest('a')`, matching on the anchor's resolved `.href`, `ev.preventDefault()`, then a real redirect.

## Desired End State

Clicking "profile" in the post-open reveal panel's tip text, on any of the 101 case pages, navigates to the real local `/keydrop/kd-account.html` instead of hard-erroring.

### Key Discoveries:

- Matching by resolved `.href` (not source) makes this fix robust to the two different ways pages construct the dead URL (hardcoded string vs. `inventoryUrl` config field) — one matcher condition catches both without needing to patch either source.

## What We're NOT Doing

- Not rewording the "withdraw" copy in the tip text — confirmed with the user: only the link's destination is fixed, matching how this project has left similarly-imprecise real-site copy alone elsewhere (e.g. "Upgrade all"'s label, whose real behavior is narrower than it sounds).
- Not merging this into `wireUpgradeLinks()` — confirmed with the user: a separate small function, matching the existing one-function-per-defect-class convention (`wireLoserOpenButton()`, `wireUpgradeLinks()`).
- Not patching the 101 individual pages' `tip`/`inventoryUrl` source strings directly — the click-handler approach fixes the symptom centrally, same as the prior two dead-link fixes.

## Implementation Approach

One new function in `simulator.js`, `wireProfileLink()`, structurally identical to `wireUpgradeLinks()`: a delegated click listener matching anchors whose resolved `.href` has `pathname` `/panel/profil` (regardless of query string), redirecting to `/keydrop/kd-account.html`.

## Phase 1: Fix the dead profile link

### Overview

Add the click handler, verify end-to-end in the browser across both page types.

### Changes Required:

#### 1. Delegated click handler for the profile link

**File**: `public/keydrop/simulator.js`

**Intent**: Intercept clicks on the dead profile link before native navigation fires, and redirect to the real local account page.

**Contract**: New function `wireProfileLink()`, same shape as `wireUpgradeLinks()`: `document.addEventListener('click', function (ev) { ... }, true)`, using `ev.target.closest('a')`. Match condition: the anchor's resolved `.href`, parsed via `new URL(...)`, has `pathname` exactly `/panel/profil` (on any origin — this route never existed locally under any host, so no origin check is needed, unlike the upgrader fix which had to exclude an already-working local link). On match: `ev.preventDefault()`, navigate via `window.location.href = '/keydrop/kd-account.html'`. Call `wireProfileLink()` once in the `DOMContentLoaded` boot sequence, alongside the existing `wireLoserOpenButton()` and `wireUpgradeLinks()` calls.

### Success Criteria:

#### Automated Verification:

- `npm run verify:audit` passes
- A new browser test drives a real case open on a skins page, waits for the reveal panel, clicks the "profile" link, and confirms navigation to `/keydrop/kd-account.html`
- A second test confirms the same on a game-key page (covers the `inventoryUrl`-config-field source path, not just the hardcoded-string one)
- `npm run verify` (full suite) passes end to end with no regressions

#### Manual Verification:

- Open a real case, click "profile" in the tip text, confirm it lands on the real My Account page instead of hard-erroring

---

## Testing Strategy

### Integration Tests:

- Real case-open → reveal → click "profile" → land on `/keydrop/kd-account.html`, on both a skins page and a game-key page

### Manual Testing Steps:

1. Open any case (skins or game-key), let it settle, click "profile" in the tip text below the result — confirm it lands on the real local My Account page.

## Performance Considerations

None — a single delegated click listener, same cost profile as the existing two.

## Migration Notes

None.

## References

- Related change: `context/changes/post-open-upgrader-prompt/plan.md` (identical defect class and fix shape)
- Precedent: `public/keydrop/simulator.js`, `wireLoserOpenButton()`, `wireUpgradeLinks()`
- Real local target: `public/keydrop/kd-account.html` (`context/changes/my-account-page/plan.md`)

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Fix the dead profile link

#### Automated

- [x] 1.1 `npm run verify:audit` passes — 0c57b12
- [x] 1.2 Skins-page test: profile link click lands on `/keydrop/kd-account.html` — 0c57b12
- [x] 1.3 Game-key-page test: profile link click lands on `/keydrop/kd-account.html` — 0c57b12
- [x] 1.4 `npm run verify` (full suite) passes end to end — 0c57b12

#### Manual

- [x] 1.5 Real case open, "profile" click lands on My Account instead of hard-erroring — 0c57b12
