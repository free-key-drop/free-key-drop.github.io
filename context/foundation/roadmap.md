---
project: "Keydrop Simulator"
version: 2
status: draft
created: 2026-08-04
updated: 2026-08-04
prd_version: 1
main_goal: quality
top_blocker: capacity
---

# Roadmap: Keydrop Simulator

> Derived from `context/foundation/prd.md` (v1) + `context/foundation/archive-recon.md` (measured baseline, 2026-08-04).
> **v2 (2026-08-04):** expanded after a second recon pass. The upgrader moved out of Non-Goals, inventory was discovered missing entirely, and the four secondary pages were brought into scope.
> Slices are listed in **dependency order**. Roadmap IDs are stable labels, not a sequence — `S-07` intentionally precedes `S-06` because history depends on inventory.

## Status contract

**`context/changes/<id>/change.md` `status:` is the single source of truth.** The Status column below is a convenience mirror of it; when the two disagree, `change.md` wins and the table is wrong.

This is machine-read, not bookkeeping: `verification-harness` (F-02) resolves each acceptance spec's owning change through this field to decide whether the spec is pending or blocking. **A slice finished without flipping its `status:` to `implemented` leaves its own gate permanently disarmed** — the specs written to catch its bugs silently never run.

| Value | Meaning |
| --- | --- |
| `planned` | Has a `plan.md`. Not started. |
| `implemented` | Built, `npm run verify` green, plan `## Progress` boxes ticked with shas. Acceptance specs are now **blocking**. |
| `archived` | Moved under `context/archive/` by `/10x-archive`; appended to §Done below. |

Every `change.md` carries `change_id`, `title`, `status`, `created`, `updated`, `archived_at`. Keep the field names exact — they are parsed.

**Execution order for unattended runs:** F-01 → F-02 → **F-03** → S-01 → S-02 → **S-04** → S-03 → S-05 → **S-13** → S-07 → S-08 → S-06 → S-09 → S-10 → S-11 → S-12. This promotes S-04 ahead of S-03, a deviation from the parallelism below: S-03's and S-07's manual acceptance steps both exercise the admin panel ("top up", "reset"), so building it first makes them checkable instead of blocked.

## Vision recap

Keydrop's case opening and upgrader cost real money — there is no practice mode. This project turns a full local archive of the site into a free-play simulator: the real pages, the real spin animation, the real sounds, the real drop probabilities, driven by a virtual wallet the owner controls from a hidden admin panel. Nothing ever contacts keydrop's servers or real currency.

The archive already contains everything needed. The work is not to build a case opener — it is to make the one that's already there actually run.

## North star

**S-01: Every CS:GO skin case opens with the real spin, sound, reveal, and balance deduction** — this is the PRD's Primary success criterion, it covers 87 of the 101 cases in the archive, and it is currently broken on every one of them.

> "North star" here means the smallest end-to-end slice whose successful delivery would prove the whole product works — placed as early as its prerequisites allow, because every other slice only matters if this one lands.

## At a glance

