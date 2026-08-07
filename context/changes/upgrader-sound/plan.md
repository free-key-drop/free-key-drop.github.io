# Upgrader Sound Implementation Plan

## Overview

The upgrader plays no sound — three files it expects (`upgrader-tick.mp3`, `upgrader-won.mp3`, `upgrader-lost.mp3`) were never captured in the archive, and Howler.js fails silently on the resulting 404s. This plan makes one resumable attempt to recover the real files from the Wayback Machine, guarantees audible sound today regardless of that attempt's outcome by reusing the archive's existing case-opening sounds as a fallback, and adds a Tier 4 fidelity spec so this exact silent-failure mode can never regress unnoticed again.

## Current State Analysis

- The upgrader bundle (`public/keydrop/web/KD/jsm/upgrader.305b88b30a0e10765408.bundle.js:1`) constructs a `Sound` manifest `{tick:"upgrader-tick", won:"upgrader-won", lost:"upgrader-lost"}` on mount, using the same shared `Sound`/`Howl` machinery case-opening uses.
- The URL builder resolves each name against `BASEURL + 'web/KD/static/sounds/'` — the exact directory the 3 existing case-opening sounds (`loser-tick.mp3`, `loser-start.mp3`, `loser-end.mp3`) already live in. No other `.mp3` exists anywhere in the 391 MB mirror.
- **No `simulator.js` interception applies to sound files.** Unlike images (which route through an `ABSENT_ASSET_PLACEHOLDERS` indirection map), sounds are plain static asset requests at a fixed, hardcoded path. Recovery is purely a matter of placing the right bytes at the right filename — no code wiring is needed once the files exist.
- `scripts/fetch-chrome-assets.js` (`image-recovery`, S-13) is a directly reusable template for the recovery half: Wayback availability lookup → raw snapshot fetch → content verification → write → per-file provenance → resumable/idempotent. It already targets the same `key-drop.com` apex domain, only ever through `archive.org`/`web.archive.org` — never a direct request to `key-drop.com` itself.
- Wayback is currently rate-limiting every `key-drop.com`-scoped lookup (429, even the bare domain) — the residue of `image-recovery`'s own ~354 lookups against the same domain. This is domain-scoped and self-clearing (typically hours), not evidence the snapshots don't exist.
- `tests/browser/fidelity.spec.js:77-94,157-186` already has the identical verification pattern for case-opening sound: `window.Howl.prototype.play` is patched to record every sprite that plays, and the spec asserts each expected sprite name appears. Directly adaptable.
- `tests/browser/ownership.js`'s `pendingUnless(test, changeId)` gates a spec on a change's own `status:` field in `change.md` — the mechanism that keeps a not-yet-shipped spec out of the exit code until this change is `implemented`.
- **No UI-driven upgrader test exists yet.** Every test in `tests/browser/upgrader.spec.js` calls `window.__upgraderEndpoints.upgrade` directly via `fetch`, bypassing the bundle's own state machine — and therefore never triggers a `Sound.play()` call. Confirming sound requires actually clicking through the real UI.

## Desired End State

All 3 upgrader sound files exist on disk and play during a real upgrade: a tick during the roll, and a settle sound on both win and loss. Whichever bytes are actually behind each file — real Wayback-recovered audio, or a reused case-opening sound — is invisible to the page; both live at the exact filenames the bundle already expects, so nothing about the running simulator changes based on which happened. An automated Tier 4 spec asserts sound actually plays and fails loudly if that ever regresses.

### Key Discoveries

- `public/keydrop/web/KD/jsm/upgrader.305b88b30a0e10765408.bundle.js:1` — hardcoded sound manifest, resolved against `web/KD/static/sounds/`.
- `public/keydrop/web/KD/static/sounds/` — target directory; 3 files present (case-opening), 3 absent (upgrader).
- `scripts/fetch-chrome-assets.js` — the reusable recovery script shape, already fetching from the same domain via Wayback only.
- `tests/browser/fidelity.spec.js` — the existing Howl-patch + sprite-assertion pattern, directly adaptable for the upgrader.
- No selectors for the upgrader's stake/target-selection UI or its Upgrade button are recorded anywhere in the codebase — this plan's Phase 3 is the first place they'll be discovered.

## What We're NOT Doing

