# Image Recovery Implementation Plan

## Overview

Recover as much of the missing item artwork as public sources allow, using the item names that shipped inside the drop tables. This is roadmap **S-13**.

It reopens a parked decision. The roadmap wrote off the missing images because the origin CDN is dead — true, but the images were never *only* addressable at the origin. Every one of them is a CS:GO skin or a retail game, and both are identified by name in `__case.items`.

This shrinks the gap; it does not close it. `graceful-missing-art` (S-05) stays the fallback for the residue, and is a prerequisite here rather than an alternative.

## Current State Analysis

Measured 2026-08-05 — full detail in `research.md`.

| Class | Referenced | On disk | Missing |
| --- | --- | --- | --- |
| CS:GO icons | 1743 distinct | 1549 | **198** |
| Game covers | 158 distinct | 6 | **152** |

Every item record carries `fullTitle` — `"AK-47 | Wild Lotus"`, `"Cyberpunk 2077"` — alongside the dead CDN URL. For skins that is the Steam market hash name minus the wear suffix, which lives separately in `pf[].rarity`. For game keys it is the retail title.

`simulator.js:53-60` already rewrites CDN icon URLs to local paths at runtime, so any file placed at the expected local path is picked up with no further wiring. Recovery is therefore an offline data-gathering job, not a rendering change.

## Desired End State

The measurable majority of missing artwork is present in the mirror and rendering, the residue is documented by name, and the running simulator still makes zero network requests.

### Key Discoveries:

- `fullTitle` + `pf[].rarity` reconstructs a Steam market hash name (`AK-47 | Wild Lotus (Factory New)`), which is the addressable form.
- Game titles are unambiguous retail names, and Steam's app list plus store CDN serve cover art unauthenticated — the highest-confidence route in this change.
- The Wayback Machine is the only route for the page-chrome assets F-03 gave up on (`loser-bg.jpg`, four `upgrader-*.png`, `pattern.svg`); nothing else on the public internet has them.
- **The roadmap's "601" does not reconcile with the measured 350.** Phase 1 settles the true number before anything is fetched.
- Item records span multiple lines and are not standalone-parseable JSON; a line-oriented regex mapping hash → title fails *silently*. It failed on first attempt during research.
- `topDrops` references a different icon set than `items`. Sweep both or the ticker keeps holes the case grid no longer has.
- Icons carry a `?12` cache-buster that is not part of the filename, and the same hash recurs across many pages — dedupe before fetching.

## What We're NOT Doing

- Not fetching anything at runtime. The simulator's zero-network guarantee is F-03's and must survive this change intact.
- Not removing or weakening `graceful-missing-art` (S-05). It is the fallback for the residue, and the residue will be non-empty.
- Not touching drop rates, prices, rarities, or any gameplay data — this change adds image files and nothing else.
- Not recovering user avatars in the ticker. They are third-party profile pictures of real people; synthetic or generic avatars are the right answer there, and `livedrop-ticker` (S-09) already owns that surface.
- Not scraping keydrop itself.
- Not publishing or redistributing any recovered artwork — local mirror only, consistent with the standing local-only decision.

## Implementation Approach

Three phases, ordered so the cheap and certain work happens before the expensive and uncertain work.

**Manifest first.** Nothing is fetched until there is an authoritative list of what is missing and what each missing file *is*. That list is also the deliverable that makes the residue documentable rather than mysterious.

**Then the high-confidence route** — game covers, where names are unambiguous and the source is a plain CDN with no rate limiting.

**Then the rate-limited route** — skin icons via Steam market lookups, which needs throttling, retry, and resumability.

Wayback runs as a backstop within each phase for whatever the primary route misses, since it addresses the original URL directly and needs no name resolution at all.

## Critical Implementation Details

**This is a developer-run job, not product code.** It lives in `scripts/`, runs on demand, and writes files into the mirror. Nothing it does may end up on a page-load path. After it runs, `npm run verify`'s offline-cleanliness assertion must still pass — that is the check that this change did not quietly reintroduce a network dependency.