| ID   | Change ID                  | Outcome (user can …)                                            | Prerequisites    | PRD refs                                      | Status   |
| ---- | -------------------------- | ---------------------------------------------------------------- | ---------------- | --------------------------------------------- | -------- |
| F-01 | `static-serve-baseline`    | (foundation) mirror serves standalone; React scaffold removed     | —                | §Non-Functional Reqs, §Architecture Decisions  | implemented |
| F-02 | `verification-harness`     | (foundation) `npm run verify` proves a case opens, in a browser   | F-01             | §Success Criteria, §Guardrails                 | implemented |
| F-03 | `offline-asset-integrity`  | (foundation) pages render offline — fonts, asset bases, sounds    | F-01             | §Non-Functional Reqs, §Guardrails              | implemented |
| S-01 | `skins-cases-open`         | open any of the 87 CS:GO cases — spin, sound, reveal, deduction   | F-01, F-02       | US-01, FR-002, FR-003, FR-004, FR-007          | implemented  |
| S-02 | `gamekey-cases-open`       | open any of the 14 game-key cases — same full flow                | F-01, F-02       | US-01, FR-002, FR-003, FR-004, FR-007          | implemented  |
| S-03 | `wallet-session-integrity` | always see the balance, and be blocked from unaffordable cases    | S-01, S-02       | US-01, FR-001, FR-005, FR-006, FR-007, FR-008  | implemented  |
| S-04 | `hidden-admin-panel`       | set, top up, and reset the virtual balance from a secret URL      | F-01             | FR-009, FR-010, FR-011, FR-013                 | implemented  |
| S-05 | `graceful-missing-art`     | see a styled, named card instead of a broken image                | F-01             | FR-004, §Guardrails                            | implemented  |
| S-07 | `inventory`                | keep, view, and sell the skins won from cases                     | S-01, S-02       | FR-014, FR-015, FR-016                         | implemented  |
| S-06 | `opening-history-stats`    | review past openings and stats in the admin panel                 | S-03, S-04, S-07 | FR-012                                         | implemented  |
| S-08 | `upgrader`                 | stake owned skins on an upgrade and win or lose them              | S-07             | FR-017, FR-018, FR-019                         | implemented  |
| S-09 | `livedrop-ticker`          | see a live-drop ticker with plausible local drops                 | F-01             | FR-021                                         | implemented  |
| S-10 | `daily-free-case`          | open the daily free case and receive gold                         | S-03             | FR-020, FR-022                                 | implemented  |
| S-11 | `gold-area`                | use the gold area page without dead calls                         | S-10             | FR-023                                         | implemented  |
| S-12 | `skin-changer`             | use the skin changer against a simulated API                      | S-07             | FR-024                                         | implemented  |
| S-13 | `image-recovery`           | see real skin and game artwork instead of placeholders            | S-05             | FR-004, §Guardrails                            | implemented  |

## Streams

Navigation aid — groups items that share a Prerequisites chain. Canonical ordering lives in the dependency graph below.

| Stream | Theme                   | Chain                                       | Note                                                                                     |
| ------ | ----------------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------ |
| A      | Serving & proof         | `F-01` → `F-02` → `F-03`                    | Front-loaded because `capacity` is the blocker — this is what lets `/10x-implement` self-check. `F-03` runs here so every later slice is built against correct typography and assets. |
| B      | Case opening            | `F-02` → (`S-01` ∥ `S-02`) → `S-03`         | The north star track. S-01 and S-02 have different root causes and touch disjoint files.  |
| C      | Ownership & progression | `S-07` → (`S-06` ∥ `S-08` ∥ `S-12`)         | Joins Stream B at `S-02`. Inventory is the substrate all three of these need.             |
| D      | Owner controls          | `S-04`                                      | Starts as soon as F-01 lands; feeds `S-06` in Stream C.                                   |
| E      | Site fidelity           | (`S-05` → `S-13`) ∥ `S-09` ∥ (`S-10` → `S-11`) | Cosmetic and secondary-page work; `S-10` joins Stream B at `S-03`. `S-13` shrinks what `S-05` has to cover. |

## Baseline

What's already in place as of 2026-08-04 (measured — see `archive-recon.md`).

- **Frontend:** present — the full keydrop mirror at `public/keydrop/` (3268 files: real HTML, CSS, bundles, 3 sound files). A React Router scaffold exists at `app/` but is an unused welcome page; F-01 removes it.
- **Backend / API:** absent by design — no server. `public/keydrop/simulator.js` intercepts the network layer client-side (`fetch` + `$.ajaxPrefilter`). **`XMLHttpRequest` is not patched** — verified in-browser.
- **Data:** present, embedded — 101 drop tables inline as `var __case`, 2635 items carrying official `pfPercent` weights, all summing to ~100%. The daily free case carries its own 22-item table under `window.__loser` (gold awards, **no** `pfPercent`).
- **Inventory:** **absent entirely** — `simulator.js` persists only `kd_balance` and `kd_next_loser_id`; every won item is discarded. No inventory page exists anywhere in the archive. This is what S-07 exists to fix.
- **Upgrader:** client bundle present (79KB) with a complete contract — `__upgraderEndpoints` (4 endpoints) and `__upgraderInitialData` (minMultiplier 1.1, minChance 0.01, maxChance 0.80, kdp 0.1, maxSelectionCount 15). Needs only interception and an inventory.
- **Auth:** absent by design — `isLoggedIn: true` and `LOGIN = 1` already forced.
- **Deploy / infra:** partial — a `Dockerfile` exists but builds the React app being removed. No CI. Target is local-only (decided 2026-08-04).
- **Observability / Testing:** absent. Testing is what F-02 exists to fix.

## Foundations

### F-01: Static-serve baseline

