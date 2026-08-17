---
change_id: upgrader-sound-fidelity
title: "Investigated: upgrader sound already fixed by prior work, no change needed"
status: implemented
created: 2026-08-09
updated: 2026-08-09
archived_at: null
---

## Notes

Title: Verify upgrader tick/win/loss sounds are genuinely distinct and loading — closed without a code change

Context from user's notes (raw, Polish):
- "był inny dźwięk przy upgraderze. Na pewno nie był taki sam jak przy otwieraniu skrzyni! Też tykało i win był dźwięk dobry a loss inny." — there was a different sound in the upgrader; definitely wasn't the same as case-opening; it ticked, win had a good sound and loss a different one.

This is change #5 of the 12-item backlog triaged against the already-implemented roadmap. Original hypothesis (formed during the initial backlog triage): by analogy with F-03's fix for case-opening sounds, `upgrader-tick.mp3`/`upgrader-won.mp3`/`upgrader-lost.mp3` might lack `.webm` siblings and silently fail to load in Chromium (Howler picks `.webm` first, no fallback to `.mp3` on a load error).

**Investigated 2026-08-09, no code change needed — closing without a plan.** Verified live in-browser and the hypothesis does not hold:

- The upgrader bundle's Howl instances are each configured with a single `.mp3` source (`/keydrop/web/KD/static/sounds/upgrader-{tick,won,lost}.mp3?v4`) — no `.webm` entry in the source list at all, unlike the case-opening bundle F-03 fixed. Confirmed via `Howler._howls` in a live session: all three report `state: "loaded"`.
- Direct `HEAD` requests confirm the `.mp3` files return 200; `.webm` variants genuinely don't exist (404) but are never requested by this bundle, so the F-03-style failure mode (webm picked first, no fallback) doesn't apply here — there's nothing to fall back from.
- The existing automated test `tests/browser/fidelity.spec.js` ("upgrader sound: a forced win/loss plays the tick and won/lost sounds") reliably drives a real stake → target → forced-random → click cycle via Playwright and already passes on every `npm run verify` run this session — `.play()` is confirmed called with the correct, distinct sound file for both outcomes.

Conclusion: the `upgrader-sound` change (implemented 2026-08-07, before this backlog triage session started) already fixed the real underlying bug — a response-shape mismatch that made every outcome (win or lose) play the "lost" sound, 100% reproducibly. The user's note describes that pre-fix behavior. Sound loading, distinctness, and correct win/loss routing are all already correct today; no further code change is needed. Left `status: implemented` with no `plan.md` — the desired end state was already true when checked, so there was nothing to build.
