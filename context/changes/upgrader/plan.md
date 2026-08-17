# Upgrader Implementation Plan

## Overview

Simulate the keydrop upgrader locally: stake owned skins and optionally balance against a target skin, see the real chance, and win the target or lose the stake. This is roadmap **S-08**, covering FR-017 through FR-019.

It was previously parked as a v2 feature needing bots and a server. That was wrong — it is a solo mechanic against the house, and the archive ships the full client bundle, every tuning parameter, and the exact chance formula.

## Current State Analysis

`en/skins/Upgrader.html` is already patched — de-mangled, `simulator.js` injected, `isLoggedIn: true` — and loads the 79KB upgrader bundle. It declares four endpoints and a complete parameter set:

```
__upgraderEndpoints: userSkins | userBalance | upgradeSkins | upgrade
__upgraderInitialData: minMultiplier 1.1, minChance 0.01, maxChance 0.80,
                       kdp 0.1, maxSelectionCount 15
```

`userSkins` and `upgradeSkins` are empty in the page — they were served by endpoints the archive never captured. Nothing else is missing.

The page also opens a `socket.io` connection to `key-drop.io:3001` for stats, which fails offline.

## Desired End State

The upgrader page works: it lists the player's skins from their inventory, offers a catalogue of upgrade targets, computes the same chance keydrop computed, and resolves an upgrade by consuming the stake and awarding the target or nothing.

### Key Discoveries:

- **The chance formula, recovered verbatim from the bundle** (`be`/`ye` functions):

  > `chance = min( (stake × (1 − kdp)) / targetValue , maxChance )`
  > where `stake = Σ(staked skin prices) + staked balance`

  With `kdp = 0.1`, that is a flat 10% house edge on the value ratio, capped at 80%.

- **Balance is stakeable alongside skins.** `selection.userBalance` is a first-class part of the stake and the UI has a "Use balance" slider. Not an edge case.
- The bundle carries different internal defaults (`minChance .15`, `maxChance .75`, `kdp null`) than the page supplies. **Page values win.**
- Max useful balance for a given target: `targetValue × maxChance / (1 − kdp) − stakedSkinsValue`.
- `minMultiplier: 1.1` means the target must be worth at least 1.1× the stake; `minChance: 0.01` is a floor; `maxSelectionCount: 15` caps staked skins.
- `upgradeSkins` is the only genuinely new data, and the 2635 price- and rarity-annotated items across the 101 drop tables are a natural source.
- `skins-cases-open` (S-01) already routes interception by each page's declared endpoint table, so these four endpoints need no parallel mechanism.

## What We're NOT Doing

- Not building multiplayer, bots, or any player-versus-player mode — still a Non-Goal.
- Not restyling the upgrader page; the shipped bundle owns the UI.
- Not fixing the dead stats socket — that is `livedrop-ticker` (S-09).
- Not adding upgrade history to the admin panel — that is `opening-history-stats` (S-06).
- Not inventing new tuning parameters; the archive's values are authoritative.

## Implementation Approach

Serve the four upgrader endpoints from local state through the same interception layer S-01 established. Two of them are nearly free (`userBalance` is the existing wallet; `userSkins` is the S-07 inventory). One is a derived catalogue. One is the mechanic itself.

Implement the chance calculation to match the bundle exactly, so the number the player sees before committing is the number actually used to roll. Any divergence between displayed and applied chance is the worst possible failure here.

## Critical Implementation Details

**The displayed chance and the rolled chance must come from one function.** The bundle computes and displays a chance client-side; the interceptor must roll against the identical value. Two independent implementations of the same formula will drift, and the drift is invisible — the player simply loses more than the UI promised.

**Order of operations on resolve is a correctness question.** The stake must be consumed and the outcome decided atomically: consume staked skins and staked balance, roll, then award the target on success. A crash or early return between steps must not be able to leave the player having lost a stake without a resolution, or having kept a stake *and* gained a target.

**Honour the guard rails before rolling.** Refuse an upgrade where the target is worth less than `minMultiplier ×` the stake, where the computed chance is below `minChance`, or where more than `maxSelectionCount` skins are staked. These are the archive's own values.

