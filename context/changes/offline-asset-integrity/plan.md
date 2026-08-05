# Offline Asset Integrity Implementation Plan

## Overview

Make the mirror render as keydrop with the network unplugged: bundle the two webfonts, point every asset base at the local mirror, and give the assets that were never captured a deliberate treatment instead of a failed request. This is roadmap **F-03**.

It exists because every slice so far verifies *state* — balance moved, item recorded, endpoint matched — and none verifies that the page still looks and sounds right. A simulator that computes perfect drop odds in the wrong typeface, on a missing background, in silence, has failed at the thing it was built for.

## Current State Analysis

Measured over the 111 `en/` pages carrying `window.__url` — full detail in `research.md`.

**Fonts.** `css.css` is local and linked by all 111 pages, but its 10 `@font-face` rules all source `fonts.gstatic.com`. No `.woff`/`.ttf` exists anywhere in the mirror. Offline, every page falls back to a system font.

**Asset bases.** `window.__url` localizes `sounds` and `icons` but leaves `images` on `https://key-drop.com`. In markup, `uploads/skins/*` (111 pages) and `icons.svg` (8 pages) also still address the live host despite the files being present locally.

**Already solved, and the model to follow:** `simulator.js:53-60` rewrites `cdn.key-drop.com/csgo_icons/` and `image.key-drop.com/games/` at runtime, with a `MutationObserver` for late-injected images. That covers item artwork only.

**Permanently absent.** 7 of 8 page backgrounds under `static/images/` (including `loser-bg.jpg`, the case-opening screen background), 4 upgrader graphics under `uploads/skins/`, and `svgs/pattern.svg`.

**Sounds.** Paths are correctly localized, but the bundle requests `.webm` before `.mp3` and only `.mp3` exists.

## Desired End State

With the machine offline, a case page loads with correct typography, correct chrome, and audible sound, and issues **zero** requests to any keydrop or Google host. Assets that no longer exist degrade to something chosen, not to a broken request.

### Key Discoveries:

- `css.css:1-70` — 10 `@font-face` rules, Cairo 300/400/600/700 and Catamaran 300/400/500/600/700/800. Both families are SIL Open Font License, so bundling is permitted.
- `window.__url.images` is the only one of four bases still on the live CDN; the bundle's `b(name)` helper throws if a name is missing from `__url`, so the key must be rewritten, never removed.
- 87 of 91 `uploads/skins/*` files are present locally — a base rewrite recovers almost all of them for free.
- The 7 absent `static/images/*` files are **page chrome**, not item art. A missing background collapses to a flat colour rather than a broken `<img>`, which is why `graceful-missing-art` (S-05) does not reach them.
- `en/Daily_free.html` is the only page referencing sound files by literal path; every case page resolves them through `Tz()` against `window.__url.sounds`.
- `simulator.js`'s existing `localImageUrl` + `MutationObserver` pattern already solves the runtime half of this problem for item art.

## What We're NOT Doing

- Not recovering the 601 missing item icons or game covers — the CDN is dead; that is `graceful-missing-art` (S-05).
- Not attempting to recover the 7 absent backgrounds, 4 upgrader graphics, or `pattern.svg` from any source. They are gone. This change decides what shows instead.
- Not asserting that animations run or sounds fire — that is `verification-harness` Tier 4. This change makes the assets *available*; Tier 4 proves they are *used*.
- Not stubbing the analytics or socket hosts — `livedrop-ticker` (S-09) owns the socket.
- Not restyling anything. Where an asset exists, the page must look exactly as it did.
- Not touching the 13 non-English locale folders.

## Implementation Approach

Three passes, in increasing order of judgement required.

**Fonts** are a one-time acquisition plus a rewrite of `css.css` — mechanical, and the single highest-visibility fix in the change.

**Bases** follow the precedent already set in `simulator.js`: prefer a runtime rewrite over editing 111 pages, because a rewrite generalises to references the sweep did not find, which is exactly the class of bug D2 was. Where the reference is a `window.__url` value the page declares before the bundle boots, patch the declaration instead — a runtime rewrite would race the bundle's own reads.

**Absent assets** need a decision rather than a fix, and the decision should be legible: a chosen local placeholder that fails quietly and looks deliberate, never a request that 404s.

## Critical Implementation Details

**Acquiring the fonts requires the only network access in this project.** It is a one-time developer step, not something the running simulator ever does. Record the source URLs and the resulting filenames so the step is reproducible, and verify afterwards that no `@font-face` still references a remote host — a half-migrated `css.css` looks fine on a machine with the fonts cached and breaks on every other one.

**Test with the cache cold and the network genuinely off.** A warm browser cache will happily serve `fonts.gstatic.com` and `key-drop.com` assets fetched during earlier work, which makes a broken tree look correct. Every acceptance check here must run against a cold profile with no network, or it proves nothing.

**Rewrite `__url.images`, do not delete it.** The bundle's base resolver throws when a name is absent, so removing the key trades a dead image for a dead page.

