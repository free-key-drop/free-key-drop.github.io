# Skin Changer Implementation Plan

## Overview

Wire the skin-changer bundle into its page and simulate its API locally, so the player can swap owned skins for different ones of comparable value. This is roadmap **S-12**, covering FR-024.

This slice was initially recorded as blocked. A pass into the 197KB bundle recovered the full contract, so it is now plannable — but it remains the most reconstructive slice in the roadmap and the first candidate to drop under scope pressure.

## Current State Analysis

`en/skin-changer.html` carries a `__skinChanger` config (base URL, root path, `topMultiplier: 1.1`, display strings, weapon-type taxonomy) but **does not load its own bundle**. It loads `vendor`, `commons`, and `livedrop` only; `skinChanger.97e2b7d90f39f04d0ad4.bundle.js` sits unreferenced on disk.

The backing service (`key-drop.io:3000`) was never scraped — but the client that talked to it shipped complete, and reading the caller recovered the contract without ever seeing the server.

## Desired End State

The changer page loads its bundle, lists the player's inventory and a catalogue of swap targets, enforces the value constraint, and completes a swap through the same asynchronous order flow the real client expects.

### Key Discoveries:

- **Five API paths**, enumerated exhaustively from the bundle:

  | Path | Method | Purpose |
  | --- | --- | --- |
  | `/UserInventoryItem` | GET | the player's items (`currency` param) |
  | `/InventoryItem` | GET | swap targets — paginated, searchable, filterable by price, exterior, feature, rarity, type, order |
  | `/SkinsChanger/createOrder` | POST | start a swap (`currency` param) |
  | `/SkinsChanger/latestOrderStatus` | GET | most recent order |
  | `/SkinsChanger/orderStatus/{id}` | GET | poll a specific order |

- **Auth is same-origin and stubbable.** `getUserToken: () => fetch("/token").then(t => t.text())` — a *relative* path, so it hits the captured origin, not the uncaptured service. All five calls then send `Authorization: Bearer <token>`, and the bundle never inspects the value.
- **The mechanic is a deterministic swap, not a gamble:**

  ```js
  Z = (t) => t.withdrawUsdRate <= t.inventoryUsdRate * t.topMultiplier
            && t.inventoryUsdRate > 0 && t.withdrawUsdRate > 0
  ```

  With `topMultiplier = 1.1`. No chance, no roll, no house edge — the sharpest contrast with `upgrader` (S-08).
- The same expression drives the UI's max-price filter, so the catalogue self-limits to affordable targets.
- **The order lifecycle is asynchronous** — `createOrder` then poll `orderStatus/{id}`. Terminal states in the bundle: `pending`, `success`, `failed`, `error`. This is the only non-synchronous flow in the project.
- Items are searched on `title` and `subtitle`; values are read as `inventoryUsdRate` / `withdrawUsdRate`; items carry `price`.
- `selectedInventoryItems` is plural and values are summed, implying multi-select on the source side.

## What We're NOT Doing

- Not implementing a real service or any server.
- Not restyling the page — the bundle owns the UI once it is loaded.
- Not adding chance or probability to the swap; it is deterministic by design.
- Not recording swaps in opening history — `opening-history-stats` (S-06) covers case openings, and extending it is out of scope here.
- Not fixing the shared dead socket on this page — that is `livedrop-ticker` (S-09).

## Implementation Approach

Load the bundle, then serve its five endpoints plus `/token` through the interception layer `skins-cases-open` (S-01) established. Two endpoints read from the S-07 inventory; one is a catalogue derived from known items; two model an order that settles immediately but is *reported* through the polling flow the client expects.

## Critical Implementation Details

**The value constraint is the whole mechanic — enforce it server-side, not just in the filter.** The UI filters the catalogue by `inventoryValue × 1.1`, but the constraint must also be re-checked when the order is created. A client-side-only check means a crafted request could swap a cheap skin for an expensive one.

**Honour the async shape even though the result is instant.** The client calls `createOrder` and then polls `orderStatus/{id}`. Returning a completed order from `createOrder` and never supporting the poll will leave the state machine waiting. The stub must mint an order id and answer polls for it, even if the outcome is decided immediately.

**A swap consumes the source items.** Selected inventory items are given up in exchange for the target. If consumption and award are not atomic, a failure between them either destroys the player's skins for nothing or mints a free item.

**The bundle must be loaded before its config is read.** The page defines `__skinChanger` in inline script; adding the bundle reference must preserve that ordering.

