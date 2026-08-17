# Upgrader Skins-Only Catalogue Implementation Plan

## Overview

The upgrader's target catalogue (what you can upgrade a staked item INTO) is a static file generated once from the archive's case tables. Its generator walks both game-key and skins case directories with no type filter, so 158 of 2308 catalogue entries are game titles, not CS:GO skins. This plan fixes the generator and regenerates the committed static file.

## Current State Analysis

- `scripts/build-upgrade-catalogue.js:36-39` (`CASE_DIRS`) lists both `path.join(EN_DIR, 'category')` (game-key case tables) and `path.join(EN_DIR, 'skins', 'category')` (CS:GO skin case tables). Its per-item loop has a dedicated, deliberate game-key branch (comment: "Game-key item — single top-level price, no wear variants... they pass through as one entry each") — this was an intentional design choice at the time, just wrong for a skins-only feature.
- The output, `public/keydrop/web/KD/static/upgrade-catalogue.js`, is a small (6-line), committed, tracked file — not generated at request time — so this fix is: edit the generator, re-run it, commit the regenerated output.
- The stake side is unaffected and already correct: `simulator.js:1201` tags every inventory record `sellable: caseData.type === 'skin'` at award time, and `handleUpgraderUserSkins` (`simulator.js:1622-1637`) already filters on it — no game-key item can currently be staked. This plan only touches the catalogue (target) side.
- No existing test asserts "skins only" for the catalogue side — `tests/browser/upgrader.spec.js`'s helpers (`cheapestTarget`/`priciestTarget`/`targetNearPrice`) reduce over the raw, unfiltered catalogue.

### Key Discoveries:

- No `type`/`sellable`-style marker exists on catalogue entries today to filter at *response* time (`handleUpgraderCatalogue` in `simulator.js:1639-1676`) — the cleanest fix is at the *source* (excluding the game-key directory from the generator), matching how the file was originally built, rather than inventing a new runtime filter for data that shouldn't have been included in the first place.

## Desired End State

The upgrader's target catalogue contains only CS:GO skins — no game titles. Staking still works exactly as before (unaffected). Browsing, searching, and filtering the catalogue (by price, rarity, text) all operate over a skins-only set.

Verified by: regenerating the catalogue and confirming zero game-key items remain (by count and by spot-checking previously-leaked titles are gone); loading the upgrader page and confirming the catalogue only shows skin-styled cards.

## What We're NOT Doing

- **Not changing the stake side** — already correctly skins-only.
- **Not adding a runtime type filter to `handleUpgraderCatalogue`** — the fix is at the data source, not a filter layered on top of wrong data.
- **Not changing the chance formula, minMultiplier/minChance, or any settlement logic** — untouched.

## Implementation Approach

Single phase: fix the generator script, re-run it, commit the regenerated static catalogue.

## Phase 1: Exclude game-key items from the catalogue generator

### Overview

Trim `CASE_DIRS` to skins only, regenerate the committed output file.

### Changes Required:

#### 1. Generator source directories

**File**: `scripts/build-upgrade-catalogue.js`

**Intent**: The catalogue should only ever be built from CS:GO skin case tables.

**Contract**: `CASE_DIRS` (line 36-39) drops the `path.join(EN_DIR, 'category')` (game-key) entry, keeping only `path.join(EN_DIR, 'skins', 'category')`. The now-dead game-key branch in the per-item loop can stay (harmless, simply never exercised) or be removed for clarity — implementer's judgment, not load-bearing either way.

#### 2. Regenerated catalogue

**File**: `public/keydrop/web/KD/static/upgrade-catalogue.js`

**Intent**: The committed, served catalogue file must reflect the trimmed generator output.

**Contract**: Re-run `node scripts/build-upgrade-catalogue.js` (or however it's invoked — check the script's own header/usage comment) after the `CASE_DIRS` edit, and commit the regenerated file alongside the script change.

### Success Criteria:

#### Automated Verification:

- [ ] `npm run verify` passes
- [ ] Regenerated catalogue contains zero entries whose source case was a game-key page — verifiable by re-running the generator with a temporary count/diff check, or a one-off grep for a previously-confirmed-leaked title (e.g. "The Guard of the Dungeon") returning no match in the regenerated file

#### Manual Verification:

- [ ] Load the upgrader page, browse the target catalogue (default view and via search): every visible card is a CS:GO skin, no game covers/titles
- [ ] Staking and completing an upgrade still works normally (unaffected regression check)

## Testing Strategy

### Manual Testing Steps:

1. Regenerate the catalogue, confirm entry count dropped by roughly 158 (2308 → ~2150).
2. Load the upgrader page, scroll/search the target list, confirm no game titles appear.
3. Complete one full stake → target → upgrade cycle to confirm nothing else broke.

## References

- Related prior work: `context/changes/upgrader/plan.md` (built the catalogue this plan trims)

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands.

### Phase 1: Exclude game-key items from the catalogue generator

#### Automated

- [x] 1.1 `npm run verify` passes — 3b02bf8
- [x] 1.2 Regenerated catalogue has zero game-key entries — 3b02bf8

#### Manual

- [x] 1.3 Target catalogue shows only CS:GO skins, browsing and searching — 3b02bf8
- [x] 1.4 Full stake → target → upgrade cycle still works normally — 3b02bf8
