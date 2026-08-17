# Live-Drop Ticker Implementation Plan

## Overview

Drive the live-drop ticker from local data and stub the dead websocket, so the strip across the top of every page shows plausible, moving drops instead of frozen 2021 rows. This is roadmap **S-09**, covering FR-021.

## Current State Analysis

The ticker has two data paths and one of them is dead.

Seed rows are inline in `window.__livedrop.bestDrops`, each carrying `Id`, `Profile_link`, `Bg`, `Case_image`, `Case_name`, `Data_unix`, `Percent`, and `Product_image`. Live updates come from `window.__livedropSocket`, whose `invoke` subscribes to a `drop` event on `io('https://key-drop.io:3001')` and forwards each payload as `send({ type: 'ADD_ITEMS', data })`.

That socket target appears **222 times across `en/`** and never connects. So the ticker renders its 2021 seed rows and then sits still — and because the timestamps are rendered relatively, they display as absurd values like "2,664,577 min. ago" on every page.

The same socket also carries a `stats` event driving the online-user and case-count figures bound to `.s-users`, `.s-kontrakty`, and `.s-upgrade`.

## Desired End State

The ticker populates with plausible drops drawn from real local item data, updates over time as if other players were opening cases, and shows sensible relative timestamps. No page attempts a connection to a dead host.

### Key Discoveries:

- **`__livedropSocket.invoke` is defined in page HTML, not inside the bundle.** Overriding it is a supported extension point rather than a patch against minified code — by far the lowest-risk way in.
- Its entire contract is to call `send({ type: 'ADD_ITEMS', data })`. Matching that one message shape is sufficient to drive the ticker.
- The 2635 items across 101 drop tables carry product image, rarity `color`, price, and owning case — everything a row needs.
- `uploads/skins/` holds 87 case box images matching the shape of the `Case_image` field.
- Seed `Data_unix` values are from 2021; the visible "minutes ago" absurdity is a direct consequence.
- The `stats` socket event is separate but shares the same dead connection, and the upgrader page uses it too.

## What We're NOT Doing

- Not implementing a real websocket or any server.
- Not making ticker drops interact with the player's wallet, inventory, or history — they are ambient decoration representing other players.
- Not restyling the ticker; the bundle owns rendering.
- Not modifying the 101 case pages' HTML — the override lives in `simulator.js`.

## Implementation Approach

Override `__livedropSocket` before the bundle reads it, replacing the socket subscription with a local generator that emits synthetic drops on an interval in the same `ADD_ITEMS` shape. Refresh the seed rows' timestamps so the initial render is sensible, and neutralise the `stats` subscription with plausible static figures.

Because `simulator.js` already loads before the bundles and already intercepts page globals via property definition, this needs no new machinery.

## Critical Implementation Details

**Override before the bundle reads it.** `simulator.js` is injected in `<head>` and the bundles are deferred, but `__livedropSocket` is assigned by inline page script. The override must therefore trap the assignment (as the existing `__case` interception does) rather than assume it can simply overwrite the global at `DOMContentLoaded`.

**Ticker drops must not touch player state.** They represent other players. Writing them into the inventory or history would corrupt both — and `opening-history-stats` (S-06) would then report openings the player never made.

**Emission cadence should look plausible, not frantic.** The original throttles at 100ms, which is a *ceiling* for a busy live site, not a target. A drop every few seconds reads as a real site; ten per second reads as broken.

---

## Phase 1: Local drop generator and socket stub

### Overview

Replace the dead socket with a local source of synthetic drops, and quiet the stats channel.

### Changes Required:

#### 1. `__livedropSocket` override

**File**: `public/keydrop/simulator.js`

**Intent**: Take over the ticker's live feed so it moves without a network connection.

**Contract**: Trap assignment of `window.__livedropSocket` and substitute an implementation whose `init` does nothing and whose `invoke(send)` starts a local interval emitting `send({ type: 'ADD_ITEMS', data })` with payloads matching the seed-row field shape. It returns a teardown function that stops the interval, honouring the original's contract.

#### 2. Synthetic drop source

