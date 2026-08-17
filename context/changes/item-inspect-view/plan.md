# Item Inspect Popup Implementation Plan

## Overview

Add a click-to-inspect popup showing an item's full details (name, price, rarity, drop chance where relevant) for two surfaces: the case-contents grid (whose item cards are currently dead links) and the inventory page (whose item cards currently have no click behavior at all). The popup reuses the site's own already-loaded modal library and real modal styling rather than inventing new chrome, and needs no new data — every item object already carries everything the popup shows.

## Current State Analysis

- **Case-contents grid items are currently broken links, not just missing a feature.** The case bundle renders each item card as a real anchor: skins get `href="/skins/product/{slug}"` (a real key-drop.com URL pattern, never scraped, 404s offline); game-key items get `href="#"` (a no-op). Confirmed via bundle inspection — no modal, no JS handler, just a dead/no-op link today.
- **Inventory item cards (`kd-account.html`, `buildCard()`, ~line 610-680) have zero click handling** beyond the Sell button — clicking the card body or image does nothing.
- **No item-detail modal exists anywhere in the archive** to adapt — confirmed by an exhaustive search of every `en/` page and every `web/KD/jsm/*.js` bundle. This is new UI, not a captured-but-broken one.
- **MicroModal is already loaded on every page** (`web/KD/static/vendor/micromodal.min.js`), and several real modals in every case page (`confirm-login-modal`, `giveaway-modal`, `kyc-modal`, `odds-range-modal`) share one skeleton: `div.modal[aria-hidden] > div.modal__overlay[data-micromodal-close] > div.modal__container[role=dialog] > (content) + button[data-micromodal-close].modal__close-btn`. The container's own CSS (`web/KD/scss/index-d8649c668b.css`) already supplies the dark box styling: background `#1f1e27`, white text, `border-radius:.75rem` — this plan's popup reuses this exact skeleton and these exact classes, not new ones.
- **Rarity colors are already defined** in `simulator.js`'s `RARITY_COLORS` (`window.__simArt.RARITY_COLORS`, ~line 462-472: red `#eb4b4b`, pink `#d32ce6`, violet `#8847ff`, gold `#e4ae39`, blue `#4b69ff`, gray `#b0c3d9`) — the exact palette the vendor bundle itself uses for item rarity, already exposed for reuse (this is the same object `kd-account.html`'s own `accentFor()` helper already draws from for its item cards' accent color).
- Every item object (case-contents `__case.items[]`, or an inventory record) already carries `fullTitle`/`title`, `price` (or `pf[].price`), `color`, and — for case-contents items only — `pfPercent` (drop chance). No new data capture is needed.

### Key Discoveries:

- Case-contents items resolve to a price via `pf[]` (skins, wear-condition-dependent) or a flat `price` (game keys) — the same duality `handleOpen`'s existing per-roll pricing logic already navigates (`simulator.js:1235-1239`); the popup's data-resolution step should mirror that exact same branch, not reinvent it.
- Inventory items are simpler — `buildCard()`'s `displayItem` already has a flat, resolved `.price`, `.title`, `.color`, `.image` (no `pf[]` branch to handle), since inventory records are stored as flattened snapshots.

## Desired End State

Clicking any item card in a case's contents grid, or any item card in the inventory page, opens a popup (styled like the site's own existing modals) showing that item's name, price in PLN, rarity-colored accent, and — for case-contents items — its drop chance. The case-contents click no longer attempts a dead navigation; the inventory click no longer does nothing.

Verified by: clicking a skins-case item and a game-key-case item in their respective contents grids, confirming the popup opens with correct data and no navigation occurs; clicking an inventory item, confirming the popup opens with correct data; confirming the Sell button still works independently (click doesn't leak through to open the popup, and the popup doesn't intercept the sell action).

## What We're NOT Doing

- **Not touching the post-open reveal panel** — confirmed out of scope with the user; that surface is rendered by the untouched case bundle and would need materially riskier interception work.
- **Not building a separate inspect subpage** — confirmed with the user: popup only.
- **Not adding wear-condition float values or StatTrak/sticker data** — the archive never captured per-item wear-condition metadata beyond the `pf[].rarity` tier (already noted elsewhere in this codebase as a permanent archive gap); the popup shows what's actually available (tier, not exact float).
- **Not changing the underlying case-opening or inventory logic** — this is purely an added read-only detail view layered on top of existing data.

## Implementation Approach

Two phases, sharing one modal component built in Phase 1: first wire the higher-value surface (case-contents grid, which fixes an actually-broken interaction), then wire the inventory page onto the same shared modal.

## Phase 1: Build the inspect modal and wire it to the case-contents grid

### Overview

