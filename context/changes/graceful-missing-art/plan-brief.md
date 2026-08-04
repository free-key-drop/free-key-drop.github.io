# Graceful Missing Artwork — Plan Brief

> Full plan: `context/changes/graceful-missing-art/plan.md`
> Research: `context/changes/graceful-missing-art/research.md`

## What & Why

601 referenced images are missing and the keydrop CDN is verifiably dead, so they can never be recovered. This change makes the fallback carry each item's real name and rarity colour instead of a generic mislabelled card. It enforces the PRD guardrail that no case may show a broken state — and with 96% of game-key covers absent, the placeholder *is* the visual experience for a whole case category.

## Starting Point

A fallback exists but is miscalibrated: every missing image renders as a navy card labelled **"Game Key"** in gold — including CS:GO skins, which are most of the archive. The renderer takes only a title string, so rarity and price are discarded, and the error handler often can't even find a title. Coverage is 75% for skin icons and just 4% for game-key covers.

## Desired End State

Any item with missing artwork renders as a card showing its real name and rarity colour, so a reveal stays meaningful and legible. Nothing renders blank or broken.

## Key Decisions Made

| Decision              | Choice                                          | Why (1 sentence)                                                                       | Source   |
| --------------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------ | -------- |
| Recover the art?      | No — permanent fallback                           | Origin CDN returns 403 / connection-refused; recovery is impossible.                       | Research |
| Fix location          | Close the data gap, don't rewrite the renderer     | The renderer is fine; it's simply called without the item in scope.                        | Research |
| Lookup key            | The **post-rewrite** localised URL                 | By the time an image errors its `src` is already rewritten, so the original URL never matches. | Plan     |
| Rarity source         | `items[].color` — a closed set of six values       | Colour is what a player reads first on a drop, so it keeps the reveal meaningful without art. | Research |
| Output form           | Inline data URI, no files on disk                  | Keeps the fallback network-free and self-contained.                                        | Plan     |

## Scope

**In scope:**
- A URL-to-item map built where `__case` is assigned
- A placeholder renderer using real title plus rarity colour, degrading neutrally on unknown values
- Wiring the error handler to resolve items, including images injected after load

**Out of scope:**
- Recovering artwork from any source
- Restyling pages, the spinner, or keydrop components
- Drop logic, wallet, or interception changes
- Non-English locales

## Architecture / Approach

The `__case` setter already rewrites each item's image URL to a local path and holds the full item at that moment — so recording a URL-to-item map there gives the error handler everything it needs. When an image fails, the handler resolves it and draws a rarity-coloured card, falling back to today's title sourcing for non-item images like banners.

## Phases at a Glance

| Phase                        | What it delivers                                          | Key risk                                                            |
| ---------------------------- | ---------------------------------------------------------- | ---------------------------------------------------------------------- |
| 1. Rarity-aware placeholders  | Real names and rarity colours wherever art is missing       | Keying the lookup on the pre-rewrite URL, so it never resolves        |

**Prerequisites:** `static-serve-baseline` (F-01).
**Estimated effort:** Small — one file, one phase. Fully parallel with every other slice after F-01.

## Open Risks & Assumptions

- The fallback must look deliberate **at high density** — on a game-key page a wall of these cards is the normal state, not an exception.
- The existing `data:` re-entry guard must be preserved or a failing placeholder loops.
- Assumes the six known rarity values cover all items; the renderer still degrades neutrally for anything unexpected.
- Placeholder generation happens on demand, so it must stay cheap enough not to affect spin smoothness.

## Success Criteria (Summary)

- A missing-art item shows its real title and a rarity colour, and no skin is ever labelled "Game Key".
- A game-key case page reads as an intentional design rather than a broken one.
- Winning an item with no artwork still produces a meaningful reveal.