**Balance staked is real balance.** Staking points must go through the same wallet write path as case opening, including its rounding and clamping, or the two systems will disagree about what the player has.

---

## Phase 1: Serve inventory, balance, and the target catalogue

### Overview

Make the upgrader page load with real data: the player's skins, their balance, and a catalogue to upgrade toward.

### Changes Required:

#### 1. `userSkins` and `userBalance` endpoints

**File**: `public/keydrop/simulator.js`

**Intent**: Feed the upgrader the player's actual holdings and points so its selection UI has something to work with.

**Contract**: `userSkins` returns the S-07 inventory filtered to sellable skins (game-key awards are excluded — they have no upgrade value), in the shape the bundle expects, each entry carrying at minimum a per-instance identifier, `title`, `price`, image URL, and rarity `color`. `userBalance` returns the current wallet value using the existing balance response shape.

#### 2. `upgradeSkins` catalogue

**File**: `public/keydrop/simulator.js`

**Intent**: Provide a pool of upgrade targets, since the archive never captured one.

**Contract**: A catalogue derived from the item pool across the 101 drop tables, deduplicated by catalogue id and carrying `title`, `price`, image URL, and `color`. It must span a wide enough price range that a meaningful target exists for any plausible stake, and must support whatever paging or filtering the bundle requests. Items whose artwork is missing are still included — `graceful-missing-art` (S-05) handles their rendering.

### Success Criteria:

#### Automated Verification:

- The upgrader page loads with the player's inventory listed, not an empty state
- Game-key awards do not appear among stakeable skins
- The displayed balance matches `kd_balance`
- The target catalogue is non-empty and spans at least two orders of magnitude in price
- No request from the upgrader page reaches `key-drop.com`
- With an empty inventory, the page shows its own "no skins" state rather than erroring

#### Manual Verification:

- Selecting skins updates the displayed chance as items are added
- The "Use balance" slider contributes to the chance
- Target items render, using placeholder cards where artwork is missing

**Implementation Note**: Runs unattended — `npm run verify` is the gate. Report, do not pause. If a success criterion cannot be met, stop and say why rather than weakening the criterion.

---

## Phase 2: The upgrade mechanic

### Overview

Resolve an upgrade: validate, compute, roll, and settle.

### Changes Required:

#### 1. Chance calculation

**File**: `public/keydrop/simulator.js`

**Intent**: Reproduce keydrop's chance exactly so the number shown is the number rolled.

**Contract**: A single function implementing `min((stake × (1 − kdp)) / targetValue, maxChance)`, where `stake` is the summed price of staked skins plus staked balance, reading `kdp` and `maxChance` from the page's `__upgraderInitialData` rather than from constants. This function is the sole source of the rolled probability.

#### 2. `upgrade` endpoint

**File**: `public/keydrop/simulator.js`

**Intent**: Settle an upgrade attempt atomically.

**Contract**: Validates the request against `minMultiplier`, `minChance`, and `maxSelectionCount`, refusing with a distinguishable response if any fails. On a valid request: consume the staked skins from the inventory and the staked balance from the wallet, roll against the computed chance, and on success add the target to the inventory as a new instance with its own identifier. On failure, award nothing. Stake consumption and outcome must not be separable — a partial settlement is a defect. The response shape must match what the bundle expects for both outcomes.

### Success Criteria:

#### Automated Verification:

- Chance matches the formula for a range of stake/target combinations, including the `maxChance` cap
- Staking balance alone, skins alone, and both together all produce the documented chance
- A successful upgrade removes every staked skin and adds exactly one target instance
- A failed upgrade removes every staked skin and adds nothing
- Staked balance is deducted in both outcomes, using the wallet's rounding rule
- An upgrade below `minMultiplier` is refused, with no state change
- An upgrade computing below `minChance` is refused, with no state change
- Staking more than `maxSelectionCount` skins is refused
- Over many trials at a fixed chance, the observed win rate is within tolerance of the computed chance
- No sequence of attempts can increase total holdings value without a win

#### Manual Verification:

- The chance shown before committing matches the outcome distribution over repeated play
- A win visibly adds the target to the inventory; a loss visibly removes the stake
- The upgrader feels equivalent to the real site