- **Outcome:** (foundation) the mirror serves as a plain static site with a single documented command; the unused React scaffold is gone and the container build matches reality.
- **Change ID:** `static-serve-baseline`
- **PRD refs:** PRD §Non-Functional Requirements, §Architecture & Verification Decisions
- **Unlocks:** F-02 (Playwright needs a stable serve target), and every slice, since none can be verified until the site serves predictably
- **Prerequisites:** —
- **Parallel with:** —
- **Blockers:** —
- **Unknowns:** —
- **Risk:** Everything is unverifiable until the site serves predictably. Main risk is that `package.json` and `Dockerfile` both assume the React build and must be reworked together.
- **Status:** implemented

### F-02: Verification harness

- **Outcome:** (foundation) `npm run verify` runs a structural audit across all `en/` pages, a browser test that actually opens a case, a settlement tier carrying the wallet-arithmetic specs for S-04 and S-08, and a fidelity tier asserting the spin, the sounds, and a clean offline network log — so an unattended `/10x-implement` run can prove its own work.
- **Change ID:** `verification-harness`
- **PRD refs:** PRD §Success Criteria (Primary + Guardrails), §Architecture & Verification Decisions
- **Unlocks:** every slice — all success criteria here are browser behaviours. Directly reduces the `capacity` blocker. Also holds S-04's and S-08's acceptance specs (added 2026-08-04), so neither of the two money-risk slices grades its own work.
- **Prerequisites:** F-01
- **Parallel with:** —
- **Blockers:** —
- **Unknowns:** —
- **Risk:** Sequenced before any gameplay fix because `main_goal` is quality and no human will hand-check 101 pages. Must be **red on arrival**; a green harness on this tree is a broken harness.
- **Status:** implemented

### F-03: Offline asset integrity

- **Outcome:** (foundation) the mirror renders as keydrop with the network unplugged — real typography, working chrome, audible sound, and zero failed requests.
- **Change ID:** `offline-asset-integrity`
- **PRD refs:** PRD §Non-Functional Requirements, §Success Criteria Guardrails
- **Unlocks:** every later slice is then built and reviewed against correct typography and assets, rather than against a fallback-font approximation that quietly becomes the reference.
- **Prerequisites:** F-01
- **Parallel with:** S-01, S-02, S-04, S-05, S-09
- **Blockers:** —
- **Unknowns:**
  - ~~Does the case bundle's `.webm`-then-`.mp3` source list actually fall back, or do the spin sounds silently fail?~~ **RESOLVED 2026-08-05: it does not fall back.** Howler.js picks `.webm` up front (`Howler.codecs('webm')` is `true` in Chromium) and never retries `.mp3` on a load failure. Fixed by supplying real local `.webm` files transcoded from the existing `.mp3`s — the bundle itself was not touched.
- **Risk:** Every other slice verifies *state*; none verifies that the page still looks and sounds like keydrop. Measured 2026-08-04: all 10 `@font-face` rules load from `fonts.gstatic.com` with no local copy, so **every page currently renders in the wrong typeface offline** — the most visible possible break, and one that gets normalised the longer it goes unfixed. Sequenced immediately after the harness so its result is protected by F-02 Tier 4 from the moment it lands.
- **Status:** implemented

## Slices

### S-01: Every CS:GO skin case opens

- **Outcome:** User can open any of the 87 CS:GO cases and get the real spin, the reveal sound, the won skin, and an exact balance deduction.
- **Change ID:** `skins-cases-open`
- **PRD refs:** US-01, FR-002, FR-003, FR-004, FR-007
- **Prerequisites:** F-01, F-02
- **Parallel with:** S-02, S-04, S-05, S-09
- **Blockers:** —
- **Unknowns:** —
- **Risk:** The north star. Root cause is narrow — the interceptor matches one hardcoded URL — but the fix must generalise across every endpoint or the same class of bug returns.
- **Status:** implemented

### S-02: Every game-key case opens

- **Outcome:** User can open any of the 14 game-key cases with the same full flow.
- **Change ID:** `gamekey-cases-open`
- **PRD refs:** US-01, FR-002, FR-003, FR-004, FR-007
- **Prerequisites:** F-01, F-02
- **Parallel with:** S-01, S-04, S-05, S-09
- **Blockers:** —
- **Unknowns:** —
- **Risk:** Genuinely parallel with S-01 — different cause, disjoint files. The trap already bit once: tokens vary per page, so the fix must use a generic pattern.
- **Status:** implemented

