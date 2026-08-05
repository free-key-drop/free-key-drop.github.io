---
change_id: wallet-session-integrity
title: Enforce affordability and render balance in the real page header
status: impl_reviewed
created: 2026-08-04
updated: 2026-08-05
archived_at: null
---

## Notes

Roadmap S-03. FR-005 is currently unimplemented — the simulator deducts and clamps at zero rather than refusing the open. Balance renders in an injected floating div overlapping the header instead of the site's own element, breaking the 1:1 guardrail. FR-008 (persistence) already works via localStorage and needs regression coverage, not new code.
