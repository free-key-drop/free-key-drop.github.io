# Upgrader Sound — Plan Brief

> Full plan: `context/changes/upgrader-sound/plan.md`
> Research: `context/changes/upgrader-sound/research.md`

## What & Why

The upgrader plays no sound: 3 files it expects (`upgrader-{tick,won,lost}.mp3`) were never captured in the archive, and Howler.js fails silently on the 404s — no error, no crash, just quiet. This plan recovers the real audio where possible, guarantees audible sound today either way, and closes the exact gap in test coverage that let this ship unnoticed.

## Starting Point

The archive has 3 case-opening sounds (`loser-{tick,start,end}.mp3`) and zero upgrader sounds. Sound files are plain static assets — no `simulator.js` interception layer, unlike images — so recovery is purely "get the right bytes to the right filename," nothing to wire. `image-recovery`'s `fetch-chrome-assets.js` is a directly reusable template for the Wayback half; `fidelity.spec.js` already has the assertion pattern for case-opening sound.

## Desired End State

Opening the upgrader plays a tick during the roll and a settle sound on win or loss, every time — whether the bytes behind those files are the real recovered originals or a reused case-opening sound is invisible to the player. An automated spec fails loudly if this ever goes silent again.

## Key Decisions Made

| Decision | Choice | Why (1 sentence) | Source |
| --- | --- | --- | --- |
| Recovery strategy | Attempt Wayback first, fall back to reuse if it fails | Gets real audio if the domain-scoped rate limit has cleared, with zero risk of blocking on it | Plan |
| Fallback mapping | tick→loser-tick, won→loser-end, lost→loser-end | Closest honest semantic fit — matches how case-opening itself has no separate win/loss sting either | Plan |
| Partial recovery | Mix real + fallback per file, independently | No reason to discard a genuinely recovered file just because a sibling failed | Plan |
| Retry design | Resumable script, provenance-driven (not file-existence-driven) | A fallback-filled file must not block a future real-recovery retry | Plan |
| Verification scope | Extend `fidelity.spec.js` (owned by F-02) with an `upgrader-sound`-gated spec | Matches Tier 3/4's existing convention of shipping ahead-of-feature specs gated by `pendingUnless` | Plan |
| Script design | New dedicated `fetch-upgrader-sounds.js`, same shape as `fetch-chrome-assets.js` | Avoids risking regression of `image-recovery`'s already-shipped, already-verified script | Plan |

## Scope

**In scope:** Recovering/reusing the 3 upgrader sound files; a Tier 4 fidelity spec proving they play via a real UI-driven upgrade.

**Out of scope:** The 6 still-outstanding chrome assets from `image-recovery`; any `simulator.js` changes (none needed); any gameplay/data changes.

## Architecture / Approach

One script (`scripts/fetch-upgrader-sounds.js`) does two things in sequence: attempt Wayback recovery per file (writing real audio + provenance on success), then fill any still-missing path with a reused case-opening sound (provenance-tracked as `'fallback'` so a later re-run still retries the real recovery). Verification then extends the existing Tier 4 Howl-patching pattern in `fidelity.spec.js` with a new UI-driven spec — the first one in this codebase to actually click through the upgrader instead of hitting its endpoint directly.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Wayback recovery attempt | Real audio recovered where the rate-limited domain allows | Domain is still likely rate-limited; expect 0/3 recovered on the first real run |
| 2. Fallback guarantee | All 3 files present and audible unconditionally | Resumability bug if skip-logic checks file existence instead of provenance status |
| 3. Fidelity verification | Automated spec proving sound plays, gated `pendingUnless('upgrader-sound')` | No selectors for the upgrader's UI exist anywhere yet — real discovery work, not just wiring |

**Prerequisites:** None beyond what's already shipped (`upgrader`, S-08, is `implemented`).
**Estimated effort:** ~1 session across 3 phases; Phase 1's actual recovery yield is unpredictable (rate-limit dependent) but doesn't block Phases 2-3.

## Open Risks & Assumptions

- Whether Wayback actually has snapshots for these 3 URLs is genuinely untested — the rate limit has blocked every real lookup so far. The fallback makes this non-blocking either way.
- The upgrader's UI selectors are undiscovered; Phase 3 may take longer than a typical spec-writing phase because of this.

## Success Criteria (Summary)

- A player opening the real upgrader page hears a tick during the roll and a settle sound on win/loss, every time.
- `npm run verify` stays green with this change's spec included and gated correctly until shipped.
- No regression to case-opening sound, gameplay data, or the offline-network guarantee.