### S-03: Wallet and session integrity

- **Outcome:** User always sees their balance in the real page header, is refused a case they cannot afford, and keeps their balance across sessions.
- **Change ID:** `wallet-session-integrity`
- **PRD refs:** US-01, FR-001, FR-005, FR-006, FR-007, FR-008
- **Prerequisites:** S-01, S-02
- **Parallel with:** S-05, S-07, S-09
- **Blockers:** —
- **Unknowns:** —
- **Risk:** FR-005 is unimplemented and the zero-clamp masks overdraft. The balance element must be **constructed** — the archive was scraped logged out, so no logged-in header markup exists.
- **Status:** implemented

### S-04: Hidden admin panel

- **Outcome:** Owner can reach a secret URL with no login and add to, overwrite, or reset the virtual balance.
- **Change ID:** `hidden-admin-panel`
- **PRD refs:** FR-009, FR-010, FR-011, FR-013
- **Prerequisites:** F-01
- **Parallel with:** S-01, S-02, S-05, S-09
- **Blockers:** —
- **Unknowns:** —
- **Risk:** Fully parallel — one new file, no existing file modified except additively. Reset must write `0`, not delete the key, or the default restores 100.
- **Status:** implemented

### S-05: Missing artwork degrades gracefully

- **Outcome:** User sees a styled card with the real item name and rarity colour wherever artwork is missing.
- **Change ID:** `graceful-missing-art`
- **PRD refs:** FR-004, PRD §Success Criteria Guardrails
- **Prerequisites:** F-01
- **Parallel with:** S-01, S-02, S-03, S-04, S-09
- **Blockers:** —
- **Unknowns:** —
- **Risk:** The gap is permanent — 196/785 skin icons and 152/158 game covers absent, CDN dead. Game-key pages are 96% placeholder, so this is the visual experience for a whole category.
- **Status:** implemented

### S-07: Inventory

- **Outcome:** User keeps the skins they win, can see everything they own, and can sell any of it back.
- **Change ID:** `inventory`
- **PRD refs:** FR-014, FR-015, FR-016
- **Prerequisites:** S-01, S-02
- **Parallel with:** S-03, S-05, S-09
- **Blockers:** —
- **Unknowns:**
  - Should inventory be capped, and what happens at the cap? — Owner: builder. Block: no.
- **Risk:** The substrate three later slices depend on, so its shape matters more than its size — S-06, S-08, and S-12 all read from it. Sequenced right after the opening fixes because the recording point is the open handler those slices rewrite. Deliberately a vertical slice (persist + view + sell) rather than a bare persistence foundation, so it delivers something usable on its own.
- **Status:** implemented

### S-06: Opening history and stats

- **Outcome:** Owner can review the full history of past openings and summary stats inside the admin panel.
- **Change ID:** `opening-history-stats`
- **PRD refs:** FR-012
- **Prerequisites:** S-03, S-04, S-07
- **Parallel with:** S-08, S-09, S-12
- **Blockers:** —
- **Unknowns:**
  - Record every roll individually, or aggregate per opening for multi-roll? — Owner: builder. Block: no.
- **Risk:** Explicitly nice-to-have; the simulator is fully usable without it, so it is the safest thing to drop if the window tightens.
- **Status:** implemented

### S-08: Upgrader

- **Outcome:** User can stake owned skins against a target skin, see the real upgrade chance, and win the target or lose the stake.
- **Change ID:** `upgrader`
- **PRD refs:** FR-017, FR-018, FR-019
- **Prerequisites:** S-07
- **Parallel with:** S-06, S-09, S-12
- **Blockers:** —
- **Unknowns:** —
  > The chance formula was recovered verbatim from the bundle on 2026-08-04: `chance = min((stake × (1 − kdp)) / targetValue, maxChance)`, where `stake` is the summed price of staked skins plus any staked balance. Nothing about the mechanic is left to guess.
- **Risk:** The largest new feature, and the one whose scope was previously misjudged — it was parked as needing bots and a server, and needs neither. The client bundle, all parameters, and the exact chance formula ship in the archive; the work is interception plus sourcing an `upgradeSkins` catalogue from the 2635 known items.
- **Status:** implemented

### S-09: Live-drop ticker

