---
date: 2026-08-04
researcher: Claude (Opus 5)
git_commit: 5354dc8
branch: main
repository: free-key-drop.github.io
topic: "The skin-changer API contract, recovered from its bundle"
tags: [research, codebase, skin-changer, reverse-engineering, unblocked]
status: complete
last_updated: 2026-08-04
last_updated_by: Claude (Opus 5)
---

# Research: Skin changer (S-12)

> **Status change 2026-08-04:** this slice was initially recorded as **blocked**, on the grounds that its service (`key-drop.io:3000`) was never scraped and its contract existed only inside a 197KB minified bundle. A follow-up pass into that bundle recovered the full contract. **The slice is no longer blocked.**

## Research Question

Can the skin changer be simulated locally, given that its backing service was never captured?

## Summary

Yes. The bundle turned out to be far more legible than the page config suggested. Five API paths, the auth mechanism, the core constraint, and the order lifecycle were all recovered.

The most important finding is that **the skin changer is not a gamble**. It is a deterministic swap: you exchange items you own for one item worth at most `1.1×` their value. There is no chance calculation, no roll, and therefore no probability model to infer — which was the main reason the slice looked unplannable.

The second important finding is that **authentication is same-origin and trivially stubbable**: the JWT comes from a relative `/token` endpoint on `key-drop.com`, not from the uncaptured service.

## Detailed Findings

### The complete API surface

Two URL builders resolve against `window.__skinChanger.API_BASE_URL` (defaulting to `https://key-drop.io:3000`):

```js
N = window.__skinChanger.API_BASE_URL || "https://key-drop.io:3000"
T = (path)          => new URL(path, N).toString()
S = (path, params)  => new URL(path, N) + appended query params
```

All five paths, enumerated exhaustively from the bundle:

| Path | Method | Params | Purpose |
| --- | --- | --- | --- |
| `/UserInventoryItem` | GET | `currency` | The player's own items |
| `/InventoryItem` | GET | `itemsPerPage`, `page`, `text`, `minPrice`, `maxPrice`, `currency`, `exterior[]`, `feature[]`, `rarity[]`, `type[]`, `order` | Catalogue of swappable targets — paginated, searchable, filterable |
| `/SkinsChanger/createOrder` | POST | `currency` | Start a swap |
| `/SkinsChanger/latestOrderStatus` | GET | — | Most recent order |
| `/SkinsChanger/orderStatus/{id}` | GET | — | Poll a specific order |

All five send `Authorization: Bearer <jwt>`.

### Auth is same-origin

```js
getUserToken: function () { return fetch("/token").then(t => t.text()) }
```

**Relative path** — this hits `key-drop.com`, the origin the archive *did* capture, not the uncaptured service. So the token endpoint is interceptable exactly like every other endpoint in the project, and the Bearer value can be any string the stub mints. The bundle passes the token through without inspecting it.

### The mechanic: a bounded deterministic swap

```js
D = (t, e) => t * e
Z = (t) => t.withdrawUsdRate <= D(t.inventoryUsdRate, t.topMultiplier)
          && t.inventoryUsdRate > 0
          && t.withdrawUsdRate > 0
```

> **A swap is valid when `withdrawValue ≤ inventoryValue × topMultiplier`**, with `topMultiplier = 1.1` from the page config, and both sides strictly positive.

The same expression drives the UI's max-price filter:

```js
{ type: "FILTERS_MAX_PRICE_CHANGE",
  price: round(D(t.inventoryUsdRate, t.topMultiplier), 4) }
```

No chance, no roll, no house edge. This is the sharpest contrast with the upgrader, where `kdp` and `maxChance` define a probability. Here the outcome is determined entirely by the value constraint.

### The order lifecycle is asynchronous

Unlike every other feature in this project, a swap is not resolved by a single response. The flow is `createOrder` → poll `orderStatus/{id}` until it settles. Observed terminal states in the bundle: `pending`, `success`, `failed`, `error`.

This is the one genuinely novel piece of behaviour the slice introduces — everything else in the simulator is synchronous.

### State machine and item shape

The UI is an XState machine (`SkinChangerMachine`) whose context carries `jwt`, `currency`, `topMultiplier`, `initialInventoryItems`, `currentInventoryItems`, `selectedInventoryItems`, and paginated withdraw items. Its client-side search index is built on `title` and `subtitle`; values are read as `inventoryUsdRate` and `withdrawUsdRate`, with items carrying `price`.

The page config supplies the weapon-type taxonomy used by the `type[]` filter: rifle, sniper-rifle, pistol, and others.

### The page does not load its own bundle

`skin-changer.html` loads `vendor`, `commons`, and `livedrop` — **not** `skinChanger.97e2b7d90f39f04d0ad4.bundle.js`, which sits unreferenced on disk at 197KB. The page mentions the name only in its config object. So the bundle must be wired in as part of this slice; this remains reconstruction rather than pure restoration.

### Config reliability

A Polish string leaks into the English `lang` block (`'Skin {title} nie jest już dostępny do wymiany'`). The page configs were maintained by hand, so display strings should be treated as approximate — but this does not affect the API contract, which came from code.

## Code References

- `public/keydrop/web/KD/jsm/skinChanger.97e2b7d90f39f04d0ad4.bundle.js` — `N`, `S`, `T` (URL builders); `D`, `Z` (swap constraint); `getUserToken`; the five API paths; `SkinChangerMachine`
- `public/keydrop/en/skin-changer.html` — `__skinChanger` config; note the absent bundle reference
- `context/changes/upgrader/research.md` — the contrasting mechanic (chanced, not deterministic)
- `context/changes/inventory/plan.md` — supplies the items a swap operates on

## Architecture Insights

- **"Never scraped" turned out not to mean "unknowable".** The service was uncaptured, but the client that talked to it shipped complete. Reading the caller recovered the contract without ever seeing the server. Worth remembering before declaring anything blocked here.
- **Deterministic mechanics are cheaper to simulate faithfully than chanced ones.** With no probability to infer, correctness is a value comparison — far easier to verify than the upgrader's distribution.
- **Same-origin auth was the lucky break.** Had `/token` pointed at the uncaptured host, the JWT would have been a genuine wall.
- **The async order flow is the real novelty**, and the only part of this slice that needs a shape the rest of the simulator does not already have.

## Open Questions

1. **Exact response field names for `/UserInventoryItem` and `/InventoryItem`.** Partially inferred: items carry `title`, `subtitle`, `price`, and value is read via `inventoryUsdRate` / `withdrawUsdRate`. Owner: builder. Block: no — ordinary implementation discovery, resolvable by wiring the bundle in and observing what it reads.
2. **Does a swap consume all selected inventory items, or one?** The machine tracks `selectedInventoryItems` (plural) and values are summed, implying multi-select. Owner: builder. Block: no.
