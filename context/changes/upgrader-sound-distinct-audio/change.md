---
change_id: upgrader-sound-distinct-audio
title: Upgrader win and loss sounds are literally the same file — give loss its own sound
status: planned
created: 2026-08-09
updated: 2026-08-09
archived_at: null
---

## Notes

Title: Fix upgrader win/loss sounds being byte-identical (and both identical to case-opening's reveal sound)

Context: follow-up to `upgrader-sound-fidelity` (investigated 2026-08-09, closed with no code change at the time). The user reported afterward that the upgrader sound still isn't right — it's the same as case-opening. Re-investigated by comparing actual file content (not just filenames/loading), and found a real bug the earlier investigation missed.

**Root cause, confirmed via MD5 checksum comparison (2026-08-09):**

```
upgrader-tick.mp3  == loser-tick.mp3   (d2e4018d98859812052bb1c626376027)
upgrader-won.mp3   == loser-end.mp3    (ba7f72ea753578dcded2a2ab3ba09a58)
upgrader-lost.mp3  == upgrader-won.mp3 == loser-end.mp3  (same hash as above)
loser-start.mp3    is the only file with a unique hash (3307e2f8300d242e9a0cf237abc5e3a8), and is currently unused by the upgrader at all.
```

So today: the upgrader's "tick" is literally the case-opening tick sound, and **the upgrader's win and loss sounds are the exact same file** — both are also the case-opening reveal sound. This is a genuine, confirmed regression from whatever the `upgrader-sound` change (2026-08-07) intended — it named three distinct-sounding files (`upgrader-tick/won/lost.mp3`) but their actual audio content was copied from the existing 3 case-opening sounds, collapsing win and loss into one.

**Why this can't be fully fixed with the real key-drop.com audio:** the entire archive contains exactly 3 sound files total (`loser-tick.mp3`, `loser-start.mp3`, `loser-end.mp3`) — confirmed by a full filesystem sweep. The real site's actual upgrader tick/win/loss sounds were never captured in the scrape. Per CLAUDE.md, the simulator must never make a runtime network request to key-drop.com/key-drop.io/cdn.key-drop.com (a hard rule, independent of whether the live site is reachable), and a one-time offline research fetch (the `image-recovery`/S-13 precedent) was attempted and failed: the Wayback Machine is blocked at the tool level in this environment (`WebFetch` refuses `web.archive.org` outright), and general web search turned up no direct source for these specific audio files. So genuinely new audio is not obtainable right now.

**Scope, agreed with the user (plan now, implement later):** use the 3 sounds already in the archive, but stop reusing the same file for both win and loss. Concretely:
- Tick: keep `loser-tick.mp3` (unchanged)
- Won: keep `loser-end.mp3` (unchanged)
- Lost: switch to `loser-start.mp3` (currently unique, currently unused by the upgrader) instead of duplicating `loser-end.mp3`

This does not produce authentic key-drop.com upgrader audio — it's the best achievable outcome from the 3 sounds that exist offline, and is explicitly a stopgap: if genuine upgrader audio ever becomes available (e.g. tool access to the Wayback Machine is restored), this should be revisited.