- **Outcome:** User sees a live-drop ticker populated with plausible drops from local data instead of frozen rows.
- **Change ID:** `livedrop-ticker`
- **PRD refs:** FR-021
- **Prerequisites:** F-01
- **Parallel with:** S-01, S-02, S-03, S-04, S-05
- **Blockers:** —
- **Unknowns:** —
- **Risk:** Purely cosmetic but visible on every page — the ticker currently shows frozen seed rows and attempts a socket connection to a dead host (222 references across `en/`). Highly parallel: needs only F-01.
- **Status:** implemented

### S-10: Daily free case

- **Outcome:** User can open the daily free case and receive the gold award it rolls.
- **Change ID:** `daily-free-case`
- **PRD refs:** FR-020, FR-022
- **Prerequisites:** S-03
- **Parallel with:** S-06, S-07, S-08
- **Blockers:** —
- **Unknowns:**
  - ~~The 22 items carry **no `pfPercent`** — weights were server-side. What distribution should the gold awards use? Owner: builder. Block: no.~~ **RESOLVED 2026-08-07:** `__loser` actually carries 36 items, only 16 GOLD-typed (5-5000, not 5-500 as first measured). Builder chose a small-common/large-rare weighting, defined and commented in `simulator.js` as a local approximation, verified directionally over an 800-draw sample.
- **Risk:** Introduces a **second currency** the wallet does not model; gold must be tracked and displayed alongside points, which is why it depends on the balance work in S-03. Its item images (`/web/assets/daily-case/`) are missing entirely, so it relies on S-05's placeholder treatment to look right.
- **Status:** implemented

### S-11: Gold area

- **Outcome:** User can use the gold area page without dead calls, seeing their gold balance and a locally-handled promo-code flow.
- **Change ID:** `gold-area`
- **PRD refs:** FR-023
- **Prerequisites:** S-10
- **Parallel with:** S-06, S-08, S-12
- **Blockers:** —
- **Unknowns:** —
- **Risk:** The thinnest slice in the set — the page carries only promo-code endpoints tied to real accounts, so there is little authentic behaviour to replicate. Scope is deliberately limited to correct rendering, the gold balance, and a local promo-code response.
- **Status:** planned

### S-12: Skin changer

- **Outcome:** User can use the skin changer page against a locally simulated API.
- **Change ID:** `skin-changer`
- **PRD refs:** FR-024
- **Prerequisites:** S-07
- **Parallel with:** S-06, S-08, S-11
- **Blockers:** —
- **Unknowns:**
  - Exact response field names for the two item endpoints — partially inferred (`title`, `subtitle`, `price`, `inventoryUsdRate`, `withdrawUsdRate`). Owner: builder. Block: no.
  > **Unblocked 2026-08-04.** The contract was recovered from the bundle: five API paths, same-origin `/token` auth, and the swap constraint `withdrawValue ≤ inventoryValue × topMultiplier`. The mechanic is a **deterministic swap, not a gamble** — there is no probability model to infer.
- **Risk:** Still the most reconstructive slice — the page does not load its own bundle, so it must be wired in first. Its asynchronous order lifecycle (`createOrder` → poll `orderStatus/{id}`) is the only non-synchronous flow in the project. Sequenced last, and remains the first candidate to drop on scope pressure.
- **Status:** planned

### S-13: Image recovery

- **Outcome:** User sees real skin and game artwork where it could be recovered, and a styled placeholder only where it genuinely could not.
- **Change ID:** `image-recovery`
- **PRD refs:** FR-004, PRD §Success Criteria Guardrails
- **Prerequisites:** S-05
- **Parallel with:** S-06, S-07, S-08, S-09, S-12
- **Blockers:** —
- **Unknowns:**
  - What hit rate do the public routes actually achieve? — Owner: builder. Block: no; Phase 1's manifest makes it measurable before any fetching starts.
- **Risk:** Reverses a parked decision, so the burden is on this slice to prove the premise. The real danger is not failure but **silent wrongness** — a lookup that returns a plausible-looking wrong skin is invisible forever and corrupts exactly the fidelity this project exists to reproduce. Hence content verification before writing, provenance per file, and a human sample check. Also the only slice besides F-03 that touches the network, so it must not weaken the offline guarantee.
- **Status:** implemented

## Backlog Handoff

All 14 items have a `plan.md`. Nothing here needs planning — paste the command.

