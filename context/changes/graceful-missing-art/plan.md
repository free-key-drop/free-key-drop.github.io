# Graceful Missing Artwork Implementation Plan

## Overview

Replace broken and mislabelled image fallbacks with styled cards carrying the item's real name and rarity colour. This is roadmap **S-05**, and it enforces the PRD guardrail that no case may "show a broken state". With 96% of game-key covers missing and the origin CDN dead, the placeholder *is* the visual experience for an entire case category — this is load-bearing, not polish.

## Current State Analysis

A fallback already exists but is miscalibrated.

`placeholderSvg(title)` (lines 64-69) emits a fixed SVG: navy `#132340` background, gold `#f0c040` title text, and a hardcoded second line reading **"Game Key"** — rendered for CS:GO skins too, which are the majority of the archive. It accepts only a title string, so rarity, price, and platform are all discarded.

The error handler that calls it (lines 76-85) sources the title from `img.alt` or a `[data-title]` ancestor, falling back to an empty string. A missing skin icon therefore renders as an untitled navy card mislabelled "Game Key".

Measured gap (unique assets):

| Asset class                       | Referenced | Present | Missing | Coverage |
| --------------------------------- | ---------- | ------- | ------- | -------- |
| `csgo_icons/` (CS:GO skins)       | 785        | 589     | 196     | 75%      |
| `images/games/` (game-key covers) | 158        | 6       | 152     | **4%**   |

Origin CDN verified dead on 2026-08-04: `cdn.key-drop.com` → 403, `image.key-drop.com` → connection failed. Recovery is impossible; this fallback is the permanent answer.

## Desired End State

Any item whose artwork is missing renders as a card showing its real name and its rarity colour, so a reveal remains meaningful and legible. Nothing renders as a blank or broken image.

### Key Discoveries:

- `simulator.js:64-69` — the "Game Key" literal and fixed palette; the renderer is fine, it is simply called without the data it needs.
- `simulator.js:112-128` — the `__case` setter already holds each full item (title, colour, price, platform) *and* computes the localised URL the `<img>` will request. Both halves of the problem meet here.
- `items[].color` is a closed set of six values across all 101 pages: `red` (717), `pink` (584), `violet` (570), `gold` (471), `blue` (280), `gray` (13). These are keydrop's rarity bands.
- `simulator.js:92-109` — a `MutationObserver` watches `childList`, `subtree`, and `src` changes, because the bundle injects reel items after load. Any fix must cover observer-caught images, not just those present at `DOMContentLoaded`.
- `simulator.js:81` — the existing `if (!/^data:/.test(cur))` guard prevents a failing placeholder from retriggering itself. It must be preserved.

## What We're NOT Doing

- Not attempting to recover artwork from the origin CDN or any alternate source — parked by decision; the CDN is verifiably dead.
- Not restyling pages, the spinner, or any keydrop component.
- Not changing drop logic, wallet behaviour, or interception.
- Not generating placeholder image files on disk — the fallback stays inline.
- Not touching non-English locale folders.

## Implementation Approach

Close the data gap rather than rewrite the renderer. At `__case` assignment time the simulator already computes each item's localised URL; recording a URL-to-item map there gives the error handler everything it needs when an image fails. The renderer then draws a rarity-coloured card with the real title.

Because the missing-art rate differs wildly by case type (75% vs 4% coverage), the fallback must look deliberate at high density — a wall of these cards is the normal state on a game-key page, not an exception.

## Critical Implementation Details

**The lookup key must be the localised URL, not the original CDN URL.** By the time an `<img>` errors, its `src` has already been rewritten by `localImageUrl()`. Keying the map on the pre-rewrite URL will never match.

**Preserve the `data:` guard.** Without it, a placeholder that itself fails to parse re-enters the error handler and loops.

**Rarity colours are a closed set of six**, but the renderer must still degrade sensibly for an item with a missing or unexpected `color` — a neutral card, never a crash or an empty fill.

---

## Phase 1: Rarity-aware placeholders

### Overview

Make item data available to the image error handler and render a card that reflects the real item.

### Changes Required:

#### 1. Item lookup by localised URL

**File**: `public/keydrop/simulator.js`

**Intent**: Record the mapping from each item's localised image URL to its item data, so a failing image can be resolved back to what it was meant to show.

**Contract**: Built inside the existing `__case` setter (lines 112-128) at the same point `cover`/`icon`/`photo` are rewritten, keyed by the **post-rewrite** URL. Handles multiple items sharing an image, and does not assume `__case` is assigned only once.

