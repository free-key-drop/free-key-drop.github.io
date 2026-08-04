---
date: 2026-08-04
researcher: Claude (Opus 5)
git_commit: 5354dc8
branch: main
repository: free-key-drop.github.io
topic: "How missing artwork is handled today and what data exists for a better fallback"
tags: [research, codebase, assets, placeholder, rarity, simulator]
status: complete
last_updated: 2026-08-04
last_updated_by: Claude (Opus 5)
---

# Research: Missing artwork fallback (S-05)

## Research Question

601 referenced images are absent and the origin CDN is dead. What does the current fallback do, why does it look wrong, and what data is available to make it right?

## Summary

A fallback already exists but is **miscalibrated**: it renders every missing image as a navy card labelled "Game Key" in gold — including CS:GO skins, which are the majority of the archive. It also ignores the rarity colour that every item already carries.

All the data needed for a good fallback is present in `window.__case.items`: each item has `title`, `fullTitle`, `price`, `platform`, and a `color` rarity band. The gap is that the error handler that builds the placeholder does not have the item in scope — it only sees the `<img>` element.

## Detailed Findings

### Measured gap (unique assets, not references)

| Asset class                     | Referenced | Present | Missing | Coverage |
| ------------------------------- | ---------- | ------- | ------- | -------- |
| `csgo_icons/` (CS:GO skins)     | 785        | 589     | 196     | 75%      |
| `images/games/` (game-key covers) | 158      | 6       | 152     | **4%**   |

The game-key cases are the visually broken ones — nearly every cover is missing, which is why those pages render as rows of grey boxes.

Origin CDN checked live on 2026-08-04: `cdn.key-drop.com` → **403**, `image.key-drop.com` → **connection failed**. Recovery from origin is impossible; this fallback is the permanent answer.

### The current placeholder is hardcoded for one case type

`placeholderSvg(title)` (lines 64-69) emits a fixed SVG: `#132340` navy background, `#f0c040` gold title text, and a hardcoded second line reading **"Game Key"**. It takes only a title string — no rarity, no price, no platform.

The error handler that calls it (lines 76-85) sources the title from `img.alt` or a `[data-title]` ancestor, falling back to an empty string. So a missing CS:GO skin renders as an untitled or partially-titled navy card labelled "Game Key".

### Rarity data is present and well-distributed

Measured across all 101 case pages (`items[].color`):

| Colour   | Items |
| -------- | ----- |
| `red`    | 717   |
| `pink`   | 584   |
| `violet` | 570   |
| `gold`   | 471   |
| `blue`   | 280   |
| `gray`   | 13    |

Six values, closed set. These are keydrop's rarity bands and map directly onto the colour treatment the real site uses, so a rarity-tinted placeholder reads as intentional rather than as a failure state.

### The wiring gap

`simulator.js` already intercepts `__case` assignment (line 113) and rewrites every item's `cover`/`icon`/`photo` to a local path. At that moment it holds the full item — title, colour, price. But `patchImgElement` attaches a generic `error` listener that closes over only the element.

The natural fix is to carry the item's data onto the element (or into a lookup keyed by the localised URL) at `__case` assignment time, so the error handler can build a properly-typed placeholder. The localised URL is a good key because it is exactly what the `<img>` will end up requesting.

### Images arrive asynchronously

The bundle injects item images after load; `startImageObserver()` (lines 92-109) runs a `MutationObserver` on the document root watching `childList`, `subtree`, and `src` attribute changes. Any solution must work for observer-caught images, not just those present at `DOMContentLoaded` — the spinner's reel items are all injected.

### Guard against replacement loops

The existing handler checks `if (!/^data:/.test(cur))` before substituting, so a failing placeholder cannot retrigger itself. Preserve that guard.

## Code References

- `public/keydrop/simulator.js:64-69` — `placeholderSvg()`; hardcoded navy/gold and the "Game Key" literal
- `public/keydrop/simulator.js:71-86` — `patchImgElement()`; the `error` listener and title sourcing
- `public/keydrop/simulator.js:88-90` — `patchAllImages()` sweep
- `public/keydrop/simulator.js:92-109` — `MutationObserver` for injected images
- `public/keydrop/simulator.js:112-128` — `__case` setter; where full item data is in scope
- `public/keydrop/simulator.js:50-62` — `localImageUrl()`; produces the URL that would serve as a lookup key
- `context/foundation/archive-recon.md` §Assets — measured coverage and CDN status

## Architecture Insights

- **This is a data-plumbing problem, not a design problem.** The renderer is fine; it is simply called without the information it needs. The item data and the failing element are both available, just not at the same moment.
- **The fallback is load-bearing for a PRD guardrail**, not cosmetic polish: *"no case silently fails or shows a broken state."* With 96% of game-key covers absent, the placeholder *is* the visual experience for an entire case category.
- **Rarity colour is the highest-value signal to surface.** In the real product the colour band is what a player reads first when an item drops; preserving it keeps the reveal meaningful even without artwork.

## Historical Context (from prior changes)

- `context/changes/simulator-skins-nav/plan.md` §"What We're NOT Doing" — *"Downloading CS:GO item images (they are served by `csgo_icons` local files already intercepted by simulator.js)"*. That assumption held for 75% of skins but not for the remaining 196, and not at all for game-key covers.

## Open Questions

None blocking. Whether to key the item lookup by localised URL or to stamp data attributes onto the element is a plan-level implementation choice.
