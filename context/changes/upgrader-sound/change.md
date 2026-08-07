---
change_id: upgrader-sound
title: Upgrader sound
status: implemented
created: 2026-08-07
updated: 2026-08-07
archived_at: null
---

## Notes

<!-- Free-form notes for this change: links, ad-hoc context, decisions that don't belong in research/frame/plan. -->

**Phase 3 deviation (2026-08-07):** Phase 3 was scoped test-only, but writing the first UI-driven upgrader spec surfaced a genuine defect that no prior test could see: `simulator.js`'s `handleUpgrade` returned `{status, data:{status, upgrade, winner_id, user}}`, but `upgrader.bundle.js` reads `result.upgrade` / `result.winner_id` / `result.user` off the *root* of the fetch response, never through a `.data` wrapper. Every prior upgrader test (`upgrader.spec.js`) drove the endpoint directly and asserted on `result.data.*`, so this never surfaced — the real UI silently showed "LOST" and played `upgrader-lost` on every outcome, win or lose, 100% reproducibly (confirmed with both forced and natural rolls, wins and losses alike). Fixed by adding the same fields at the response root in `simulator.js` alongside the existing (untouched) `data.*` copy, so `upgrader.spec.js`'s 12 existing tests keep passing unchanged (verified) while the bundle's own root-level read now gets the correct value. No formula, parameter, tolerance, or test assertion in `upgrader.spec.js` was changed — only `simulator.js`'s response shape gained root-level duplicates. This is the same "correcting a shape is expected" allowance `upgrader.spec.js`'s own header comment already anticipates for exactly this kind of real-UI-driven correction.