#### 2. Rarity-aware placeholder renderer

**File**: `public/keydrop/simulator.js`

**Intent**: Replace the fixed "Game Key" card with one carrying the item's real name and rarity colour.

**Contract**: `placeholderSvg` takes item data rather than a bare title string. It renders the item's title and a rarity treatment derived from `color`, covering the six known values (`red`, `pink`, `violet`, `gold`, `blue`, `gray`) and degrading to a neutral card when `color` is absent or unrecognised. Title text is escaped as it is today. Output remains an inline data URI — no files on disk, no network requests.

#### 3. Error-handler wiring

**File**: `public/keydrop/simulator.js`

**Intent**: Resolve the failing image to its item before rendering the fallback.

**Contract**: The `error` listener in `patchImgElement` looks the element's current `src` up in the map and passes the resolved item to the renderer, falling back to today's `alt`/`[data-title]` title sourcing when no item matches (non-item images such as banners). The existing `data:` re-entry guard is preserved, and the path must work for images injected later and caught by the `MutationObserver`.

### Success Criteria:

#### Automated Verification:

- An item with a known-missing icon renders a placeholder containing its real title
- The placeholder for a `red` item differs from the placeholder for a `gold` item
- No placeholder anywhere contains the string "Game Key" for a CS:GO skin item
- An item with an absent or unrecognised `color` renders a neutral card without throwing
- A non-item image failure still produces a placeholder (no uncaught error)
- Placeholders are inline data URIs — no network request is issued for a fallback
- No infinite error loop: a failing placeholder does not re-enter the handler
- Images injected after load (spinner reel items) receive placeholders

#### Manual Verification:

- A game-key case page, where nearly all covers are missing, reads as a deliberate design rather than a broken page
- Rarity colours are distinguishable at reel size and match the item's band
- Item names are legible and not clipped at the sizes actually used
- Opening a case and winning an item with missing art still produces a meaningful reveal

**Implementation Note**: Runs unattended — `npm run verify` is the gate. Report, do not pause. If a success criterion cannot be met, stop and say why rather than weakening the criterion.

---

## Testing Strategy

Correctness here is mostly visual, so the automated criteria target the mechanics that can silently regress — the lookup resolving, the loop guard holding, and observer-injected images being covered — while the manual criteria carry the aesthetic judgement.

### Manual Testing Steps:

1. Open a game-key case (`en/category/hero.html`) — confirm the reel reads as intentional, not broken.
2. Open a CS:GO case (`en/skins/category/ak-47.html`) — confirm mixed real art and placeholders sit together acceptably.
3. Open a case and win an item with missing art — confirm the reveal is meaningful.
4. Compare a `gold` and a `blue` item placeholder side by side.

## Performance Considerations

Placeholders are generated on demand as inline data URIs, so a page dense with missing art produces many small string builds. Generation must stay cheap enough not to affect spin smoothness — the PRD requires no perceptible lag versus the real site. The URL-to-item map is built once per `__case` assignment.

## Migration Notes

No migration. The change is confined to `simulator.js` and alters only what is drawn when an image fails; pages with complete artwork are unaffected.

## References

- Related research: `context/changes/graceful-missing-art/research.md`
- Prerequisite: `context/changes/static-serve-baseline/plan.md`
- Measured coverage and CDN status: `context/foundation/archive-recon.md` §Assets
- Guardrail: `context/foundation/prd.md` §Success Criteria ("no case silently fails or shows a broken state")
- The assumption that failed: `context/changes/simulator-skins-nav/plan.md` §What We're NOT Doing

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles.

### Phase 1: Rarity-aware placeholders

#### Automated

- [x] 1.1 Missing-icon item renders a placeholder with its real title — e553276
- [x] 1.2 `red` and `gold` items render visibly different placeholders — e553276
- [x] 1.3 No CS:GO skin placeholder contains "Game Key" — e553276
- [x] 1.4 Absent or unrecognised `color` renders a neutral card without throwing — e553276
- [x] 1.5 Non-item image failures still produce a placeholder — e553276
- [x] 1.6 Placeholders issue no network requests — e553276
- [x] 1.7 No error loop on a failing placeholder — e553276
- [x] 1.8 Observer-injected reel images receive placeholders — e553276

#### Manual

- [x] 1.9 Game-key page reads as deliberate, not broken — e553276
- [x] 1.10 Rarity colours distinguishable at reel size — e553276
- [x] 1.11 Item names legible and not clipped — e553276
- [x] 1.12 Winning an item with missing art still gives a meaningful reveal — e553276