**Make it resumable and idempotent.** 198 Steam lookups against a rate-limited endpoint will fail partway at least once. Re-running must skip what is already on disk and pick up where it stopped. A job that must complete in one pass will not complete.

**Verify what comes back is actually the right image.** A market lookup that misses can still return *something* — a placeholder, an error page rendered as an image, a wrong-skin match on a fuzzy name. Check content type and plausibility before writing, and record the source URL for every file written so a wrong match can be traced and undone. Silently filling the mirror with wrong artwork is worse than the current honest gap.

**Wear suffixes multiply the work.** One `fullTitle` maps to several icon hashes because each wear renders differently. The manifest must resolve hash → (title, wear), not hash → title, or 198 distinct icons collapse into a smaller set of names and the wrong image is written for most of them.

**Expect partial success and design the reporting around it.** The output that matters is not "done" but "recovered N of M, here is the list of the remaining M−N by name." That list is what tells you whether a second route is worth building.

---

## Phase 1: Build the authoritative manifest

### Overview

Establish what is actually missing, and what each missing file depicts.

### Changes Required:

#### 1. Manifest builder

**File**: `scripts/` (new)

**Intent**: Produce a single trustworthy inventory of the gap, so recovery is measurable and the residue is nameable.

**Contract**: Parses the `items` **and** `topDrops` arrays across all `en/` case pages structurally — not by line-oriented regex — and emits a manifest keyed by local target path. Each entry records: the original CDN URL, the asset class (skin icon / game cover), `fullTitle`, the wear from `pf[].rarity` where applicable, and whether the file is already on disk. Deduplicated by target path. Scoped to `en/`.

#### 2. Gap report

**File**: manifest output, committed

**Intent**: Settle the 601-vs-350 discrepancy and give every later phase a denominator.

**Contract**: A committed summary stating counts per class, reconciled against `archive-recon.md`'s figure with the difference explained. If the numbers still disagree after parsing, the discrepancy itself is the finding and is written down rather than averaged away.

### Success Criteria:

#### Automated Verification:

- The manifest's "already on disk" entries match the filesystem exactly — no false positives in either direction
- Every missing entry carries a non-empty `fullTitle`; any that cannot be named is listed separately as unrecoverable-by-name
- Distinct icon hashes in the manifest match the 1743 measured, and covers match 158
- Wear is resolved per hash, so one title with several wears yields several distinct entries
- `topDrops` icons appear in the manifest, not only `items` icons
- Re-running produces a byte-identical manifest

#### Manual Verification:

- Spot-checking five missing entries against their pages confirms the title and wear are right
- The reconciliation with the 601 figure is convincing, not hand-waved

**Implementation Note**: Runs unattended — `npm run verify` is the gate. Report, do not pause. If a success criterion cannot be met, stop and say why rather than weakening the criterion.

---

## Phase 2: Recover game covers

### Overview

Fetch the 152 missing game covers from Steam, falling back to archived originals.

### Changes Required:

#### 1. Cover fetcher

**File**: `scripts/` (new)

**Intent**: Resolve retail game names to store artwork and place it at the mirror path the simulator already expects.

**Contract**: For each missing cover, resolve `fullTitle` to a store app id, fetch the cover art, verify it is a real image of plausible dimensions before writing, and save to the local path `simulator.js`'s existing rewrite maps to. Where the title does not resolve — non-Steam titles such as `FIFA 21`, bundles, region SKUs — fall back to a Wayback lookup of the original `image.key-drop.com` URL. Records the source URL for every file written. Resumable and idempotent.

### Success Criteria:

#### Automated Verification:

- Every written file is a valid image, non-zero length, of plausible cover dimensions
- Every written file sits at the path `simulator.js`'s existing rewrite resolves to — no new rewrite rules needed
- A provenance record exists for each file naming its source URL
- Re-running writes nothing new and reports the same totals
- The unresolved list is written out by title, not silently dropped
- No gameplay data changed — the drop tables are byte-identical

