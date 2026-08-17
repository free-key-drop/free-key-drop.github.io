# Account History View — Plan Brief

> Full plan: `context/changes/account-history-view/plan.md`

## What & Why

Right now, selling an item makes it vanish from My Account entirely — there's no permanent record. The upgrader is worse: it never writes to history at all, so staked and won items leave no trace whatsoever. This makes the item grid a true permanent record — held, sold, or staked, nothing disappears — and adds the real triangle-pattern background decoration from the actual key-drop site.

## Starting Point

`kd_history` today only gets entries from case-opens and the daily free case. The upgrader touches only `kd_inventory` (silently). Selling touches only `kd_inventory` too. `kd-account.html`'s grid reads current inventory only, so a sold item's card is deleted from the DOM the moment it's sold.

## Desired End State

My Account's grid shows everything ever won, paginated, newest first. Held items work exactly as today (Sell button, price). Sold items stay visible with a green "SOLD — $X.XX" tag. Items staked into an upgrade stay visible with a pink "UPGRADE" tag. A won upgrade target shows up as a new item, same as a case win. A subtle triangle decoration sits behind the profile card.

## Key Decisions Made

| Decision | Choice | Why (1 sentence) | Source |
| --- | --- | --- | --- |
| Badge language | Reuse real site's badges (green RECEIVED / pink UPGRADE) + new SOLD tag | Matches the actual key-drop badge language from the screenshots | Plan |
| Sold items | Stay forever, no cap | Matches "preserve the history always" literally | Plan |
| Staked items | Generic "UPGRADE" tag, not win/loss-aware | Matches the real site's badge simplicity | Plan |
| Large history | Paginate with "Show more" | Reuses the exact pattern already proven in the admin panel's history view | Plan |
| Sold price | Shown on the card ("SOLD — $12.40") | Exact, since prices are immutable once recorded | Plan |
| Sell scope | Total held value / Sell all stay held-items-only | The only behavior that makes sense — unchanged from today | Plan |
| Triangle placement | Behind the profile card only | Matches how the real site actually uses this asset (a modal accent, not page-wide texture) | Plan |

## Scope

**In scope:**
- A one-time-settable `disposition` field on history entries (sold / staked)
- Upgrader writes history for the first time (staked marks + won-target entries)
- Sell/Sell-all mark disposition at the moment of sale
- Item grid rebuilt to render from history, paginated
- Real triangle SVG background behind the profile card

**Out of scope:**
- Win/loss-aware staked badges (just generic "UPGRADE")
- Capping or pruning history (admin reset remains the only way to clear it)
- Page-wide triangle tiling

## Architecture / Approach

`kd_history` stays append-only for its core award facts (title, price, case, wonAt) — `disposition` is new metadata written exactly once, when an item's fate is decided, never overwritten after. The grid cross-references each history entry against current inventory to decide "still held" vs. "check disposition." No new localStorage key, no second log.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. History disposition model | Backend-only: sell/stake/upgrade-win all write to history correctly | Missing a call site leaves a silent gap (e.g. forgetting the upgrade-loss stake mark) |
| 2. Grid rewrite + background | The actual permanent-history UI + triangle decoration | Pagination correctness with a large seeded history |
| 3. Full verification | Everything ties together, no regressions | Cross-feature interaction (upgrader + account page) not caught by either phase alone |

**Prerequisites:** Builds on the already-implemented `my-account-page` change.
**Estimated effort:** ~3 sessions, one per phase.

## Open Risks & Assumptions

- Pre-existing history entries from before this change ships (in a browser profile with prior play) have no `disposition` — handled with a defensive "No longer held" fallback tag rather than crashing or misrepresenting them.

## Success Criteria (Summary)

- Nothing ever disappears from My Account once won — it's either held, sold, or staked, always visible.
- The upgrader's staked and won items finally show up in history at all.
- The page still looks and feels like keydrop, now with the real triangle accent.