**Implementation Note**: **Pause here.** This phase can destroy player property and settles on a probability. Confirm the win-rate result personally before accepting it — a wrong `kdp` passes every structural check.

---

## Testing Strategy

This is the first slice that can *destroy* player property, so settlement correctness carries more weight than UI behaviour. The distribution check is deliberately included despite being statistical — the whole mechanic is a probability claim, and a silently wrong `kdp` would be undetectable otherwise.

**The automated criteria above are already written as specs in `verification-harness` (F-02) Phase 3**, owned by this change and reported as pending until this change's status flips to `implemented`, at which point they arm and block. `npm run verify` is the acceptance gate — this change does not write its own. Correcting selectors is expected; changing the chance formula, the parameter values, or the win-rate tolerance to make the suite pass is not, and must be called out explicitly if it happens.

### Manual Testing Steps:

1. Stake one cheap skin against an expensive target; confirm a low chance and a likely loss.
2. Stake near the target's value; confirm the chance approaches but does not exceed 80%.
3. Add balance via the slider; confirm the chance rises accordingly.
4. Attempt an upgrade toward a target worth less than 1.1× the stake; confirm refusal.
5. Win one upgrade; confirm the target appears in the inventory and the stake is gone.
6. Confirm the balance matches expectations after several attempts.

## Performance Considerations

The target catalogue is derived from 2635 items and is served on page load; building it per request would be wasteful, so it should be computed once. The chance function runs on every selection change and must stay cheap.

## Migration Notes

No migration. The upgrader reads the existing inventory and wallet and adds no new persisted state beyond the inventory entries it creates and removes.

## References

- Related research: `context/changes/upgrader/research.md`
- Prerequisite: `context/changes/inventory/plan.md` — supplies `userSkins` and the award/removal paths
- Interception mechanism reused: `context/changes/skins-cases-open/plan.md`
- Placeholder treatment: `context/changes/graceful-missing-art/plan.md`
- Reversal of the deferral: `context/foundation/prd.md` §Non-Goals
- Bundle: `public/keydrop/web/KD/jsm/upgrader.305b88b30a0e10765408.bundle.js`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles.

### Phase 1: Serve inventory, balance, and the target catalogue

#### Automated

- [x] 1.1 Upgrader page loads with the player's inventory listed — 438b5a7
- [x] 1.2 Game-key awards excluded from stakeable skins — 438b5a7
- [x] 1.3 Displayed balance matches `kd_balance` — 438b5a7
- [x] 1.4 Target catalogue non-empty, spanning a wide price range — 438b5a7
- [x] 1.5 No request reaches `key-drop.com` — 438b5a7
- [x] 1.6 Empty inventory shows the page's own empty state — 438b5a7

#### Manual

- [x] 1.7 Chance updates as skins are selected — 438b5a7
- [x] 1.8 "Use balance" slider contributes to the chance — 438b5a7
- [x] 1.9 Targets render, with placeholders where art is missing — 438b5a7

### Phase 2: The upgrade mechanic

#### Automated

- [x] 2.1 Chance matches the formula across stake/target combinations, including the cap — e09dde4
- [x] 2.2 Balance-only, skins-only, and combined stakes all compute correctly — e09dde4
- [x] 2.3 A win removes all staked skins and adds one target instance — e09dde4
- [x] 2.4 A loss removes all staked skins and adds nothing — e09dde4
- [x] 2.5 Staked balance is deducted in both outcomes with correct rounding — e09dde4
- [x] 2.6 Below `minMultiplier` is refused with no state change — e09dde4
- [x] 2.7 Below `minChance` is refused with no state change — e09dde4
- [x] 2.8 Over `maxSelectionCount` is refused — e09dde4
- [x] 2.9 Observed win rate matches computed chance within tolerance — e09dde4
- [x] 2.10 No attempt sequence increases holdings without a win — e09dde4

#### Manual

- [x] 2.11 Displayed chance matches outcomes over repeated play — e09dde4
- [x] 2.12 Wins and losses visibly settle against the inventory — e09dde4
- [x] 2.13 The upgrader feels equivalent to the real site — e09dde4