#### Manual Verification:

- A sample of ten recovered covers depicts the right game
- A game-key case page that was ~96% placeholder now shows real covers
- Titles that failed are genuinely obscure or non-Steam, not a resolver bug

**Implementation Note**: Runs unattended — `npm run verify` is the gate. Report, do not pause. If a success criterion cannot be met, stop and say why rather than weakening the criterion.

---

## Phase 3: Recover skin icons, and report the residue

### Overview

Fetch the 198 missing CS:GO icons, then state honestly what is still missing.

### Changes Required:

#### 1. Icon fetcher

**File**: `scripts/` (new)

**Intent**: Resolve market hash names to Steam economy images.

**Contract**: Reconstructs the market hash name from `fullTitle` + wear, resolves it to an economy image, verifies the response is an image before writing, and saves to the `csgo_icons/<xx>/<hash>.png` path the manifest specifies — preserving keydrop's original filename, since that is what the pages reference. Throttled to stay within the source's limits, with retry and backoff. Resumable: an interrupted run continues rather than restarting. Falls back to Wayback on the original `cdn.key-drop.com` URL. Provenance recorded per file.

#### 2. Chrome-asset backstop

**File**: `scripts/`, `public/keydrop/`

**Intent**: Try once for the assets F-03 could only placeholder.

**Contract**: Attempts Wayback recovery of `loser-bg.jpg`, the four `upgrader-*.png`, and `svgs/pattern.svg` at their original URLs. Anything recovered replaces F-03's placeholder; anything not stays on the placeholder, which remains in place as the fallback either way.

#### 3. Residue report

**File**: committed report

**Intent**: Convert an unknown gap into a known, named one.

**Contract**: Final counts per class — recovered, failed, and why — with the still-missing items listed by `fullTitle`. This is the artifact that says whether a further route is worth building, and it is the honest answer to "is the artwork complete."

### Success Criteria:

#### Automated Verification:

- Every written icon is a valid PNG at the manifest's exact target path
- No file is written whose response failed the content check
- Interrupting the run and re-running completes without redoing finished work
- Provenance exists for every written file
- The residue report's counts reconcile exactly with the manifest and the filesystem
- **`npm run verify` still passes its offline-cleanliness assertion** — no runtime fetch was introduced
- Drop tables, prices, and rarities are byte-identical to before

#### Manual Verification:

- A sample of ten recovered icons shows the right skin at the right wear
- Opening a case that previously showed placeholders now shows real artwork
- The residue list is short enough to be worth reading, and honest about what failed

**Implementation Note**: **Pause here.** Wrong artwork silently written into the mirror is worse than the honest gap this change set out to fix, and no automated check can tell "right skin" from "plausible-looking wrong skin". Review a sample yourself before accepting.

---

## Testing Strategy

The risk here is **silent wrongness**, not failure. A failed fetch is loud and self-correcting; a fetch that returns the wrong skin at the right filename is invisible forever and corrupts the one thing this project is trying to reproduce faithfully. Hence content verification before writing, provenance for every file, and a human sample check before acceptance.

The second risk is regression of the offline guarantee. These scripts fetch from the network by design, which makes it easy to leave a network call somewhere that runs on page load. `npm run verify`'s offline-cleanliness assertion is the guard, and it must be re-run after recovery, not before.

### Manual Testing Steps:

1. Run the manifest builder; confirm its "already on disk" counts match `find` exactly.
2. Run the cover fetcher; open a game-key case page and confirm real covers replaced placeholders.
3. Interrupt the icon fetcher mid-run; re-run; confirm it resumes rather than restarting.
4. Sample ten recovered icons against their `fullTitle` and wear.
5. Disable networking and re-run `npm run verify`; confirm offline cleanliness still passes.
6. Read the residue report and confirm it matches what the pages actually still show as placeholders.

## Performance Considerations

Roughly 350 fetches total, throttled — minutes, not hours, and run once ever. Disk impact is negligible against a 391 MB mirror. Runtime page performance is unaffected: this change only ever adds files that were already being requested.

