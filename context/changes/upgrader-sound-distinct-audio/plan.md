# Upgrader Win/Loss Sound Distinction Implementation Plan

## Overview

The upgrader's win and loss sounds are byte-identical (`upgrader-won.mp3` and `upgrader-lost.mp3` share the same MD5 hash, both equal to the case-opening reveal sound `loser-end.mp3`). This plan swaps the loss sound's file content for the one other, currently-unique, currently-unused sound in the archive (`loser-start.mp3`), so win and loss are at least audibly different — the best achievable outcome without new audio, which is not obtainable offline (see `change.md` for why the Wayback Machine / online-source route was tried and is blocked).

## Current State Analysis

- Confirmed via MD5: `upgrader-tick.mp3` = `loser-tick.mp3`; `upgrader-won.mp3` = `upgrader-lost.mp3` = `loser-end.mp3`. `loser-start.mp3` has a unique hash and is not referenced anywhere in the upgrader's sound set today.
- The upgrader bundle (`upgrader.*.bundle.js`) already correctly requests these files **by name** (`upgrader-tick.mp3?v4`, `upgrader-won.mp3?v4`, `upgrader-lost.mp3?v4`) — this is a content problem, not a wiring/reference problem. No code in `simulator.js` or the bundle needs to change; only the bytes at `public/keydrop/web/KD/static/sounds/upgrader-lost.mp3` need to change.
- `tests/browser/fidelity.spec.js`'s two upgrader-sound tests (~line 289-344) only assert that `.play()` was called with a src containing the right filename string — they never check file content/checksum, so replacing the file's bytes cannot break them.

### Key Discoveries:

- This is a pure asset swap, zero code diff. The entire fix is replacing one file's content while keeping its filename/path identical.

## Desired End State

`upgrader-lost.mp3` contains the same audio as `loser-start.mp3` (a distinct sound from both the tick and the win sound). `upgrader-tick.mp3` and `upgrader-won.mp3` are unchanged. Win and loss now sound audibly different from each other in the upgrader.

Verified by: MD5 comparison after the swap (`upgrader-lost.mp3` should now match `loser-start.mp3`, not `upgrader-won.mp3`); a live forced-loss upgrade in-browser, listened to directly, confirmed different from a forced-win.

## What We're NOT Doing

- **Not sourcing genuine key-drop.com upgrader audio** — attempted (Wayback Machine access is blocked at the tool level in this environment; general web search found nothing usable) and not currently achievable within the project's offline-only rule. This plan is an explicit stopgap.
- **Not changing `upgrader-tick.mp3` or `upgrader-won.mp3`** — only the loss sound changes.
- **Not touching `simulator.js` or any bundle** — no code changes; this is a static asset replacement only.

## Implementation Approach

Single phase: replace one file's content.

## Phase 1: Give the loss sound distinct audio

### Overview

Copy `loser-start.mp3`'s content over `upgrader-lost.mp3`, keeping the filename unchanged.

### Changes Required:

#### 1. Replace loss sound content

**File**: `public/keydrop/web/KD/static/sounds/upgrader-lost.mp3`

**Intent**: Give the loss sound audio distinct from the win sound, using the one already-archived sound not currently used anywhere in the upgrader.

**Contract**: Replace this file's binary content with an exact copy of `public/keydrop/web/KD/static/sounds/loser-start.mp3`'s content. Filename and path stay the same (the bundle's own reference is untouched and correct already). After the swap, `md5(upgrader-lost.mp3) == md5(loser-start.mp3)` and `md5(upgrader-lost.mp3) != md5(upgrader-won.mp3)`.

### Success Criteria:

#### Automated Verification:

- [ ] `npm run verify` passes (existing tests only check filename references, unaffected by content swap)
- [ ] `md5 -q upgrader-lost.mp3` equals `md5 -q loser-start.mp3`, and differs from `md5 -q upgrader-won.mp3`

#### Manual Verification:

- [ ] Force a win in the upgrader (stake → target → `Math.random = () => 0` → click Upgrade), confirm the win sound plays as before (unchanged)
- [ ] Force a loss (`Math.random = () => 0.999999`), confirm a sound plays that is audibly different from the win sound (listen directly, not just check that *a* src was requested)
- [ ] Confirm the tick sound during the spin is unaffected (still `upgrader-tick.mp3`, unchanged content)

## Testing Strategy

### Manual Testing Steps:

1. Force a win, listen to the result sound.
2. Force a loss, listen to the result sound, confirm it's different from the win sound.
3. Run the MD5 checks to confirm the file swap landed correctly.

## References

- Related prior work: `context/changes/upgrader-sound-fidelity/change.md` (the earlier investigation that missed this — checked filenames/loading, not actual audio content)

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands.

### Phase 1: Give the loss sound distinct audio

#### Automated

- [ ] 1.1 `npm run verify` passes
- [ ] 1.2 MD5 confirms `upgrader-lost.mp3` now matches `loser-start.mp3`, not `upgrader-won.mp3`

#### Manual

- [ ] 1.3 Forced win sound unchanged
- [ ] 1.4 Forced loss sound is audibly different from the win sound
- [ ] 1.5 Tick sound during spin unaffected