**File**: `public/keydrop/simulator.js`

**Intent**: Generate rows that look like real drops from real items.

**Contract**: Rows are drawn from local item data, carrying a product image (localised), a case name and case image, a rarity value, and a current timestamp. Successive rows vary in item and rarity, weighted so that high-rarity drops are visibly rarer than common ones — the ticker's purpose is to convey that rare things occasionally happen. Generated rows never enter the player's inventory, wallet, or history.

#### 3. Seed timestamp refresh and stats stub

**File**: `public/keydrop/simulator.js`

**Intent**: Stop the initial render showing 2021 timestamps, and stop the stats channel hanging.

**Contract**: Seed rows in `__livedrop.bestDrops` have their `Data_unix` rewritten to recent values before the bundle reads them, spread over a plausible recent window. The `stats` subscription is satisfied with static plausible figures for the bound `.s-users`, `.s-kontrakty`, and `.s-upgrade` elements, so the upgrader page's counters populate too.

### Success Criteria:

#### Automated Verification:

- No page issues a connection attempt to `key-drop.io` on load
- The ticker contains rows on initial render, and gains rows over time without user interaction
- Rendered relative timestamps are recent — no value exceeding a plausible recent window
- Generated drops do not appear in the inventory, the wallet, or the history record
- Rarity distribution across many generated rows skews toward common items
- The stats-bound elements show non-empty values
- Product images resolve locally, or fall back to the S-05 rarity card

#### Manual Verification:

- The ticker looks and moves like the real site rather than a static strip
- Drop cadence feels plausible, not frantic
- The ticker behaves consistently on a case page, a hub page, and the upgrader page
- No console noise from failed socket connections

**Implementation Note**: Runs unattended — `npm run verify` is the gate. Report, do not pause. If a success criterion cannot be met, stop and say why rather than weakening the criterion.

---

## Testing Strategy

Verification runs through `verification-harness` (F-02). This slice also removes the largest source of network noise in the running site, which makes every other slice's browser testing cleaner — the harness's existing allowance for page-level socket failures becomes unnecessary.

### Manual Testing Steps:

1. Load a case page and watch the ticker for a minute; confirm new rows appear.
2. Check relative timestamps read sensibly.
3. Open the upgrader page; confirm the stats counters populate.
4. Open the browser network panel; confirm no attempts to `key-drop.io`.
5. Open a case yourself; confirm your win does not appear in the ticker as another player's drop, and that ticker rows have not polluted your inventory.

## Performance Considerations

The generator runs on an interval for the lifetime of the page, so it must be cheap and must not accumulate unbounded rows in memory — the bundle already caps what it renders, but the generator should not retain history of its own.

## Migration Notes

No migration; no persisted state is added or changed. Reverting restores the frozen ticker.

## References

- Related research: `context/changes/livedrop-ticker/research.md`
- Prerequisite: `context/changes/static-serve-baseline/plan.md`
- Interception pattern reused: `public/keydrop/simulator.js:112-128` (`__case` trap)
- Placeholder fallback: `context/changes/graceful-missing-art/plan.md`
- Noise this removes: `context/changes/verification-harness/plan.md` §Critical Implementation Details

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles.

### Phase 1: Local drop generator and socket stub

#### Automated

- [x] 1.1 No connection attempts to `key-drop.io` on load — ab7088b
- [x] 1.2 Ticker has rows on render and gains rows over time — ab7088b
- [x] 1.3 Relative timestamps are recent and plausible — ab7088b
- [x] 1.4 Generated drops never enter inventory, wallet, or history — ab7088b
- [x] 1.5 Rarity distribution skews toward common items — ab7088b
- [x] 1.6 Stats-bound elements show non-empty values — ab7088b
- [x] 1.7 Product images resolve locally or fall back to rarity cards — ab7088b

#### Manual

- [x] 1.8 Ticker looks and moves like the real site — ab7088b
- [x] 1.9 Drop cadence feels plausible — ab7088b
- [x] 1.10 Consistent across case, hub, and upgrader pages — ab7088b
- [x] 1.11 No console noise from failed sockets — ab7088b
