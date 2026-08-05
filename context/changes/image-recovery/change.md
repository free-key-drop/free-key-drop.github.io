---
change_id: image-recovery
title: Recover missing item artwork from public sources instead of accepting placeholders
status: implementing
created: 2026-08-05
updated: 2026-08-05
archived_at: null
---

## Notes

Roadmap S-13. Reopens a decision the roadmap parked as settled: *"Recovering the missing images from any source — the origin CDN is verifiably dead."*

That was true about the origin and false as a conclusion. The origin is dead, but the **identity** of every missing image survived in the drop tables. Each item carries `fullTitle` — `"AK-47 | Wild Lotus"` for skins, `"Cyberpunk 2077"` for game keys — and those are addressable against public sources that are very much alive.

This change does not eliminate the gap; it shrinks it. `graceful-missing-art` (S-05) remains the fallback for whatever cannot be recovered, and remains a prerequisite rather than a competitor.
