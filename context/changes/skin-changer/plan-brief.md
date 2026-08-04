# Skin Changer — Plan Brief

> Full plan: `context/changes/skin-changer/plan.md`
> Research: `context/changes/skin-changer/research.md`

## What & Why

Let the player swap owned skins for different ones of comparable value. Covers FR-024.

This slice was recorded as **blocked** — its backing service was never scraped. A pass into the 197KB bundle recovered the full contract, so it is now plannable. It remains the most reconstructive slice on the roadmap and the first candidate to drop under scope pressure.

## Starting Point

`skin-changer.html` carries a config object but **does not load its own bundle** — it loads `vendor`, `commons`, and `livedrop` only, while `skinChanger.97e2b7d90f39f04d0ad4.bundle.js` sits unreferenced on disk. The service it talked to (`key-drop.io:3000`) was never captured, but the client that called it shipped complete, so reading the caller recovered the contract without ever seeing the server.

## Desired End State

The page loads its bundle, lists your inventory and a catalogue of swap targets, enforces the value constraint, and completes a swap through the asynchronous order flow the real client expects.

## Key Decisions Made

| Decision              | Choice                                                     | Why (1 sentence)                                                                       | Source   |
| --------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------ | -------- |
| Mechanic              | Deterministic swap bounded at `target ≤ source × 1.1`        | Recovered verbatim from the bundle — there is no chance, no roll, no house edge.          | Research |
| Auth                  | Stub the same-origin `/token`; accept any Bearer value        | `/token` is a **relative** path on the captured origin, and the bundle never inspects the token. | Research |
| Constraint enforcement | Re-checked at order creation, not only in the UI filter       | A client-side-only check lets a crafted request swap cheap for expensive.                 | Plan     |
| Order flow            | Honour create-then-poll even though the outcome is instant     | Returning a completed order without supporting the poll leaves the state machine waiting.  | Plan     |
| Swap history          | Not recorded                                                   | `opening-history-stats` covers case openings; extending it is out of scope here.          | Plan     |

## Scope

**In scope:**
- Referencing the existing bundle from the page
- Serving `/token`, `/UserInventoryItem`, `/InventoryItem`, `createOrder`, and both order-status paths
- Enforcing the ×1.1 value bound atomically
- Pagination, search, and filtering on the target catalogue

**Out of scope:**
- Any real service; restyling the page; adding chance to the swap
- Recording swaps in history; the shared dead socket (that's S-09)

## Architecture / Approach

Five API paths plus `/token` route through the interception layer S-01 established. Two read from the S-07 inventory, one is a catalogue derived from known items, and two model an order that settles immediately but is *reported* through the polling lifecycle the client expects — minting an order id and answering polls for it.

## Phases at a Glance

| Phase                                      | What it delivers                             | Key risk                                                             |
| ------------------------------------------ | --------------------------------------------- | ------------------------------------------------------------------------ |
| 1. Load bundle; serve inventory + catalogue | The page runs its feature with real data       | Bundle load order breaking the inline `__skinChanger` config assignment |
| 2. The swap order flow                      | Swaps validate, settle, and report correctly    | Non-atomic settle destroys skins for nothing, or mints a free item      |

**Prerequisites:** `inventory` (S-07) — there is nothing to swap without it.
**Estimated effort:** Medium. Sequenced last.

## Open Risks & Assumptions

- **The async order lifecycle is the only non-synchronous flow in the project**, so it's the one piece that needs a shape nothing else has.
- Response field names are partially inferred (`title`, `subtitle`, `price`, `inventoryUsdRate`, `withdrawUsdRate`). This is ordinary implementation discovery — wiring the bundle in and observing what it reads resolves it.
- `selectedInventoryItems` is plural and values are summed, so multi-select on the source side is assumed.
- Display strings in the page config are unreliable (a Polish string leaks into the English block), but the API contract came from code, not config.

## Success Criteria (Summary)

- The page renders its real UI with your inventory and a filterable, paginated target catalogue.
- A valid swap consumes the sources and adds the target; one above ×1.1 is refused even if the UI filter is bypassed.
- The result reports through the poll cycle rather than hanging, and no request reaches `key-drop.io`.
