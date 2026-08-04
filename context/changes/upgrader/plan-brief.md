# Upgrader — Plan Brief

> Full plan: `context/changes/upgrader/plan.md`
> Research: `context/changes/upgrader/research.md`

## What & Why

Stake owned skins (and optionally balance) against a target skin, see the real chance, win the target or lose the stake. This was parked as a v2 feature needing "bots and server infrastructure" — that was factually wrong. It's a solo mechanic against the house, and the archive ships everything needed to run it.

## Starting Point

`en/skins/Upgrader.html` is already patched and loads the full 79KB upgrader bundle. It declares four endpoints and every tuning parameter (`minMultiplier 1.1`, `minChance 0.01`, `maxChance 0.80`, `kdp 0.1`, `maxSelectionCount 15`). Only `userSkins` and `upgradeSkins` are empty — they came from endpoints the archive never captured. Nothing else is missing.

## Desired End State

The upgrader page lists your inventory, offers a catalogue of targets, computes the same chance keydrop computed, and settles an attempt by consuming the stake and awarding the target or nothing.

## Key Decisions Made

| Decision            | Choice                                                       | Why (1 sentence)                                                                     | Source   |
| ------------------- | ------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | -------- |
| Chance formula      | `min((stake × (1 − kdp)) / targetValue, maxChance)`            | Recovered verbatim from the bundle's own functions — nothing was guessed.               | Research |
| Parameter source    | The page's values, not the bundle's internal defaults           | The bundle ships different fallbacks (`maxChance .75`, `kdp null`); page data wins.     | Research |
| Chance implementation | One function feeding both display and roll                    | Two implementations of the same formula drift invisibly — the player just loses more than promised. | Plan     |
| `upgradeSkins`      | Derived from the 2635 items in the drop tables                   | The only genuinely missing data, and the archive already has a price- and rarity-annotated pool. | Research |
| Balance staking     | Supported as a first-class part of the stake                     | `selection.userBalance` and the "Use balance" slider are core UI, not an edge case.     | Research |

## Scope

**In scope:**
- Serving `userSkins`, `userBalance`, `upgradeSkins`, `upgrade` from local state
- Chance calculation matching the bundle exactly
- Atomic settlement: consume stake, roll, award target or nothing
- Enforcing `minMultiplier`, `minChance`, `maxSelectionCount`

**Out of scope:**
- Multiplayer, bots, or PvP — still a Non-Goal
- Restyling the page (the bundle owns the UI)
- The dead stats socket (`livedrop-ticker`) and upgrade history (`opening-history-stats`)

## Architecture / Approach

The four endpoints are served through the same endpoint-table-driven interception `skins-cases-open` established, so no parallel mechanism is needed. Two are nearly free — `userBalance` is the existing wallet, `userSkins` is the S-07 inventory. One is a catalogue derived from known items. One is the mechanic itself.

## Phases at a Glance

| Phase                                     | What it delivers                              | Key risk                                                                 |
| ----------------------------------------- | ---------------------------------------------- | ---------------------------------------------------------------------------- |
| 1. Serve inventory, balance, catalogue     | The page loads with real, usable data           | Catalogue price range too narrow to offer meaningful targets                |
| 2. The upgrade mechanic                    | Attempts resolve and settle correctly            | Displayed chance diverging from rolled chance; non-atomic settlement        |

**Prerequisites:** `inventory` (S-07) — there is nothing to stake without it.
**Estimated effort:** Largest of the new slices; roughly one session per phase.

## Open Risks & Assumptions

- **This is the first slice that can destroy player property**, so settlement atomicity is a correctness requirement, not a nicety — a partial settle can lose a stake without resolving it.
- The distribution test is statistical and therefore needs a tolerance, but it's included deliberately: a silently wrong `kdp` would be undetectable any other way.
- Assumes the bundle accepts synthesised responses in the shapes inferred from its usage; if it expects more fields, Phase 1 expands.
- The catalogue's composition (which items, how banded by price) is a design choice within the plan, not dictated by the archive.

## Success Criteria (Summary)

- The chance shown before committing is the chance actually rolled, matching the archive's formula including the 80% cap.
- A win removes the whole stake and adds the target; a loss removes the whole stake and adds nothing.
- Attempts violating `minMultiplier`, `minChance`, or `maxSelectionCount` are refused with no state change.