Build the shared popup (markup + open/close logic, styled from the site's existing modal chrome), and intercept case-contents item clicks to open it instead of navigating.

### Changes Required:

#### 1. Inspect modal component

**File**: `public/keydrop/simulator.js`

**Intent**: A single, reusable function that injects the modal's DOM once (idempotent, matching the existing `if (document.getElementById(...)) return;` guard pattern this file already uses for `swapHeaderToLoggedIn`) and opens it populated with a given item's data. One function serves every page — no per-page markup edits, matching how every other cross-page UI addition in this project works.

**Contract**: New function (e.g. `openItemInspect(item, opts)`) that: (1) lazily creates and appends the modal DOM the first time it's called, following the `.modal > .modal__overlay > .modal__container` skeleton copied from an existing real modal (e.g. `odds-range-modal`), using the same `modal__container`/`modal__close-btn` classes so it inherits the site's real dark-theme styling with no new CSS; (2) fills in the item's title, resolved price (PLN), a rarity-colored accent (reusing `RARITY_COLORS`), and — when `opts.chance` is provided — a drop-chance percentage line; (3) calls `MicroModal.show()`/`MicroModal.close()` on the injected modal id, reusing the vendor library already loaded on every page rather than hand-rolling show/hide.

#### 2. Case-contents click interception

**File**: `public/keydrop/simulator.js`

**Intent**: Clicking a case-contents item card opens the inspect popup with that item's real data instead of attempting the dead `/skins/product/{slug}` navigation (skins) or doing nothing (game keys).

**Contract**: A delegated click listener scoped to the case-contents grid intercepts clicks on item-card anchors, calls `preventDefault()`, resolves the clicked card back to its entry in `window.__case.items` (matching DOM render order against the items array — verify this holds live, since the bundle renders items in array order with no reordering/filtering observed), resolves that item's price the same way `handleOpen`'s per-roll logic already does (`pf[]` for skins, flat `price` for game keys), and calls `openItemInspect(item, { chance: item.pfPercent })`.

### Success Criteria:

#### Automated Verification:

- [ ] `npm run verify` passes

#### Manual Verification:

- [ ] Clicking an item in a skins case's contents grid (e.g. `dream.html`) opens the popup with the correct title, price, and rarity color — no navigation attempt, no console error
- [ ] Clicking an item in a game-key case's contents grid (e.g. `brass.html`) opens the popup correctly too — confirms both item shapes (`pf[]` vs flat price) resolve correctly
- [ ] The popup's close button and clicking outside the popup both close it correctly (standard MicroModal behavior, inherited for free)
- [ ] Drop chance is shown and matches the percentage already displayed elsewhere on that same item's card in the grid

## Phase 2: Wire the inventory page onto the same modal

### Overview

Add a click handler to inventory item cards that opens the same shared popup, without breaking the existing Sell button.

### Changes Required:

#### 1. Inventory card click handler

**File**: `public/keydrop/kd-account.html` (`buildCard()`, ~line 610-680)

**Intent**: Clicking anywhere on an inventory item card (other than its Sell button) opens the inspect popup for that item.

**Contract**: Add a click listener on the card element that calls the same `openItemInspect` (exposed via `window.__simArt` or similar, matching how this file already consumes other simulator.js-exposed helpers like `art().placeholderSvg`) with `displayItem` — no `chance` option, since inventory records don't carry `pfPercent`. Guard against the click originating from the existing Sell button (`e.target.closest('[data-inv="sell-btn"]')`) so selling still works independently and doesn't also pop the inspect modal.

### Success Criteria:

#### Automated Verification:

- [ ] `npm run verify` passes

#### Manual Verification:

- [ ] Clicking an inventory item card (not the Sell button) opens the popup with the correct title, price, and rarity color, and no chance line (since inventory items don't carry that data)
- [ ] Clicking the Sell button still sells the item and does NOT open the inspect popup
- [ ] Works for both a held item and confirms no regression on already-sold/staked card states (clicking those still opens the popup with their display data, doesn't error)

## Testing Strategy

### Manual Testing Steps:

1. Open a skins case page, click an item in the contents grid, confirm the popup shows correct data and closes properly.
2. Open a game-key case page, repeat.
3. Win an item, go to the inventory page, click the item card, confirm the popup opens.
4. Click Sell on an inventory item, confirm it still sells normally and doesn't also open the popup.

## References

- Related prior work: `context/changes/inventory/plan.md` (owns `kd-account.html`'s item cards this plan adds a handler to), `context/changes/graceful-missing-art/plan.md` (owns the `RARITY_COLORS` palette this plan reuses)

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands.

### Phase 1: Build the inspect modal and wire it to the case-contents grid

#### Automated

- [x] 1.1 `npm run verify` passes — 5ea9009

#### Manual

- [x] 1.2 Skins case item click opens popup with correct data, no navigation — 5ea9009
- [x] 1.3 Game-key case item click opens popup correctly too — 5ea9009
- [x] 1.4 Close button and outside-click both close the popup — 5ea9009
- [x] 1.5 Drop chance shown matches the grid's own displayed percentage — 5ea9009

### Phase 2: Wire the inventory page onto the same modal

#### Automated

- [x] 2.1 `npm run verify` passes — 480adac

#### Manual

- [x] 2.2 Inventory item click opens popup with correct data, no chance line — 480adac
- [x] 2.3 Sell button still works and does not also open the popup — 480adac
- [x] 2.4 Sold/staked card states unaffected, no error — 480adac
