# Upgrader Win/Loss Sound Distinction — Plan Brief

> Full plan: `context/changes/upgrader-sound-distinct-audio/plan.md`

## What & Why

The upgrader's win and loss sounds are literally the same audio file (confirmed by MD5 checksum) — a real bug the earlier `upgrader-sound-fidelity` investigation missed because it only checked that files loaded and were referenced by distinct names, not that their actual content differed.

## Starting Point

The whole archive has exactly 3 sound files. Genuine key-drop.com upgrader audio was never captured, and getting it now isn't possible offline — the Wayback Machine is blocked at the tool level in this environment, and a general web search found nothing usable. So this plan works with what's available: `loser-start.mp3`, the one archived sound not currently used anywhere in the upgrader.

## Desired End State

Win and loss sound audibly different in the upgrader. Not authentic key-drop.com audio — the best achievable fix from what's actually in the archive.

## Key Decisions Made

| Decision | Choice | Why (1 sentence) | Source |
| --- | --- | --- | --- |
| Fix approach | Swap `upgrader-lost.mp3`'s content for `loser-start.mp3` | Only unused, distinct sound available offline; sourcing real audio was tried and is currently blocked | Plan (user-confirmed) |
| Timing | Planned now, implemented later | User asked to queue this rather than implement immediately | User instruction |

## Scope

**In scope:** Replacing one file's binary content (`upgrader-lost.mp3`), no code changes.

**Out of scope:** Sourcing genuine upgrader audio (currently unobtainable offline), changing the tick or win sounds.

## Architecture / Approach

Pure static asset swap. The bundle already correctly requests `upgrader-lost.mp3` by name — only the bytes at that path change.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Swap loss sound content | Win and loss audibly distinct | Very low — one file replacement, no code touched, existing tests only check filenames |

**Prerequisites:** None.
**Estimated effort:** Trivial once implemented — held for later per user's request.

## Open Risks & Assumptions

- If Wayback Machine access or another legitimate offline-fetch path ever becomes available, this stopgap should be revisited in favor of real audio.

## Success Criteria (Summary)

- `upgrader-lost.mp3` no longer matches `upgrader-won.mp3`'s content
- Win and loss are audibly different when tested live
