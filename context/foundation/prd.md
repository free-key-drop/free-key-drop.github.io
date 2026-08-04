---
project: "Keydrop Simulator"
version: 1
status: draft
created: 2026-06-29
context_type: greenfield
product_type: web-app
target_scale:
  users: small
  qps: low
  data_volume: small
timeline_budget:
  mvp_weeks: 3
  hard_deadline: null
  after_hours_only: true
---

## Vision & Problem Statement

Opening cases and using the upgrader on keydrop.com requires spending real money — there is no free-play or practice mode. A gamer who wants the thrill of case openings and upgrader decisions without financial risk has no option on the real platform.

The insight that makes this worth building: the existing keydrop site archive (scraped assets, case data, skin icons) provides everything needed to replicate the experience visually and functionally. The missing piece is a virtual wallet under full admin control — so the owner can load up any balance and play without ever touching real currency.

## User & Persona

**Primary persona:** The builder himself — a gamer who wants to experience the full keydrop case opening and upgrader flow (including all existing cases and skins) purely for entertainment, with no real money involved. He controls the admin panel and sets his own balance. A friend may share the experience later, but the MVP is single-user.

**Later (out of MVP scope):** Online multiplayer upgrader where real users can challenge each other. Deferred to a future version.

## Success Criteria

### Primary
User can open any case from the keydrop archive: the opening animation plays, the reveal sound fires, the skin won is displayed exactly as the real site shows it, and the virtual balance decreases by the case price.

### Secondary
Virtual balance persists between browser sessions — survives a page close and reopen without needing the admin panel to top up again.

### Guardrails
- Animations and sounds must match the real keydrop experience — a wrong spin or silent reveal is a failure state.
- Balance always accurately reflects what was spent — no rounding errors, silent discrepancies, or phantom deductions.
- Every case in the keydrop archive must be openable — no case silently fails or shows a broken state.
- Admin panel must reliably add to and set the virtual balance — if this breaks, the whole simulator is blocked.

## User Stories

### US-01: Opening a case with virtual balance

- **Given** the simulator is open and the virtual balance is at least as high as the case price
- **When** the user selects a case and triggers the opening
- **Then** the opening animation plays with sound, the won skin is revealed, and the virtual balance decreases by the case price

#### Acceptance Criteria
- Animation and sound match the real keydrop experience
- Balance deduction is exact (no rounding errors)
- Won skin is displayed with the same visual as the real site

## Functional Requirements

### Steam Login Bypass
- FR-001: User can access and use the simulator without a Steam account or Steam login. Priority: must-have
  > Socrates: Bypass is essential — without it the entire site is inaccessible. Alternative of mocking a Steam session noted as a valid implementation approach (to avoid cascading breakage), but kept as must-have.

### Case Opening
- FR-002: User can browse the full list of available cases from the keydrop archive. Priority: must-have
- FR-003: User can select a case and trigger an opening with the real animation and sound. Priority: must-have
- FR-004: User can see the skin/item won after the opening, displayed exactly as the real site shows it. Priority: must-have
- FR-005: User cannot open a case when their virtual balance is lower than the case price. Priority: must-have
  > Socrates: Counter-argument "admin can always top up so enforcement is overhead" considered and rejected. Enforcement makes the simulator feel real — that's the point. Kept as must-have.

### Virtual Wallet
- FR-006: User sees their current virtual balance visibly at all times during play. Priority: must-have
- FR-007: Virtual balance decreases by the correct case price when a case is opened. Priority: must-have
- FR-008: Virtual balance persists between browser sessions. Priority: nice-to-have
  > Socrates: Counter-argument "losing balance every session kills motivation" considered. User accepted nice-to-have status — admin top-up is sufficient for MVP. Persistence is a quality-of-life v1.1 improvement.

### Admin Panel
- FR-009: Admin can reach the admin panel via a hidden/secret URL without any login. Priority: must-have
- FR-010: Admin can add a custom amount to the current virtual balance. Priority: must-have
- FR-011: Admin can set the virtual balance to a specific absolute amount. Priority: must-have
- FR-012: Admin can view the full case opening history and stats. Priority: nice-to-have
  > Socrates: Demoted from must-have. Balance control is the core need; history is a quality-of-life addition. The simulator works fine without it — add it once core is stable.
- FR-013: Admin can reset the balance and history to zero. Priority: must-have

### Inventory (added 2026-08-04)
- FR-014: Items won from a case are retained as the player's inventory rather than discarded. Priority: must-have
  > Added after archive recon: the simulator currently persists only the balance, so every won item is lost immediately. The upgrader's `userSkins` endpoint and the admin history (FR-012) both require this substrate.
- FR-015: User can view the items they currently own. Priority: must-have
- FR-016: User can sell an owned item back for its price, from the inventory or the post-opening modal. Priority: must-have

### Upgrader (added 2026-08-04)
- FR-017: User can select one or more owned skins and a target skin, and see the resulting upgrade chance before committing. Priority: must-have
  > Recon overturned the original deferral. The archive ships a complete upgrader bundle plus `__upgraderEndpoints` and `__upgraderInitialData` (minMultiplier 1.1, minChance 0.01, maxChance 0.80, kdp 0.1, maxSelectionCount 15). It is a solo mechanic against the house — no bots and no server are required, contrary to the v2 rationale.
- FR-018: User can perform the upgrade; on success the target skin enters their inventory, on failure the staked skins are lost. Priority: must-have
- FR-019: The upgrade chance is derived from the staked value versus target value, bounded by the archive's own minimum and maximum chance. Priority: must-have

