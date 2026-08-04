---
project: "Keydrop Simulator"
context_type: greenfield
created: 2026-06-29
updated: 2026-06-29
checkpoint:
  current_phase: 8
  phases_completed: [1, 2, 3, 4, 5, 6, 7]
  frs_drafted: 13
  quality_check_status: accepted
  gray_areas_resolved:
    - topic: "core insight"
      decision: "admin-controlled virtual wallet — full balance control without real money"
    - topic: "primary persona scope"
      decision: "single user (the builder himself) for MVP"
    - topic: "auth model"
      decision: "no login; admin panel via hidden/secret URL"
    - topic: "admin scope"
      decision: "add money, set balance, view history, reset everything"
---

<!-- Seed idea (verbatim): "hey i wanna make a super project that will be a simulator of case opening (I wanna leave the same things that are there but simulate somehow the things like upgrader (with bots or sth for now but later maybe online with other but this is a long story so leave it maybe for a next year) I wanna be able to open every case that is there etc and an admin panel that I can add virtual money for that." -->

## Vision & Problem Statement

Opening cases and using the upgrader on keydrop.com requires spending real money — there is no free-play or practice mode. A gamer who wants the thrill of case openings and upgrader decisions without financial risk has no option on the real platform.

The insight that makes this worth building: the existing keydrop site archive (scraped assets, case data, skin icons) provides everything needed to replicate the experience visually and functionally. The missing piece is a virtual wallet under full admin control — so the owner can load up any balance and play without ever touching real currency.

## User & Persona

**Primary persona:** The builder himself — a gamer who wants to experience the full keydrop case opening and upgrader flow (including all existing cases and skins) purely for entertainment, with no real money involved. He controls the admin panel and sets his own balance. A friend may share the experience later, but the MVP is single-user.

**Later (out of MVP scope):** Online multiplayer upgrader where real users can challenge each other. Deferred to a future version.

## Access Control

No login required. The simulator opens directly and is playable without any account.

The admin panel is accessible via a hidden/secret URL (no credentials required beyond knowing the path). From the admin panel the owner can:
- Add a custom amount to the current virtual balance
- Set the balance to a specific amount (override)
- View the full case opening and upgrader history / stats
- Reset everything — wipe balance and history to zero

Single-user model for MVP; no role separation needed.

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

`timeline_budget.mvp_weeks: 3`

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

## User Stories

### US-01: Opening a case with virtual balance

- **Given** the simulator is open and the virtual balance is at least as high as the case price
- **When** the user selects a case and triggers the opening
- **Then** the opening animation plays with sound, the won skin is revealed, and the virtual balance decreases by the case price

#### Acceptance Criteria
- Animation and sound match the real keydrop experience
- Balance deduction is exact (no rounding errors)
- Won skin is displayed with the same visual as the real site

## Business Logic

The simulator draws one item from the opened case's drop table, weighted by each skin's official keydrop drop probability, and awards that skin to the player.

The inputs are: the case selected by the user and the drop table for that case (list of skins with their associated probability weights, sourced from the keydrop archive). The output is a single skin drawn according to those weights — rare skins have a lower chance of appearing, common skins a higher chance, exactly as on the real platform. The user experiences this as the spin animation landing on the drawn skin.

## Non-Functional Requirements

- The simulator is usable in a standard desktop browser (Chrome, Firefox) with no software installation required.
- The case opening result (spin animation + skin reveal) completes within the same time window as the real keydrop experience — no perceptible extra lag introduced by the local simulation script.

## Non-Goals

- No upgrader feature in MVP — deferred to v2 (bot-based upgrader). Rationale: core case opening must work first.
- No online multiplayer or real-time play with other users — future year project. Rationale: requires server infrastructure far beyond MVP scope.
- No real money or payment integration, ever in this version — virtual currency only. Rationale: the entire premise of the simulator is zero real-money spend.

`product_type: web-app`
`target_scale.users: small`
`timeline_budget: { mvp_weeks: 3, hard_deadline: null, after_hours_only: true }`

## Open Questions

1. **Where are the per-case probability weights stored in the keydrop archive?** Are they embedded in the HTML/JS files, fetched from an API endpoint that was captured during scraping, or not present at all? This must be confirmed before implementation begins — if weights aren't in the archive, they need to be sourced or approximated. Owner: builder. Block: yes.

## Quality cross-check

All elements present. No gaps. Status: accepted.

- Access Control: present
- Business Logic: present (weighted probability draw)
- Project artifacts: present
- Timeline-cost ack: present (3 weeks, ≤ threshold)
- Non-Goals: present (3 entries)
- Preserved behavior: n/a (greenfield)
- Project name: Keydrop Simulator

## Forward: technical-roadmap

The base for the simulator is the downloaded keydrop.com site (the `keydrop/` directory in this repo). The approach is to intercept or replace the site's API/server calls with local simulation scripts — so instead of the browser calling keydrop's real backend, it calls a local script that handles case opening probability, upgrader logic, wallet balance, etc. Nothing connects to the real keydrop servers in simulator mode.

