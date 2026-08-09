# Upgrader Empty-Slot Icon Implementation Plan

## Overview

The upgrader's "Choose your item" / "Choose item" empty slots (before anything is staked or a target is picked) show a generic person-silhouette icon — the same graceful-missing-art placeholder used generically for any missing item photo, never tailored to this specific "pick an item" context. This plan swaps that one SVG for an "add an item" glyph (a card outline with a plus sign) that fits the empty-selection-slot context it's actually shown in.

## Current State Analysis

- The upgrader bundle renders `<img src="item-placeholder.png">` in both empty slots (`upgrader.*.bundle.js`, two call sites gated on `selection.userSkins.length === 0` and `selection.upgradeSkins.length === 0`).
- `item-placeholder.png` itself (`public/keydrop/web/KD/static/images/item-placeholder.png`, 488 bytes, 200×150) is a stub — it's registered in `simulator.js`'s `ABSENT_ASSET_PLACEHOLDERS` map (`simulator.js:339`) and gets rewritten by `patchImgElement` (`simulator.js:520-529`) to the local SVG at `public/keydrop/web/KD/static/images/placeholders/item-placeholder.svg` before the browser ever requests the stub.
- That SVG (a circle + curved line, reading as a person's head and shoulders) was added generically during `graceful-missing-art` (S-05) — its own code comment says it was "added defensively via the same mapping, same treatment... not empirically verified in-browser," i.e. nobody checked how a generic "no photo" avatar reads specifically in an item-picker empty state.
- Confirmed via a full sweep of every bundle under `web/KD/jsm/`: `item-placeholder.png` is referenced only by the upgrader bundle — this asset and its placeholder SVG are upgrader-specific, so editing the SVG carries no risk to any other page.
- **Scope, confirmed with the user**: swap the icon for a card-outline-plus-plus-sign "add item" glyph, not a blur.

### Key Discoveries:

- This is a pure static-asset swap — no `simulator.js` logic changes (the existing `ABSENT_ASSET_PLACEHOLDERS` mapping already points at the right file; only that file's content changes).

## Desired End State

Both upgrader empty-item slots show a card-outline-with-plus-sign glyph instead of a person silhouette, using the same dark background and muted-gray line color the rest of the page's placeholder art already uses (visual consistency, not a redesign).

Verified by: loading the upgrader page fresh (both slots empty) and confirming the new glyph renders in both, then staking an item and confirming the target slot alone still shows the new glyph until a target is picked.

## What We're NOT Doing

- **Not touching `upgrader-center-bg.png`** — confirmed to be an unrelated, already-fine abstract gradient background, not the source of the complaint.
- **Not touching any other `ABSENT_ASSET_PLACEHOLDERS` entry** — this SVG is upgrader-specific; the fix is scoped to this one file.
- **Not adding a blur effect** — confirmed with the user; the chosen direction is a redesigned icon, not a blur.

## Implementation Approach

Single phase, single SVG file edit.

## Phase 1: Redesign the empty-slot placeholder SVG

### Overview

Replace the person-silhouette SVG content with a card-outline-plus-sign glyph, keeping the same file path, viewBox, and dark background so nothing else about the layout changes.

### Changes Required:

#### 1. Placeholder SVG content

**File**: `public/keydrop/web/KD/static/images/placeholders/item-placeholder.svg`

**Intent**: Replace the person icon with an "add an item here" glyph appropriate to an empty item-selection slot.

**Contract**: Same `200×150` viewBox and dark `#19181E` background rect as today (so sizing/positioning in the page is unaffected). Replace the circle+shoulders path with a centered, rounded-rect card outline (dashed or solid stroke, same muted gray `#4b4a5c` the rest of the page's placeholder line art already uses) and a centered plus sign in the same stroke color/weight.

### Success Criteria:

#### Automated Verification:

- [ ] `npm run verify` passes

#### Manual Verification:

- [ ] Load the upgrader page fresh (no stake, no target selected): both empty slots show the new card+plus glyph, not the old person silhouette
- [ ] Stake an item (left slot now shows the real item): the right "Choose item" slot still correctly shows the new glyph until a target is picked
- [ ] Pick a target: both slots now show real item art, glyph no longer visible (unaffected — confirms the swap didn't break the populated state)

## Testing Strategy

### Manual Testing Steps:

1. Load the upgrader page fresh, confirm both empty slots show the new icon.
2. Stake an item, confirm the left slot shows the real item and the right slot still shows the new icon.
3. Pick a target, confirm both slots show real item art.

## References

- Related prior work: `context/changes/graceful-missing-art/plan.md` (owns the placeholder SVG mapping this plan edits one entry of)

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands.

### Phase 1: Redesign the empty-slot placeholder SVG

#### Automated

- [x] 1.1 `npm run verify` passes — 6c003ad

#### Manual

- [x] 1.2 Fresh page load: both empty slots show the new glyph — 6c003ad
- [x] 1.3 One item staked: target slot still shows the new glyph correctly — 6c003ad
- [x] 1.4 Both slots filled: real item art displays normally, unaffected — 6c003ad