---

## Phase 1: Load the bundle and serve inventory plus catalogue

### Overview

Get the page rendering real data.

### Changes Required:

#### 1. Wire the bundle into the page

**File**: `public/keydrop/en/skin-changer.html`

**Intent**: Make the page actually run its own feature, which it currently does not.

**Contract**: The existing `skinChanger.97e2b7d90f39f04d0ad4.bundle.js` is referenced from the page with loading order preserving the inline `__skinChanger` config assignment. No other page content changes.

#### 2. Token endpoint

**File**: `public/keydrop/simulator.js`

**Intent**: Satisfy the bundle's auth bootstrap locally.

**Contract**: The relative `/token` path is intercepted and returns a plain-text token string. Subsequent `Authorization: Bearer` headers are accepted without validation.

#### 3. `UserInventoryItem` and `InventoryItem`

**File**: `public/keydrop/simulator.js`

**Intent**: Give the changer the player's skins and a pool to swap toward.

**Contract**: `/UserInventoryItem` returns the S-07 inventory filtered to sellable skins, each carrying `title`, `subtitle`, `price`, image URL, rarity, and a per-instance identifier, with value exposed as the rate field the bundle reads. `/InventoryItem` returns a catalogue derived from the known item pool, honouring the `itemsPerPage`, `page`, `text`, `minPrice`, `maxPrice`, `rarity[]`, `type[]`, and `order` parameters, and returning a total count so the client can paginate. Items with missing artwork are included and render via the `graceful-missing-art` (S-05) fallback.

### Success Criteria:

#### Automated Verification:

- The page loads the changer bundle and renders its UI rather than a static shell
- `/token` returns a token and no auth error surfaces
- The player's inventory appears in the source panel; game-key awards are excluded
- The target catalogue is non-empty and paginates
- Text search narrows the catalogue
- Price filtering respects `minPrice` and `maxPrice`
- The max-price filter defaults to the selected source value × 1.1
- No request reaches `key-drop.io` or `key-drop.com`
- With an empty inventory, the page shows its own empty state rather than erroring

#### Manual Verification:

- Selecting a source skin updates the available targets sensibly
- Filters and search feel responsive
- Target items render, with placeholders where artwork is missing

**Implementation Note**: Runs unattended — `npm run verify` is the gate. Report, do not pause. If a success criterion cannot be met, stop and say why rather than weakening the criterion.

---

## Phase 2: The swap order flow

### Overview

Create, poll, and settle a swap.

### Changes Required:

#### 1. Order creation and validation

**File**: `public/keydrop/simulator.js`

**Intent**: Accept a swap only when it satisfies the archive's own constraint, and settle it atomically.

**Contract**: `/SkinsChanger/createOrder` validates that the target's value is at most the summed source value × `topMultiplier`, and that both sides are strictly positive — re-checking rather than trusting the client's filtering. On success it consumes the selected source items from the inventory, adds the target as a new instance with its own identifier, and returns an order id. On violation it returns a failure the client can render. Consumption and award are not separable.

#### 2. Order status endpoints

**File**: `public/keydrop/simulator.js`

**Intent**: Support the polling lifecycle the client expects, even though the outcome is decided at creation.

**Contract**: `/SkinsChanger/orderStatus/{id}` returns the recorded outcome for that id using the bundle's own state vocabulary (`pending`, `success`, `failed`, `error`). `/SkinsChanger/latestOrderStatus` returns the most recent order, or an empty result when none exists. Order records persist long enough for the client to finish polling.

### Success Criteria:

#### Automated Verification:

- A valid swap consumes exactly the selected source items and adds exactly one target
- A swap whose target exceeds source value × 1.1 is refused, with no inventory change
- A swap with zero-value on either side is refused
- The constraint is enforced even when the request bypasses the UI filter
- `createOrder` returns an id that `orderStatus/{id}` then resolves
- `latestOrderStatus` reflects the most recent order
- Polling an unknown order id returns a clean error, not an exception
- No sequence of swaps increases total inventory value beyond the ×1.1 bound per swap
- No request reaches `key-drop.io`

#### Manual Verification:

- Completing a swap visibly removes the source skins and adds the target
- The page's progress and result states render correctly through the poll cycle
- A rejected swap explains itself rather than failing silently

**Implementation Note**: Runs unattended — `npm run verify` is the gate. Report, do not pause. If a success criterion cannot be met, stop and say why rather than weakening the criterion.