- Not touching `simulator.js` — no interception layer exists for sound files, so no wiring change is needed once the bytes exist at the right paths.
- Not blocking this change on Wayback's rate limit clearing. One resumable attempt ships today; the fallback guarantees sound regardless, and real recovery can complete on a future re-run of the same script without any code change.
- Not attempting to recover the 6 still-outstanding chrome assets from `image-recovery` — different change, different assets, explicitly out of scope.
- Not touching drop tables, prices, rarities, or any gameplay data.
- Not generalizing `fetch-chrome-assets.js` into a shared multi-asset-class fetcher — a dedicated script for sounds avoids risking regression of `image-recovery`'s already-shipped, already-verified script and result files.
- Not surfacing to the player, in any UI, whether a given sound is real or reused — the substitution is invisible by design, same as `graceful-missing-art`'s (S-05) placeholder-card precedent for images.

## Implementation Approach

One script performs both the Wayback attempt and the fallback fill, because they must share state to stay correctly resumable. Verification then extends the existing Tier 4 pattern in `fidelity.spec.js`, gated on this change's own status so it stays pending until the fix ships — exactly the convention `upgrader.spec.js` and the rest of Tier 3/4 already use.

## Critical Implementation Details

**Resumability must be provenance-driven, not file-existence-driven.** Once the fallback-fill step places a reused sound at `upgrader-tick.mp3`, the file exists on disk — but it is not yet the real recovered audio. A later re-run must still attempt Wayback for it. The skip check must be `provenance[key].status === 'recovered'`, never bare `fs.existsSync(targetPath)` — the pattern `fetch-chrome-assets.js` uses, which is only correct there because that script has no fallback-fill step to confuse with a genuine recovery.

**The sound test is the first UI-driven upgrader spec in this codebase.** Every existing `upgrader.spec.js` test drives the endpoint directly, never the bundle's own `Sound.play()` calls. There is no shortcut through the API layer for this one property — Phase 3 has to actually stake skins, pick a target, and click Upgrade in a real page. Expect to spend real time finding the actual selectors in-browser (Claude in Chrome, per this project's working conventions); none are recorded anywhere yet.

## Phase 1: Wayback recovery attempt

### Overview

One resumable attempt to recover the 3 real upgrader sound files from the Wayback Machine, following `fetch-chrome-assets.js`'s shape adapted for audio.

### Changes Required:

#### 1. Recovery script

**File**: `scripts/fetch-upgrader-sounds.js` (new)

**Intent**: Attempt to recover `upgrader-tick.mp3`, `upgrader-won.mp3`, and `upgrader-lost.mp3` from their true original URLs via Wayback, verifying real audio content before ever writing a file.

**Contract**: For each of the 3 files — original URL `https://key-drop.com/web/KD/static/sounds/upgrader-{tick,won,lost}.mp3`, target path `web/KD/static/sounds/upgrader-{tick,won,lost}.mp3` relative to the mirror root — query `archive.org/wayback/available`, fetch the raw snapshot on a hit, and verify the response decodes as real MP3 content (an `ID3` tag or a valid MPEG frame sync at the start of the buffer, plus a non-trivial byte length — the same "verify before write" discipline `fetch-chrome-assets.js` applies to images, adapted for audio's header shape instead of PNG/JPEG's) before writing. Record per-file provenance in `context/changes/upgrader-sound/provenance.json` — source URL, snapshot timestamp, sha256, byte length, status `'recovered'`. Never issues any request whose target host is `key-drop.com` itself — only `archive.org`/`web.archive.org`, matching `fetch-chrome-assets.js`'s existing precedent exactly. Skips (issues no request for) any file whose provenance status is already `'recovered'`.

### Success Criteria:

#### Automated Verification:

- Running the script against the 3 files completes without throwing and prints a per-file outcome (recovered / not-recovered, with reason)
- Any written file passes MP3 structural verification before being written — no HTML error page or truncated response is ever saved as a `.mp3`
- Provenance is recorded for every recovered file with source URL, snapshot timestamp, and sha256
- Re-running the script when a file's provenance status is already `'recovered'` issues zero requests for that file
- No request in the run targets `key-drop.com` directly — only `archive.org` / `web.archive.org` hosts
- `npm run verify`'s offline-cleanliness assertion still passes after the script runs (confirms the script's presence introduces no runtime fetch)

#### Manual Verification:

