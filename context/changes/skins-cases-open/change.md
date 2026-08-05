---
change_id: skins-cases-open
title: Fix case opening on all 87 CS:GO skin pages
status: implementing
created: 2026-08-04
updated: 2026-08-05
archived_at: null
---

## Notes

Roadmap S-01 — the north star. Root cause is known: simulator.js intercepts only /game/cases/open, but skins pages declare endpoints.open = '.../en/skins/open', so the call escapes to the dead network and the UI shows 'Something went wrong'. Must generalise across all endpoints, not special-case one URL. XHR is also unpatched.