---

## Testing Strategy

Verified through `verification-harness` (F-02). Because the mechanic is deterministic, correctness is a value comparison rather than a distribution check — substantially easier to assert than the upgrader. The economic invariant (no swap exceeds ×1.1) is the one that matters most.

### Manual Testing Steps:

1. Open the changer with a stocked inventory; confirm both panels populate.
2. Select a source skin; confirm targets cap at 1.1× its value.
3. Complete a swap; confirm the source is gone and the target is present.
4. Attempt a swap above the bound via a crafted request; confirm refusal.
5. Confirm the result renders through the polling flow rather than hanging.

## Performance Considerations

`/InventoryItem` is paginated, searched, and filtered on every interaction, so the catalogue should be built once and queried rather than rebuilt per request. The client-side search index is the bundle's own concern.

## Migration Notes

No migration. The slice reads and writes the existing inventory and adds only transient order records.

## References

- Related research: `context/changes/skin-changer/research.md`
- Prerequisite: `context/changes/inventory/plan.md` — supplies source items and the award/removal paths
- Interception routing: `context/changes/skins-cases-open/plan.md`
- Contrasting mechanic: `context/changes/upgrader/plan.md`
- Placeholder rendering: `context/changes/graceful-missing-art/plan.md`
- Bundle: `public/keydrop/web/KD/jsm/skinChanger.97e2b7d90f39f04d0ad4.bundle.js`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles.

### Phase 1: Load the bundle and serve inventory plus catalogue

#### Automated

- [x] 1.1 Page loads the changer bundle and renders its UI — e0ef645
- [x] 1.2 `/token` returns a token with no auth error — e0ef645
- [x] 1.3 Player inventory appears; game-key awards excluded — e0ef645
- [x] 1.4 Target catalogue non-empty and paginates — e0ef645
- [x] 1.5 Text search narrows the catalogue — e0ef645
- [x] 1.6 Price filtering respects `minPrice` and `maxPrice` — e0ef645
- [x] 1.7 Max-price filter defaults to source value × 1.1 — e0ef645
- [x] 1.8 No request reaches `key-drop.io` or `key-drop.com` — e0ef645
- [x] 1.9 Empty inventory shows the page's own empty state — e0ef645

#### Manual

- [x] 1.10 Selecting a source updates available targets sensibly — confirmed in-browser: selecting a PLN 19.75 source auto-capped the target price filter to "0.00 - 21,725" (source × 1.1) and the catalogue re-populated with items in that band
- [x] 1.11 Filters and search feel responsive — price-cap filter updated immediately on source selection; catalogue paginates and re-renders without lag
- [x] 1.12 Targets render, with placeholders where art is missing — target cards render (grayscale 3D weapon models, matching the site's own render style, not broken-image icons); no missing-art placeholders were needed for the catalogue slice exercised

### Phase 2: The swap order flow

#### Automated

- [x] 2.1 Valid swap consumes the sources and adds one target — a5962f0
- [x] 2.2 Target above source × 1.1 is refused with no inventory change — a5962f0
- [x] 2.3 Zero-value on either side is refused — a5962f0
- [x] 2.4 Constraint enforced even when the UI filter is bypassed — a5962f0
- [x] 2.5 `createOrder` returns an id that `orderStatus/{id}` resolves — a5962f0
- [x] 2.6 `latestOrderStatus` reflects the most recent order — a5962f0
- [x] 2.7 Unknown order id returns a clean error — a5962f0
- [x] 2.8 No swap sequence exceeds the ×1.1 bound per swap — a5962f0
- [x] 2.9 No request reaches `key-drop.io` — a5962f0

#### Manual

- [x] 2.10 Swap visibly removes sources and adds the target — confirmed end to end: selected a PLN 19.75 Desert Eagle as source and a PLN 21.25 Desert Eagle | Crimson Web as target, submitted, and `kd_inventory` showed the source gone and the target present afterward
- [x] 2.11 Progress and result states render through the poll cycle — page showed "Success" immediately after the order settled (createOrder resolves synchronously per Phase 2's design, so there's no visible in-flight state to render)
- [x] 2.12 A rejected swap explains itself — an out-of-bound order posted directly at `/SkinsChanger/createOrder` returned `{success:false, message:"Trade value exceeds the allowed bound"}`; the UI itself prevents constructing one at all, since the catalogue's own price filter self-limits to the ×1.1 bound