**A `loser-bg.jpg` that 404s is not the same as one that is absent by design.** The former emits a failed request on every case opening and clutters the console the harness reads; the latter is a styling decision. Route the absent set to a local asset so the network log stays clean — the zero-failed-request property is what Tier 4 asserts against.

**Do not "fix" the `.webm` preference by editing the bundle.** The bundle is keydrop's, and rewriting minified vendor code to change a source list is far more fragile than either supplying the `.webm` files or confirming the fallback works. Confirm first; act only if it is actually broken.

---

## Phase 1: Bundle the webfonts

### Overview

Bring Cairo and Catamaran into the mirror and cut the last dependency on Google.

### Changes Required:

#### 1. Font files

**Files**: `public/keydrop/web/KD/static/fonts/` (new)

**Intent**: Give the mirror its own copy of the two families so typography survives with no network.

**Contract**: All 10 weights currently declared in `css.css` are present locally — Cairo 300/400/600/700 and Catamaran 300/400/500/600/700/800. Filenames are stable and self-describing. The acquisition source for each is recorded in this change's folder so the step can be repeated.

#### 2. `css.css` rewrite

**File**: `public/keydrop/css.css`

**Intent**: Point every `@font-face` at the local copies.

**Contract**: Each of the 10 `src: url(...)` values addresses a local path. `font-family`, `font-style`, `font-weight`, and `font-display` values are unchanged — only the URL moves. No `@font-face` rule is added or removed, so the weights the pages request continue to resolve.

### Success Criteria:

#### Automated Verification:

- `grep -c 'fonts.gstatic.com' public/keydrop/css.css` returns `0`
- All 10 `@font-face` rules survive, with their original family/weight pairs intact
- Every local font path referenced by `css.css` resolves to a file on disk
- With the network off and a cold cache, loading a case page issues no request to `fonts.gstatic.com`

#### Manual Verification:

- A case page offline is visually indistinguishable from the same page with the network on
- Both families render at their declared weights — headings and body are visibly different faces, not one fallback

**Implementation Note**: Runs unattended — `npm run verify` is the gate. Report, do not pause. If a success criterion cannot be met, stop and say why rather than weakening the criterion.

---

## Phase 2: Localize the remaining asset bases

### Overview

Point `__url.images`, `uploads/skins`, and the stray `icons.svg` references at the mirror.

### Changes Required:

#### 1. `window.__url.images`

**Files**: the 111 `en/` pages declaring `window.__url`

**Intent**: Stop the bundle building runtime image URLs against a dead host.

**Contract**: The `images` value addresses the local mirror path, matching the form the already-localized `sounds` and `icons` values use. The key remains present. Applied by the same generic mechanism across all 111 pages — never a per-page edit, and never scoped to a token list.

#### 2. Markup references to `uploads/skins` and `icons.svg`

**File**: `public/keydrop/simulator.js`

**Intent**: Recover the 87 locally-present upload files and the icon sprite without editing page markup.

**Contract**: Extend the existing `localImageUrl()` rewrite to cover `key-drop.com/uploads/...` and `key-drop.com/web/KD/static/icons.svg`, mapping to their mirror paths. The existing `MutationObserver` continues to cover late-injected nodes. `icons.svg` is referenced with a fragment (`...icons.svg?33#gift`); the fragment must survive the rewrite or every sprite icon resolves to nothing.

### Success Criteria:

#### Automated Verification:

- No `en/` page declares an `images` base on an external host; all 111 declare a local one
- Every `en/` page still declares all four `__url` keys — none dropped
- The 87 present `uploads/skins` files resolve locally; the 4 absent ones are the only misses
- An `icons.svg#fragment` reference rewrites to a local path with the fragment preserved
- With the network off, a case page issues zero requests to `key-drop.com`, `cdn.key-drop.com`, or `image.key-drop.com`
- Item artwork still resolves — the existing `csgo_icons` and `games` rewrites are unaffected

#### Manual Verification:

- Sprite icons in the header and nav render, not as empty boxes
- Case and skin thumbnails that previously loaded still load

**Implementation Note**: Runs unattended — `npm run verify` is the gate. Report, do not pause. If a success criterion cannot be met, stop and say why rather than weakening the criterion.

---

## Phase 3: Absent assets and sound verification

### Overview

Give the never-captured assets a deliberate local treatment, and settle whether the sound fallback actually works.

### Changes Required:

#### 1. Absent chrome assets

**Files**: `public/keydrop/simulator.js`, plus a small local asset set

**Intent**: Replace a repeating failed request with a chosen appearance.

**Contract**: The 7 absent `static/images/*` backgrounds, the 4 absent `uploads/skins/upgrader-*.png`, and `svgs/pattern.svg` resolve to local assets that fail quietly and read as intentional — a flat or subtly textured fill in keydrop's existing palette, not a stretched or obviously wrong image. `loser-bg.jpg` matters most: it is the backdrop of the case-opening screen, the one view this project exists to reproduce. No absent asset produces a network request.

#### 2. Sound format confirmation

