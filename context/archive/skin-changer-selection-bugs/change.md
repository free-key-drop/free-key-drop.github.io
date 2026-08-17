---
change_id: skin-changer-selection-bugs
title: Investigate suspected Skin Changer selection bugs (closed — false alarm)
status: archived
created: 2026-08-08
updated: 2026-08-08
archived_at: 2026-08-08
---

## Notes

Opened while closing out `skin-changer`'s (S-12) remaining manual verification checkboxes,
which had been left unticked despite the change being marked `implemented`. First-pass browser
testing looked broken: a stuck loading spinner on item selection, a trade-value display that
didn't match the item's real price, and a picker that looked disabled after a swap.

**Root-caused and closed as a false alarm — no code defect.** All three symptoms were artifacts
of testing too fast against the bundle's own animated "count up" number component
(`he.Z`/`render:(0,h.L6)()` in `skinChanger.97e2b7d90f39f04d0ad4.bundle.js`), which takes several
seconds to settle:

1. The "stuck spinner" was the item's hover/selecting affordance mid-transition — a slower,
   deliberate click on the item image (rather than an accessibility-tree element ref, which can
   land on a different sub-node) selected it immediately and cleanly.
2. The "wrong" trade value (PLN 8.81 vs. a real PLN 16.55) was the animated counter caught
   mid-count — confirmed by re-reading the same element repeatedly, watching it climb 6.84 →
   13.02 → 16.03 → settle at exactly 16.55, the item's real price fetched fresh via
   `/UserInventoryItem`.
3. The "disabled after success" state was misdiagnosed: a generic `.opacity-50.pointer-events-none`
   selector matched the "Trade skins" submit button (correctly disabled with nothing selected),
   not the item grid — the more specific `.transition-opacity.duration-500.opacity-50
   .pointer-events-none` grid wrapper was enabled on a fresh load.

A full, deliberately-paced swap cycle (select source → select target, both auto-filtered to the
×1.1 bound → submit → poll → success) completed correctly end to end, verified against
`localStorage`'s `kd_inventory`: the source item was removed and the target item added with the
right price. An out-of-bound trade attempted directly against `/SkinsChanger/createOrder` was
cleanly refused with `"Trade value exceeds the allowed bound"`, matching the automated coverage
already in `skin-changer/plan.md` Phase 2.

The real remaining gap was `skin-changer/plan.md`'s manual checkboxes never having actually been
ticked — done now, in that change's own plan, not here.
