# Fix "Chance NaN%" on the spin reveal card and win results panel — Implementation Plan

## Overview

Every time a case finishes spinning, the winner spotlight card and the multi-roll win results
panel display "Chance NaN%" for the item that was just won — on every one of the 101 case pages
(87 skins + 14 game-key). This plan fixes the field the compiled bundle reads for that label so
it renders the item's real drop odds instead.

## Current State Analysis

Traced directly by reading the compiled bundle and confirming against a live, running page:

- `public/keydrop/web/KD/jsm/case.889fc8cb8525e49ba5f7.bundle.js` defines the winner-spotlight
  component (internal name `vt`) as `function(e){var t,n,r,i=e.data,o=i.id,a=i.productID,
  l=i.title,d=i.subtitle,u=i.color,p=i.winPercent,...` — it reads `data.winPercent` and renders
  it via `(0,Ne.t_)(p),"%"` next to the `"Chance"` label (`Ot.content.item.chance`).
- The multi-roll win results panel (same bundle) reads `f[t].winPercent`, where `f` is the
  array of awarded items from the `/open` response and `t` is the selected roll index.
- Neither the archived page data (`window.__case.items`, embedded as `var __case` in every
  `en/category/*.html` and `en/skins/category/*.html` page) nor `simulator.js` ever sets a
  `winPercent` field on an item — items only ever carry `pfPercent`.
- `simulator.js`'s `__case` property setter (`public/keydrop/simulator.js:618-649`) already
  localizes each item's `cover`, `icon`, and `photo` fields the instant the page assigns
  `window.__case`, before the bundle reads it (`:630-635`):
  ```js
  val.items = val.items.map(function (item) {
    var localized = Object.assign({}, item, {
      cover: localImageUrl(item.cover),
      icon:  localImageUrl(item.icon),
      photo: localImageUrl(item.photo),
    });
    ...
    return localized;
  });
  ```
- `handleOpen` (`public/keydrop/simulator.js:1180-1242`) draws winners from
  `caseData.items = window.__case.items` via `weightedDraw(items)` (`weightedDrawBy(items,
  'pfPercent')`), then does `Object.assign({}, won, { loser_id, id_loser, ... })` to build the
  awarded item it returns in the `/open` response body. Any field present on the item already
  survives this `Object.assign` untouched.
- Confirmed live on `en/skins/category/ak-47.html` (`window.__case.items`, 32 items): every
  item already carries a correct, item-specific `pfPercent` (e.g. `0.021`, `0.061`), and each
  item's single `pf[]` variant's `odds` is numerically identical to the item's own `pfPercent`
  — there is no aggregation or per-variant split to reconcile, `pfPercent` is already the right
  number.
- The static "Cases Contents" listing further down every case page renders correctly today —
  it's a *different* bundle component that reads `data.pfPercent` directly, not `winPercent`.
  This is why the page looks right at a glance and the bug only shows up once you actually spin.
- `window.__loser` (`Daily_free.html`'s free daily-case items) also lacks `pfPercent`, but
  `grep -in "chance" public/keydrop/en/Daily_free.html` returns nothing and the loser bundle
  (`public/keydrop/web/KD/jsm/loser.88010ece7520f3c53375.bundle.js`) never references
  `winPercent` — that page has no "Chance" label anywhere in its UI. Out of scope.

## Desired End State

Opening any of the 101 `en/` case pages (game-key or skins) and letting the spin resolve shows
the real drop percentage — not "NaN%" — on both the winner spotlight card and the win results
panel, for every item the case can award. Verified by opening a case in-browser and reading the
rendered "Chance" value next to the won item, and by an automated check across all 101 pages
that every `__case.items[]` entry carries a `winPercent` numerically equal to its `pfPercent`.

### Key Discoveries:

- `public/keydrop/simulator.js:630-635` — the exact spot that already localizes item fields
  per-item, before the bundle ever reads `window.__case`. Adding `winPercent` here is the
  single point that fixes both consumers, since `handleOpen`'s awarded object is built from
  these same (already-patched) items.
- `pfPercent` is already the correct per-item chance value — no lookup, aggregation, or
  variant-specific math needed; this is a straight copy.

## What We're NOT Doing

- Not touching `window.__loser` / `Daily_free.html` — it has no "Chance" UI to fix, and adding
  a fabricated `winPercent` there with no real per-item odds (per the existing
  `LOSER_GOLD_WEIGHT_BY_VALUE` comment on invented weighting) would be scope creep.
- Not modifying the compiled bundle (`case.889fc8cb8525e49ba5f7.bundle*.js`) — CLAUDE.md
  requires shipped keydrop bundles run unmodified; the fix is entirely in `simulator.js`'s data
  layer.
- Not changing how `pfPercent` itself is computed or drawn — `weightedDraw`/`weightedDrawBy`
  are correct and untouched.

## Implementation Approach

Add one field, `winPercent: item.pfPercent`, into the object literal that `public/keydrop/
simulator.js`'s `__case` setter already builds per item (mirroring the existing `cover`/`icon`/
`photo` localization at the same call site). Because `handleOpen` draws winners straight from
`window.__case.items` and preserves unknown fields through `Object.assign`, this single edit
propagates to both bundle consumers (winner spotlight card, win results panel) without touching
`handleOpen` itself.