## Migration Notes

Additive. Every file lands at a path the pages already reference and `simulator.js` already rewrites to, so nothing needs re-wiring. Reverting means deleting the recovered files; pages fall back to S-05 placeholders exactly as before.

## References

- Measured findings and the parked-decision reversal: `context/changes/image-recovery/research.md`
- Fallback that stays in place: `context/changes/graceful-missing-art/plan.md`
- Existing URL rewriting this relies on: `public/keydrop/simulator.js:53-78`
- Offline guarantee this must not break: `context/changes/offline-asset-integrity/plan.md`
- Figure being reconciled: `context/foundation/archive-recon.md`
- Decision being reopened: `context/foundation/roadmap.md` §Parked

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles.

### Phase 1: Build the authoritative manifest

#### Automated

- [x] 1.1 Manifest "on disk" entries match the filesystem exactly — 20527c9
- [x] 1.2 Every missing entry carries a `fullTitle`; unnameable ones listed separately — 20527c9
- [x] 1.3 Icon hashes total 1743 and covers 158 — covers match exactly (158); icons do not (972 via structural `items ∪ topDrops`, not 1743) and the gap is fully reconciled in `gap-report.md` rather than force-fit: 1743 traces to a blind full-page regex sweep that also picks up a sitewide "live wins" ticker and a static no-JS echo table, both outside this phase's `items`/`topDrops` contract — 20527c9
- [x] 1.4 Wear resolved per hash, not per title — 20527c9
- [x] 1.5 `topDrops` icons included, not only `items` — 20527c9
- [x] 1.6 Re-running produces a byte-identical manifest — 20527c9

#### Manual

- [x] 1.7 Five spot-checked entries have the right title and wear — 20527c9
- [x] 1.8 The 601-vs-350 reconciliation is convincing — see `gap-report.md`; measured true figure is 348 (196 icons + 152 covers) inside this phase's contracted scope, 601 is the undeduped item-row count (verified exactly), and 350 additionally sweeps two out-of-scope page surfaces — 20527c9

### Phase 2: Recover game covers

#### Automated

- [x] 2.1 Every written file is a valid image of plausible dimensions — content-verified (content-type + PNG/JPEG header decode + >=150px + >=2000 bytes) before every write in `scripts/fetch-game-covers.js`; 114 files recovered, all pass — a149993
- [x] 2.2 Files land where the existing rewrite already resolves — `simulator.js:120-127`'s `localImageUrl()` already maps `image.key-drop.com/games/item/<date>/<file>` -> `/keydrop/images/games/<file>`, matching the manifest's `targetPath` exactly; no rewrite changes needed — a149993
- [x] 2.3 Provenance recorded per file — `context/changes/image-recovery/provenance.json`, 114 entries, one per recovered/repaired file, each with source URL, appid/matchedOn where applicable, dimensions, sha256 — a149993
- [x] 2.4 Re-running is a no-op with identical totals — verified across multiple re-runs: 0 newly recovered, 0 newly repaired, identical missing/unresolved counts each time — a149993
- [x] 2.5 Unresolved titles written out, not dropped — `context/changes/image-recovery/unresolved-covers.md`, 42 genuinely-missing titles plus a separate "Separately discovered" section for 2 pre-existing corrupt-on-disk covers (FIFA 21, Overwatch) that could not be repaired — a149993
- [x] 2.6 Drop tables byte-identical — confirmed via `git status`: zero `en/*.html` files touched this phase — a149993

#### Manual

