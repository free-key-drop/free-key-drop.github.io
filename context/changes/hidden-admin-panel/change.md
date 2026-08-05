---
change_id: hidden-admin-panel
title: Add hidden admin page for balance set, top-up, and reset
status: impl_reviewed
created: 2026-08-04
updated: 2026-08-05
archived_at: null
---

## Notes

Roadmap S-04. New standalone page at a secret path, no login. Writes the same localStorage key the simulator reads (kd_balance). Storage key and rounding rule must match simulator.js exactly or the no-phantom-deduction guardrail breaks at the seam.