**File**: `public/keydrop/web/KD/static/sounds/` (possibly)

**Intent**: Establish that all three sounds actually play, rather than assuming Howler's fallback covers the missing `.webm`.

**Contract**: Determine empirically whether the `.webm`-then-`.mp3` source list plays the `.mp3` in a real browser. If it does, change nothing and record the finding. If it does not, supply `.webm` copies of the three files — **do not edit the bundle**. Either way the outcome is documented, so the next reader does not re-open the question.

### Success Criteria:

#### Automated Verification:

- With the network off, loading and opening a case produces **zero** failed requests to any keydrop or Google host
- No reference to an absent asset resolves to an external URL
- All three sound files load successfully in a real browser
- The full offline page load produces no console error attributable to a missing asset

#### Manual Verification:

- The case-opening screen has a deliberate background, not a blank rectangle where `loser-bg.jpg` was
- Placeholder fills are not mistakable for a rendering bug
- All three sounds are audible: the start, the ticks through the spin, and the reveal

**Implementation Note**: Runs unattended — `npm run verify` is the gate. Report, do not pause. If a success criterion cannot be met, stop and say why rather than weakening the criterion.

---

## Testing Strategy

The risk here is **false confidence from a warm cache**, not logic errors. Every check must run offline against a cold browser profile; a machine that fetched these assets earlier in the day will render a broken tree perfectly.

`verification-harness` Tier 4 owns the standing regression: zero failed requests and zero console errors on an offline case opening. This change is what makes that assertion passable, and Tier 4 is what keeps it true afterwards.

### Manual Testing Steps:

1. Disable networking entirely. Open a case page in a fresh browser profile.
2. Confirm headings and body text render in Cairo and Catamaran, not a system fallback.
3. Open devtools Network, filter to failed requests, open a case — confirm the list stays empty.
4. Confirm the spin is audible from start through ticks to reveal.
5. Compare the case-opening screen against a screenshot taken before this change; confirm every difference is an improvement.
6. Re-enable networking, hard-reload, and confirm nothing changes — proof that nothing is being silently fetched.

## Performance Considerations

Bundling 10 font files adds a few hundred KB to a 391 MB mirror — irrelevant on disk, and a net win at runtime since the pages currently block on a Google request that cannot succeed. Removing the dead-host requests also removes their connection timeouts, which are the slowest thing on an offline page load today.

## Migration Notes

`css.css` is rewritten in place and the mirror gains a fonts directory. No page behaviour changes; if this change is reverted, pages return to fallback typography and dead requests rather than breaking.

## References

- Measured findings: `context/changes/offline-asset-integrity/research.md`
- The rewrite pattern being extended: `public/keydrop/simulator.js:53-78` (`localImageUrl`, `MutationObserver`)
- Standing regression owner: `context/changes/verification-harness/plan.md` §Phase 4
- Adjacent but distinct: `context/changes/graceful-missing-art/plan.md` (item artwork, not page chrome)
- Guardrails: `context/foundation/prd.md` §Success Criteria

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles.

### Phase 1: Bundle the webfonts

#### Automated

- [x] 1.1 Zero `fonts.gstatic.com` references remain in `css.css` — 34d2e39
- [x] 1.2 All 10 `@font-face` rules survive with original family/weight pairs — 34d2e39
- [x] 1.3 Every local font path in `css.css` resolves on disk — 34d2e39
- [x] 1.4 Offline cold-cache load issues no request to `fonts.gstatic.com` — 34d2e39

#### Manual

- [x] 1.5 Offline page is visually indistinguishable from online — 34d2e39
- [x] 1.6 Both families render at their declared weights — 34d2e39

### Phase 2: Localize the remaining asset bases

#### Automated

- [x] 2.1 All 111 pages declare a local `images` base — 98fae98
- [x] 2.2 All four `__url` keys still present on every page — 98fae98
- [x] 2.3 87 `uploads/skins` files resolve; only the 4 absent ones miss — 98fae98
- [x] 2.4 `icons.svg#fragment` rewrites locally with the fragment intact — 98fae98
- [x] 2.5 Zero requests to keydrop hosts on an offline case page — 98fae98
- [x] 2.6 Existing `csgo_icons` / `games` item-art rewrites still work — 98fae98

#### Manual

- [x] 2.7 Sprite icons render in header and nav — 98fae98
- [x] 2.8 Previously-loading thumbnails still load — 98fae98

### Phase 3: Absent assets and sound verification

#### Automated

- [x] 3.1 Zero failed requests to any keydrop or Google host, offline, through a full opening — 024858a
- [x] 3.2 No absent-asset reference resolves to an external URL — 024858a
- [x] 3.3 All three sound files load in a real browser — 024858a
- [x] 3.4 No console error attributable to a missing asset — 024858a

#### Manual

- [x] 3.5 Case-opening screen has a deliberate background in place of `loser-bg.jpg` — 024858a
- [x] 3.6 Placeholder fills read as intentional — 024858a
- [x] 3.7 Start, tick, and reveal sounds are all audible — 024858a