| Roadmap ID | Change ID                  | Suggested issue title                                          | Plan on disk | Notes                                  |
| ---------- | -------------------------- | -------------------------------------------------------------- | --------------------- | -------------------------------------- |
| F-01       | `static-serve-baseline`    | Serve the keydrop mirror standalone; drop React scaffold        | yes                  | `/10x-implement static-serve-baseline` |
| F-02       | `verification-harness`     | Add `npm run verify`: page audit + browser open-a-case test     | yes                  | Needs F-01                             |
| F-03       | `offline-asset-integrity`  | Bundle webfonts, localize asset bases, verify sounds            | yes                  | Needs F-01; verified by F-02 Tier 4    |
| S-01       | `skins-cases-open`         | Fix case opening on all 87 CS:GO skin pages                     | yes                  | North star                             |
| S-02       | `gamekey-cases-open`       | Fix case opening on the 14 game-key pages                       | yes                  | Parallel with S-01                     |
| S-03       | `wallet-session-integrity` | Enforce affordability, render balance in the real header        | yes                  | Needs S-01, S-02                       |
| S-04       | `hidden-admin-panel`       | Add hidden admin page for balance set / top-up / reset          | yes                  | Parallel with gameplay track           |
| S-05       | `graceful-missing-art`     | Replace missing artwork with styled rarity-coloured cards       | yes                  | Parallel with everything               |
| S-07       | `inventory`                | Keep, view, and sell won skins                                  | yes                  | Substrate for S-06, S-08, S-12         |
| S-06       | `opening-history-stats`    | Record opening history and show stats in the admin panel        | yes                  | Needs S-07                             |
| S-08       | `upgrader`                 | Simulate the upgrader against the house                         | yes                  | Contract fully specified in archive    |
| S-09       | `livedrop-ticker`          | Drive the live-drop ticker from local data; stub the socket     | yes                  | Needs only F-01                        |
| S-10       | `daily-free-case`          | Open the daily free case; add gold currency                     | yes                  | Introduces a second currency           |
| S-11       | `gold-area`                | Make the gold area render and respond locally                   | yes                  | Needs S-10                             |
| S-12       | `skin-changer`             | Simulate the skin-changer swap against a local API              | yes                  | Contract recovered from the bundle      |
| S-13       | `image-recovery`           | Recover missing artwork from Steam and the Wayback Machine      | yes                  | Needs S-05 as fallback                 |

## Open Roadmap Questions

1. ~~**Should the simulator ship as a shareable static build, or stay local-only?**~~ **RESOLVED 2026-08-04: local-only.** Matches the single-user model and avoids questions about publicly hosting a replica of a live commercial site. F-01's container mirrors local dev and nothing more.
2. ~~**What request/response contract did the skin-changer service (`key-drop.io:3000`) use?**~~ **RESOLVED 2026-08-04.** Recovered from `skinChanger.97e2b7d90f39f04d0ad4.bundle.js`: five API paths, same-origin `/token` auth, and a deterministic swap bounded by `withdrawValue ≤ inventoryValue × topMultiplier`. No slice remains blocked.

## Parked

- **Online multiplayer / real-time play against other users** — Why parked: PRD §Non-Goals — requires server infrastructure far beyond MVP scope.
- **Real money or payment integration** — Why parked: PRD §Non-Goals — permanently out of scope; virtual currency only is the entire premise.
- **Public hosting of the simulator** — Why parked: decided 2026-08-04, local-only.
- **Patching the 13 non-English locale folders** — Why parked: English is the only target; ~1300 duplicate pages stay on disk but are excluded from all patching and audits.
- ~~**Recovering the 601 missing images from any source**~~ **UNPARKED 2026-08-05 as S-13.** The origin CDN is dead, but that was never the only address. Every missing image is identified by name in the drop tables — `fullTitle` is the Steam market hash name for skins and the retail title for game keys — and both resolve against public sources. Measured gap is 198 icons + 152 covers; the parked figure of 601 does not reconcile and S-13 Phase 1 settles it. S-05 remains the fallback for the residue, which will be non-empty.
- **Observability / logging** — Why parked: no PRD requirement calls for it; a single-user local simulator gains nothing.

## Done

`/10x-archive` appends here and flips the matching item's Status to `archived`.

| Change ID | Shipped | Note |
| --- | --- | --- |
| `simulator-skins-nav` | 2026-06-30 | Pre-roadmap, no roadmap ID. Marked `implemented` while 100 of 101 case pages were still broken — its criteria were `grep -c` against one file. Not archived: F-02 and S-01 both build directly on it, and D2 is its unfixed residue. Archive once S-01 is green. |
