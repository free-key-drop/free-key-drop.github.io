---
change_id: offline-asset-integrity
title: Make the mirror render correctly with no network — fonts, asset bases, sounds
status: implementing
created: 2026-08-04
updated: 2026-08-05
archived_at: null
---

## Notes

Roadmap F-03. Every existing slice verifies *state* — balance moved, item recorded, endpoint matched. None verifies that the page still looks and sounds like keydrop. This change closes the asset half of that gap; `verification-harness` Tier 4 closes the behaviour half.

Measured 2026-08-04: 10 `@font-face` rules load Cairo and Catamaran from `fonts.gstatic.com` with no local copy, so every page currently renders in a fallback typeface offline. Three asset bases still point at the dead live CDN even though the files sit in the mirror. Seven page-background images and four upgrader graphics are absent entirely.