### Gold Currency (added 2026-08-04)
- FR-020: A gold balance is tracked separately from the points balance, and is visible where the site shows it. Priority: nice-to-have
  > The daily free case awards GOLD, a second currency the wallet does not currently model.

### Secondary Pages (added 2026-08-04)
- FR-021: The live-drop ticker shows plausible drops sourced from local data instead of frozen seed rows and a dead socket. Priority: nice-to-have
- FR-022: User can open the daily free case and receive the gold award it rolls. Priority: nice-to-have
- FR-023: The gold area page renders correctly and its promo-code flow responds locally instead of calling a dead endpoint. Priority: nice-to-have
- FR-024: The skin changer page loads its bundle and responds to a locally simulated API. Priority: nice-to-have
  > Highest-risk item in the set: the skin-changer API was a separate service (`key-drop.io:3000`) that was never scraped, so its contract must be inferred from the shipped bundle rather than replicated.

## Non-Functional Requirements

- The simulator is usable in a standard desktop browser (Chrome, Firefox) with no software installation required.
- The case opening result (spin animation + skin reveal) completes within the same time window as the real keydrop experience — no perceptible extra lag introduced by the local simulation.

## Business Logic

The simulator draws one item from the opened case's drop table, weighted by each skin's official keydrop drop probability, and awards that skin to the player.

The inputs are: the case selected by the user and the drop table for that case (list of skins with their associated probability weights, sourced from the keydrop archive). The output is a single skin drawn according to those weights — rare skins have a lower chance of appearing, common skins a higher chance, exactly as on the real platform. The user experiences this as the spin animation landing on the drawn skin.

## Access Control

No login required. The simulator opens directly and is playable without any account.

The admin panel is accessible via a hidden/secret URL (no credentials required beyond knowing the path). From the admin panel the owner can:
- Add a custom amount to the current virtual balance
- Set the balance to a specific amount (override)
- View the full case opening and upgrader history / stats
- Reset everything — wipe balance and history to zero

Single-user model for MVP; no role separation needed.

## Non-Goals

- ~~No upgrader feature in MVP — deferred to v2 (bot-based upgrader).~~ **Reversed 2026-08-04.** The deferral rested on a factual error: the upgrader is not bot-based and needs no server. The archive ships its full client bundle and a complete parameter set, making it a solo mechanic against the house. Now in scope as FR-017 to FR-019, sequenced after case opening works.
- No online multiplayer or real-time play with other users — future year project. Rationale: requires server infrastructure far beyond MVP scope. **Unchanged.**
- No real money or payment integration, ever in this version — virtual currency only. Rationale: the entire premise of the simulator is zero real-money spend. **Unchanged.**
- No public hosting — the simulator runs locally only (decided 2026-08-04). Rationale: matches the single-user model and avoids questions about publicly hosting a replica of a live commercial site.
- No recovery of missing artwork from any source. Rationale: the origin CDN is verifiably dead; styled placeholders are the permanent answer.
- No patching of the 13 non-English locale folders. Rationale: English is the only target; the duplicates stay on disk but are excluded from all work.

## Open Questions

1. ~~**Where are the per-case probability weights stored in the keydrop archive?**~~ **RESOLVED 2026-08-04.** Weights are embedded in each case page as an inline `var __case = {...}` literal, with `items[].pfPercent` carrying the official keydrop drop chance. 101 unique cases in `en/` (14 game-key + 87 CS:GO), 2635 items total, all drop tables summing to ~100%. Nothing needs sourcing or approximating. See `archive-recon.md`. Block: cleared.

## Architecture & Verification Decisions (2026-08-04)

Recorded after a ground-truth audit of the archive and a live browser run. Full evidence in `archive-recon.md`.

- **Static mirror only.** Gameplay is the real keydrop HTML/CSS/JS in `public/keydrop/en/`, patched in place, with `simulator.js` intercepting the network layer. This is what delivers the 1:1 fidelity the PRD's guardrails demand. The React Router scaffold in `app/` is unused and is removed; `tech-stack.md` is superseded on this point.
- **Admin panel** ships as a plain HTML page inside the mirror (hidden path), not as a React route.
- **Verification is Playwright E2E plus a structural audit script**, both wired to a single `npm run verify`. The success criteria (spin plays, sound fires, item revealed, balance decreases) are browser behaviours and cannot be verified by static checks alone. Audits are scoped to `en/`.
- **Missing artwork is handled with styled placeholders** (real item title + rarity colour from `items[].color`). The keydrop CDN is dead — verified 403 / connection-refused — so recovery from origin is impossible. 75% of CS:GO icons and 4% of game-key covers are present locally.
- **Non-English locale folders stay on disk but are excluded from all audits and patching.**

### Known defects blocking the primary success criterion

Only 1 of 101 case pages currently opens a case. Both causes are identified and verified:

- **D1** — 13 of 14 game-key pages still carry Cloudflare Rocket Loader `type="<token>-text/javascript"` mangling, so keydrop's own bundles never execute. Tokens vary per page (17+ distinct); the fix must use a generic `[a-f0-9]+` regex.
- **D2** — All 87 CS:GO pages declare `endpoints.open = '.../en/skins/open'`, which `simulator.js` does not intercept (it matches only `/game/cases/open`), so the call escapes to the real network and the UI shows "Something went wrong".

Additionally, `XMLHttpRequest` is not patched at all — only `fetch` and jQuery ajax.