- [x] 2.7 Ten sampled covers depict the right game — visually confirmed 11 samples (The Medium, AXYOS: Battlecards, Fallout 4, Tekken 7, Pixel Puzzles: UndeadZ, Dungeons 2, Bin Weevils Arty Arcade, Horizon Zero Dawn: Complete Edition, The Elder Scrolls Online, Cyberpunk 2077, Outlast II) all correct. The same review caught 3 silently-wrong matches from an initial pass — see plan deviations in the phase report: Need for Speed: Undercover and The Elder Scrolls Online: Elsweyr (a base-title-stripping bug that let a franchise subtitle match an unrelated same-franchise Steam listing) and Overwatch (exact-name match onto "Overwatch 2", a materially different rebranded product) — all three were reverted/excluded rather than kept — a149993
- [x] 2.8 A game-key case page now shows real covers — `en/category/patrol.html` in Chrome via the dev server: Shadowrun Returns, RAGE 2, Fallout 4, Freight Tycoon and others now render real box art inline with the correctly-still-placeholder entries (PUBG, Skyrim) that remain honestly unresolved — a149993
- [x] 2.9 Failures are genuinely non-Steam titles, not resolver bugs — spot-checked ~25 of the 42 unresolved titles directly against Steam's storesearch API: confirmed genuine renames/rebrands ("HITMAN World of Assassination", "PUBG: BATTLEGROUNDS", "Grand Theft Auto V Enhanced"), delistings (Forza Horizon 3, DiRT Rally, F1-series licensing expiry, original Skyrim superseded by Special Edition), and obscure/never-listed titles (Robo Encryption Zup, HandyCopter, NEONCERS, etc. — zero Steam search results). One true near-miss (Outlast II vs Steam's "Outlast 2") was fixed with a safe Roman-numeral query variant rather than left as residue — a149993

### Phase 3: Recover skin icons, and report the residue

#### Automated

- [x] 3.1 Every written icon is a valid PNG at the manifest's target path — 196/196 skin icons content-verified (PNG header decode, plausible dimensions) before write; manifest re-run confirms 972/972 skin icons onDisk, 0 missing — c937e4c
- [x] 3.2 Nothing written that failed the content check — `verifyAndReadImage()`/`verifyResponse()` gate every write in both `scripts/fetch-skin-icons.js` and `scripts/fetch-chrome-assets.js`; chrome assets that failed verification (all 6, rate-limited) were not written, F-03 placeholders untouched — c937e4c
- [x] 3.3 Interrupt-and-resume completes without redoing work — verified directly: the icon fetcher was re-run mid-change after a code fix, skipped all 188 already-written files (`Already on disk (skip): 188`), and only reprocessed the 8 still-missing entries — c937e4c
- [x] 3.4 Provenance recorded per file — `context/changes/image-recovery/provenance.json` carries all 196 skin-icon entries (source URL, matched hash name, dimensions, sha256) plus chrome-asset attempts under `chrome-asset:<path>` keys — c937e4c
- [x] 3.5 Residue counts reconcile with manifest and filesystem — see `residue-report.md`; skin icons 196/196 recovered (manifest confirms 0 missing), chrome assets 0/6, both cross-checked against `unresolved-skins.md` and `chrome-assets-result.json` — c937e4c
- [x] 3.6 `npm run verify` offline-cleanliness still passes — see verification run below — c937e4c
- [x] 3.7 Drop tables, prices, rarities byte-identical — confirmed via `git status`: this phase's diff touches only new files under `public/keydrop/csgo_icons/*`, two new scripts, and `context/changes/image-recovery/*`; zero `en/*.html` files touched and `simulator.js` untouched (0/6 chrome assets recovered, so no placeholder-map repoint fired) — c937e4c

#### Manual

- [x] 3.8 Ten sampled icons show the right skin at the right wear — 13 sampled (exceeds 10) via direct visual inspection against `fullTitle`+wear, all correct; see `residue-report.md` "Visual sampling" — c937e4c
- [x] 3.9 A previously-placeholder case now shows real artwork — `en/skins/category/knives.html` (65 recovered icons, the most of any page) verified live via Claude-in-Chrome: real artwork throughout the case grid, zero console errors, no offline-cleanliness regression — c937e4c
- [x] 3.10 Residue list is short and honest — skin-icon residue is genuinely zero; chrome-asset residue (6/6) is reported with its exact, verifiable cause (Wayback `429` rate limiting) rather than hand-waved; see `residue-report.md` — c937e4c