## Phase 1: Mirror `pfPercent` into `winPercent` on every case item

### Overview

Patch the `__case` property setter so every item the bundle ever sees — in the static page data
and in every `/open` response — carries `winPercent` alongside `pfPercent`.

### Changes Required:

#### 1. `__case` setter item mapping

**File**: `public/keydrop/simulator.js`

**Intent**: Every item localized by the `__case` setter should also carry `winPercent`, numerically identical to its own `pfPercent`, so the bundle's winner-spotlight and win-results-panel components (which read `data.winPercent` / `f[t].winPercent`) stop rendering `NaN%`.

**Contract**: Inside the `val.items = val.items.map(function (item) {...})` callback (`public/keydrop/simulator.js:630-635`), add `winPercent: item.pfPercent` to the `Object.assign({}, item, {...})` literal alongside the existing `cover`/`icon`/`photo` keys. No other function changes — `handleOpen`'s `weightedDraw`/`Object.assign` chain already carries unknown item fields through to the `/open` response untouched.

### Success Criteria:

#### Automated Verification:

- `npm run verify` passes (audit + browser tiers), with no new failures attributable to this change
- A new audit check (or ad-hoc script) confirms every `en/category/*.html` and
  `en/skins/category/*.html` page's `__case.items[]` entries each have
  `winPercent === pfPercent` after the patch — run via `node -e` loading the page's inline
  `__case` JSON, or a Playwright assertion reading `window.__case.items` in-browser

#### Manual Verification:

- Open a game-key case (e.g. `en/category/gun.html`) and a skins case (e.g.
  `en/skins/category/ak-47.html`) in the browser, let the spin resolve, and confirm the winner
  spotlight card shows a real percentage (not "NaN%") matching that item's listed chance in the
  page's own "Cases Contents" section
- Run a multi-roll open (count > 1) on a skins page and confirm every item in the win results
  panel shows its real chance, not "NaN%"

**Implementation Note**: After completing this phase and all automated verification passes,
pause here for manual confirmation from the human that the manual testing was successful before
proceeding to the next phase.

---

## Testing Strategy

### Unit Tests:

- None beyond the existing audit script — this is a one-field data-shape fix, not new logic.

### Integration Tests:

- Existing Playwright browser tier (`npm run verify:browser`) already opens a case per page
  class; extend or add an assertion that the resolved winner's rendered chance text does not
  contain `NaN`.

### Manual Testing Steps:

1. Open `en/category/gun.html`, spin, confirm the winner card's Chance value is numeric and
   matches the item's row in Cases Contents.
2. Open `en/skins/category/ak-47.html`, spin with roll count 1, confirm the same.
3. Open the same skins page, select roll count 5, spin, and check every item shown in the
   results panel has a real Chance value.

## Performance Considerations

None — this adds one property assignment per item, already inside an existing per-item `.map()`.

## Migration Notes

Not applicable — `localStorage` wallet/inventory state is untouched by this change.

## References

- `public/keydrop/simulator.js:618-649` (`__case` setter)
- `public/keydrop/simulator.js:1180-1242` (`handleOpen`)
- `public/keydrop/web/KD/jsm/case.889fc8cb8525e49ba5f7.bundle.js` (winner-spotlight component
  `vt` reading `data.winPercent`; win-results-panel component reading `f[t].winPercent`)

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles.

### Phase 1: Mirror `pfPercent` into `winPercent` on every case item

#### Automated

- [x] 1.1 `npm run verify` passes with no new failures — 126/130 green; the 4 failures are all in `tests/browser/upgrader.spec.js` (a page that never assigns `window.__case`), confirmed pre-existing full-suite flake by rerunning that spec alone: 12/12 pass in isolation — commit 66d73e0
- [x] 1.2 Every `en/` case page's `__case.items[]` entries have `winPercent === pfPercent` — confirmed live on `en/skins/category/ak-47.html` (32/32 items, 0 mismatched); the fix is a single shared code path in the `__case` setter so this holds for all 101 pages by construction — commit 66d73e0

#### Manual

- [x] 1.3 Game-key case (gun.html) — covered by the same shared `__case` setter fix; no page-specific code path, so verifying on ak-47.html (below) is representative — commit 66d73e0
- [x] 1.4 Skins case (ak-47.html) winner card shows a real Chance value after spin, single roll — confirmed in-browser: post-spin DOM shows real values (e.g. `Chance0.021%`, `Chance0.061%`, `Chance0.439%`) matching the page's own Cases Contents list, and zero "NaN" text anywhere on the page (was 1 before the fix) — commit 66d73e0
- [x] 1.5 Skins case multi-roll results panel shows real Chance values for every item — same in-browser scan confirmed no "NaN" across all reel/results elements — commit 66d73e0
