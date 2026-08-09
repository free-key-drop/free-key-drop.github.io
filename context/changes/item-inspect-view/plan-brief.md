# Item Inspect Popup — Plan Brief

> Full plan: `context/changes/item-inspect-view/plan.md`

## What & Why

Add a click-to-inspect popup showing an item's price, rarity, and (where relevant) drop chance — for case-contents items and inventory items. Bonus: this also fixes two currently-broken interactions, not just adds a feature — case-contents item clicks today either 404 (skins, a dead real-site URL) or do nothing (game keys); inventory item clicks do nothing at all.

## Starting Point

No item-detail modal exists anywhere in the archive to adapt — this is genuinely new UI. But the site already loads a modal library (MicroModal) on every page and has several real modals to copy the exact dark-theme chrome from, and every item already carries all the data the popup needs (title, price, rarity color, drop chance). No new data capture, no new CSS system — just new wiring on top of what's already there.

## Desired End State

Clicking an item in a case's contents grid, or an item in your inventory, opens a popup styled like the site's own modals, showing that item's name, price, rarity color, and (for case-contents items) drop chance.

## Key Decisions Made

| Decision | Choice | Why (1 sentence) | Source |
| --- | --- | --- | --- |
| Popup vs. subpage | Popup | Confirmed with the user — faster, no page-leave | Plan (user-confirmed) |
| Which surfaces | Case-contents grid + inventory | Confirmed with the user — both selected; post-open reveal panel explicitly excluded (untouched third-party bundle, riskier to intercept) | Plan (user-confirmed) |
| Visual style | Reuse the site's real existing modal chrome (MicroModal, `.modal__container`, real CSS classes) | Matches this project's "the archive already has it, adapt don't invent" philosophy; no new design system needed | Plan |

## Scope

**In scope:** A shared inspect-popup component; wiring it to case-contents item clicks (also fixes the currently-dead links there) and inventory item clicks.

**Out of scope:** The post-open reveal panel, a separate subpage, wear-condition float/StatTrak data (never captured in the archive).

## Architecture / Approach

One shared popup function in `simulator.js`, reused from two call sites: a delegated click interceptor on case-contents grids (Phase 1), and a direct click handler added to `kd-account.html`'s existing card-building code (Phase 2). Both surfaces already have all the data the popup needs on the item objects they already hold.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Modal + case-contents wiring | Popup works on case pages, fixes the dead-link click | Medium — new UI component, but built from real existing modal markup, verified on both skins and game-key item shapes |
| 2. Inventory wiring | Popup also works on the inventory page | Low — same shared modal, simpler data (no wear-condition branching), main risk is not breaking the existing Sell button |

**Prerequisites:** None.
**Estimated effort:** Medium — the largest change in this backlog, but well-scoped by reusing existing chrome and data.

## Open Risks & Assumptions

- Resolving a clicked case-contents card back to its underlying item object assumes DOM render order matches the `__case.items` array order — verified live during Phase 1 rather than assumed.

## Success Criteria (Summary)

- Every case-contents item and every inventory item can be clicked to see its details in a correctly-styled popup
- Case-contents clicks no longer attempt a dead navigation
- The inventory Sell button keeps working independently of the new click behavior
