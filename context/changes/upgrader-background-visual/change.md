---
change_id: upgrader-background-visual
title: Replace the upgrader's empty-slot person icon with an "add item" glyph
status: implementing
created: 2026-08-09
updated: 2026-08-09
archived_at: null
---

## Notes

Title: Upgrader's "choose an item" empty slots show a generic person-silhouette icon, should show something item-selection-appropriate instead

Context from user's notes (raw, Polish):
- "powinna być inna emotka jakby in background jeśli chodzi o upgradera. Albo taki lekki blur albo cos bo emoji postaci slabo wyglada jeslsi tu itemy kładziemy" — should be a different icon in the background of the upgrader, or a light blur or similar, because the character emoji looks bad when items get placed there.

This is change #7 of the 12-item backlog triaged against the already-implemented roadmap. Prioritized seventh — cosmetic, low risk.

**Root cause found 2026-08-09**: not the upgrader's center background (`upgrader-center-bg.png`, confirmed a plain abstract gradient with no figure) — the actual target is the "Choose your item" / "Choose item" empty-state placeholder shown in both item-selection slots before anything is picked. It renders `item-placeholder.png`, which `simulator.js`'s graceful-missing-art system (S-05) already intercepts and rewrites to a local SVG (`web/KD/static/images/placeholders/item-placeholder.svg`, `simulator.js:339`) — a generic circle+shoulders "person avatar" icon. That SVG's own code comment admits it was "added defensively... not empirically verified in-browser" during S-05, i.e. nobody actually looked at how it reads in the upgrader's specific "pick an item" context — a reasonable generic choice at build time that doesn't fit here.

Scope, confirmed with the user: replace this one SVG with a card-outline-plus-plus-sign "add an item" glyph, not a blur.

Related already-implemented changes: `graceful-missing-art` (S-05, owns the placeholder SVG this change edits), `upgrader` (S-08, the page this affects).
