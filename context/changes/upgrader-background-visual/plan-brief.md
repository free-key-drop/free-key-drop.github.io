# Upgrader Empty-Slot Icon — Plan Brief

> Full plan: `context/changes/upgrader-background-visual/plan.md`

## What & Why

The upgrader's empty "pick an item" slots show a generic person-silhouette icon — a leftover from a generic missing-photo fallback, never tailored to this specific spot. The user asked for something that doesn't look out of place once real items get placed there.

## Starting Point

Traced the complaint to the actual source: not the center background (checked — it's an unrelated, fine abstract gradient), but the `item-placeholder.svg` graceful-missing-art fallback, whose own code comment admits it was added generically without checking how it looks in this specific context.

## Desired End State

Both empty item-selection slots show a card-outline-with-plus-sign glyph instead of a person icon — reads as "click to add an item," fitting the context.

## Key Decisions Made

| Decision | Choice | Why (1 sentence) | Source |
| --- | --- | --- | --- |
| Replacement style | Card outline + plus sign, not a blur | Confirmed with the user — the icon should tell you what to do here, not just fade into the background | Plan (user-confirmed) |

## Scope

**In scope:** One SVG file's content, used only by the upgrader's two empty item slots.

**Out of scope:** The center background image (already fine), any other missing-art placeholder on the site.

## Architecture / Approach

One file: `public/keydrop/web/KD/static/images/placeholders/item-placeholder.svg`. Confirmed via a full bundle sweep that this asset is upgrader-only — no risk to any other page.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Redesign the SVG | New "add item" glyph in both empty slots | Very low — one static asset, isolated to one page |

**Prerequisites:** None.
**Estimated effort:** Trivial.

## Open Risks & Assumptions

- None of note.

## Success Criteria (Summary)

- Both empty item slots show the new card+plus glyph instead of a person icon
- Nothing else about the upgrader page's layout or behavior changes
