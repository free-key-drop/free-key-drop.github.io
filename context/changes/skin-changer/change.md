---
change_id: skin-changer
title: Reverse-engineer the skin-changer API and simulate it
status: implementing
created: 2026-08-04
updated: 2026-08-07
archived_at: null
---

## Notes

Roadmap S-12. No longer blocked — a 2026-08-04 follow-up pass into the 197KB `skinChanger` bundle recovered the full contract (five API paths, same-origin stubbable `/token` auth, a deterministic ×1.1 value-swap mechanic with no chance model). See `research.md`. `plan.md` is written: Phase 1 wires the bundle in and serves inventory/catalogue; Phase 2 implements the swap order flow. Ready for `/10x-implement skin-changer`.