- If any files were recovered this run, listen to each and confirm it's plausible, non-corrupted UI sound effect audio — not silence or noise

**Implementation Note**: After completing this phase and all automated verification passes, pause here for manual confirmation from the human that the manual testing was successful before proceeding to the next phase.

---

## Phase 2: Fallback guarantee

### Overview

Guarantee all 3 upgrader sound paths are populated today, regardless of what Phase 1's Wayback attempt recovered, by reusing the archive's existing case-opening sounds — while preserving the ability to retry real recovery on a future run.

### Changes Required:

#### 1. Fallback fill

**File**: `scripts/fetch-upgrader-sounds.js` (extends Phase 1's script)

**Intent**: Leave the upgrader with audible sound at every one of the 3 paths unconditionally, using `loser-tick.mp3` for the roll and `loser-end.mp3` for both outcomes — the closest available semantic fit, matching case-opening's own single-reveal-sound behavior.

**Contract**: After the Wayback pass, for each of the 3 target paths whose provenance status is not `'recovered'`, copy the mapped source file's bytes to the target path (`upgrader-tick.mp3` ← `loser-tick.mp3`; `upgrader-won.mp3` and `upgrader-lost.mp3` ← `loser-end.mp3`) and record provenance with status `'fallback'` and a `reusedFrom` field naming the source file. A file already at status `'recovered'` is left untouched by this step. Running the script end-to-end leaves all 3 target paths populated no matter what Phase 1 achieved.

### Success Criteria:

#### Automated Verification:

- After running the full script once, all 3 target files exist on disk regardless of Wayback's outcome
- Every non-`'recovered'` file's provenance entry has status `'fallback'` and a `reusedFrom` pointing at an existing on-disk source file
- Re-running does not overwrite a `'recovered'` file with a fallback copy, and does not needlessly re-copy an already-`'fallback'` file
- Deleting the 3 target files and re-running the full script restores all 3 (round-trip check)
- `git status` shows only the sounds directory, the new script, and `context/changes/upgrader-sound/*` touched — no `en/*.html` or drop-table file changed

#### Manual Verification:

- Play all 3 resulting files (whichever mix of real/reused) and confirm each is audible, non-corrupted audio

**Implementation Note**: After completing this phase and all automated verification passes, pause here for manual confirmation from the human that the manual testing was successful before proceeding to the next phase.

---

## Phase 3: Fidelity verification

### Overview

Prove the upgrader is never silently soundless again, using the same Tier 4 pattern `fidelity.spec.js` already applies to case-opening sound.

### Changes Required:

#### 1. Upgrader sound spec

**File**: `tests/browser/fidelity.spec.js` (extended)

**Intent**: Drive a real upgrade through the actual UI and assert the tick/won/lost sprites play, so a future regression (a renamed file, a broken selector, a reverted fallback) fails loudly instead of silently — the exact failure mode this whole change exists to fix.

**Contract**: A new `test.describe` block, commented `// Owner: upgrader-sound` matching the file's existing convention, with each test starting `pendingUnless(test, 'upgrader-sound')`. Navigates to `/keydrop/en/skins/Upgrader.html`, seeds wallet and inventory via the existing `seedWallet`/`seedInventory` helpers, patches `window.Howl.prototype.play` the same way `openCaseAndCapture` does (recording sprite/src into a page global), drives the real stake/target selection and the Upgrade button click, and forces `Math.random` (matching `upgrader.spec.js`'s existing `forceRandom` technique) to produce one deterministic win and one deterministic loss in separate tests. Waits on the recorded-plays signal itself, never a fixed sleep, bounded by a generous timeout. Asserts the forced-win run's played sprites include `upgrader-tick` and `upgrader-won`; the forced-loss run's include `upgrader-tick` and `upgrader-lost`.

### Success Criteria:

#### Automated Verification:

- A forced-win run asserts both `upgrader-tick` and `upgrader-won` sprites played
- A forced-loss run asserts both `upgrader-tick` and `upgrader-lost` sprites played
- Both specs report `PENDING (owned by upgrader-sound)` while this change's status is not yet `implemented`
- After this change's `status:` flips to `implemented`, `npm run verify` is green (or fails only on defects owned by a different, still-unimplemented change)
- No other Tier's specs, and no existing case-opening sound assertion, are modified

#### Manual Verification:

