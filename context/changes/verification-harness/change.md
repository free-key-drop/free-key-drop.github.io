---
change_id: verification-harness
title: "Add npm run verify: page audit, browser open-a-case test, and settlement specs"
status: implementing
created: 2026-08-04
updated: 2026-08-05
archived_at: null
---

## Notes

Roadmap F-02. The enabler for unattended /10x-implement runs. Three tiers: structural audit across en/, Playwright asserting a case actually opens and the balance moves, and a settlement tier holding the wallet-arithmetic specs for hidden-admin-panel (S-04) and upgrader (S-08). Scoped to en/ only.

Tier 3 added 2026-08-04: those two slices had no automated verification path at all, and both carry money risk. Their specs live here, ahead of the features, so neither slice grades its own work. Specs declare an owning change and report as pending until that change is implemented, which also stops the known-red affordability test from pinning `verify` non-zero forever.
