---
change_id: upgrader-target-validation-bug
title: "Fix backwards upgrader error: expensive target wrongly rejected as \"cheaper\""
status: implementing
created: 2026-08-09
updated: 2026-08-09
archived_at: null
---

## Notes

Title: Upgrader throws "You can't upgrade to a cheaper skin" when staking a cheap item against an expensive target — backwards validation message/logic

Context from user's notes (raw, Polish):
- "błąd jak mam tani przedmiot i mega drogi w upgraderze to jest kominkat: You can't upgrade to a cheaper skin" — bug: when the player has a cheap item and picks a mega-expensive target in the upgrader, it errors with "You can't upgrade to a cheaper skin" — nonsensical, since upgrading cheap→expensive is exactly what the upgrader is for.

This is change #4 of the 12-item backlog triaged against the already-implemented roadmap (`upgrader`, S-08, is already status: implemented). Prioritized fourth — blocks a core, frequently-used feature.

Related already-implemented changes: `upgrader` (S-08, the chance formula and settlement logic this bug lives in — recovered verbatim from the bundle per its plan: `chance = min((stake × (1 − kdp)) / targetValue, maxChance)`), `upgrader-sound`, `upgrader-target-validation-bug` items 5-7 from the same backlog batch (upgrader-sound-fidelity, upgrader-skins-only, upgrader-background-visual) are separate, not-yet-started changes touching the same page — expect to re-read this change's diff before starting any of those, to avoid duplicate/conflicting edits to `simulator.js`'s upgrade-handling code.

Needs research into `simulator.js`'s upgrade-handling code and `Upgrader.html`'s bundle to find exactly where this message originates and what condition triggers it incorrectly before planning.