- Opening the real upgrader page, staking skins, and confirming an upgrade audibly plays a tick during the roll and a settle sound on the outcome
- Case-opening sound (`loser-*`) is unaffected — still plays exactly as before this change

**Implementation Note**: After completing this phase and all automated verification passes, pause here for manual confirmation from the human that the manual testing was successful before proceeding to the next phase.

---

## Testing Strategy

### Integration Tests:

- `scripts/fetch-upgrader-sounds.js` run against the real 3 URLs (developer-run, one-time job, not part of `npm run verify`) — Phase 1 and 2's own success criteria cover this directly.

### Manual Testing Steps:

1. Run `node scripts/fetch-upgrader-sounds.js` and read its per-file summary.
2. Confirm all 3 files exist under `public/keydrop/web/KD/static/sounds/`.
3. Open the real upgrader page in-browser, stake, upgrade, and listen for the tick and settle sounds.
4. Re-run the script; confirm no changes are reported for anything already resolved.
5. Once Phase 3's spec is green, flip `change.md` `status:` to `implemented` and run `npm run verify`.

## Performance Considerations

Three fetches, throttled the same way `fetch-chrome-assets.js` throttles its own — seconds, not minutes, and run once (plus rare future re-runs). Disk impact is negligible. No runtime page performance changes: sound files were already being requested, just 404ing.

## Migration Notes

Purely additive. Deleting the 3 target files reverts to the pre-existing silent-404 behavior; nothing else in the mirror depends on their presence.

## References

- Research: `context/changes/upgrader-sound/research.md`
- Recovery script template: `scripts/fetch-chrome-assets.js`
- Recovery process precedent: `context/changes/image-recovery/plan.md` (Phase 3, chrome-asset backstop)
- Sound-assertion pattern to adapt: `tests/browser/fidelity.spec.js:77-94,157-186`
- Ownership gating: `tests/browser/ownership.js`
- Existing upgrader endpoint tests (no UI driving): `tests/browser/upgrader.spec.js`
- Where this gap was first noticed: `context/changes/upgrader/plan.md` Progress 2.13

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Wayback recovery attempt

#### Automated

- [x] 1.1 Script completes without throwing and reports a per-file outcome — 2a31a71
- [x] 1.2 Any written file passes MP3 structural verification before writing — 2a31a71
- [x] 1.3 Provenance recorded for every recovered file (source URL, timestamp, sha256) — 2a31a71
- [x] 1.4 Re-running skips any file already `'recovered'` — zero requests for it — 2a31a71
- [x] 1.5 No request targets `key-drop.com` directly — 2a31a71
- [x] 1.6 `npm run verify` offline-cleanliness still passes after the script runs — 2a31a71

#### Manual

- [x] 1.7 Any recovered files sound like plausible, non-corrupted UI audio — 2a31a71

### Phase 2: Fallback guarantee

#### Automated

- [x] 2.1 All 3 target files exist after a full run, regardless of Wayback's outcome — 7bbe6ed
- [x] 2.2 Every non-`'recovered'` file has provenance status `'fallback'` with `reusedFrom` — 7bbe6ed
- [x] 2.3 Re-running does not overwrite `'recovered'` files or needlessly re-copy `'fallback'` ones — 7bbe6ed
- [x] 2.4 Deleting the 3 files and re-running restores all 3 — 7bbe6ed
- [x] 2.5 `git status` shows only sounds/script/change-folder files touched — 7bbe6ed

#### Manual

- [x] 2.6 All 3 resulting files are audible, non-corrupted audio — 7bbe6ed

### Phase 3: Fidelity verification

#### Automated

- [x] 3.1 Forced-win run asserts `upgrader-tick` and `upgrader-won` played — c5ac7f9
- [x] 3.2 Forced-loss run asserts `upgrader-tick` and `upgrader-lost` played — c5ac7f9
- [x] 3.3 Both specs report PENDING while `upgrader-sound` is not yet `implemented` — c5ac7f9
- [x] 3.4 `npm run verify` green after `status:` flips to `implemented` — c5ac7f9
- [x] 3.5 No other Tier's specs or the case-opening sound assertion were modified — c5ac7f9

#### Manual

- [x] 3.6 Real upgrader page audibly plays tick + settle sound on a live upgrade — c5ac7f9
- [x] 3.7 Case-opening sound is unaffected — c5ac7f9
