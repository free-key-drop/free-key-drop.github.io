---
date: 2026-08-04
researcher: Claude (Opus 5)
git_commit: 5354dc8
branch: main
repository: free-key-drop.github.io
topic: "Whether the upgrader can be simulated locally, and what its exact mechanic is"
tags: [research, codebase, upgrader, chance-formula, interception]
status: complete
last_updated: 2026-08-04
last_updated_by: Claude (Opus 5)
---

# Research: Upgrader (S-08)

## Research Question

The PRD parked the upgrader as v2, "bot-based", requiring server infrastructure. Is that accurate, and if not, what exactly would it take to simulate it?

## Summary

**The deferral rationale was factually wrong.** The upgrader is not bot-based and needs no server or multiplayer. It is a solo mechanic played against the house: stake skins (and optionally balance) against a target skin, and win or lose on a single weighted roll.

Everything needed is in the archive:

- the complete 79KB client bundle,
- a four-endpoint contract in `window.__upgraderEndpoints`,
- every tuning parameter in `window.__upgraderInitialData`,
- and **the exact chance formula, recovered verbatim from the bundle**.

The only thing missing is an inventory to stake from — which is `inventory` (S-07).

## Detailed Findings

### The contract

```
__upgraderEndpoints = {
  userSkins:    '.../en/skins/Upgrader/my_items',
  userBalance:  '.../en/skins/Upgrader/balance',
  upgradeSkins: '.../en/skins/Upgrader/skins_base',
  upgrade:      '.../en/skins/Upgrader/upgrade',
  icons:  '/web/KD/static/icons.svg',
  images: '/web/KD/static/images/'
}
```

Four endpoints to intercept — structurally identical to case opening, which `skins-cases-open` (S-01) already generalises interception for.

### The parameters

```
__upgraderInitialData = {
  isLoggedIn: true,        // already patched
  balance: 0, currency: 'PLN',
  userSkins: [],           // empty — comes from the endpoint
  upgradeSkins: [],        // empty — comes from the endpoint
  minMultiplier: 1.1,
  minChance: 0.01,
  maxChance: 0.80,
  kdp: 0.1,
  maxSelectionCount: 15,
}
```

Note the bundle carries **different internal defaults** (`minChance .15`, `minMultiplier 1.15`, `maxChance .75`, `kdp null`). The page-supplied values take precedence and are the ones to honour.

### The chance formula — recovered verbatim

From the bundle's `be` / `ye` functions (deminified):

```js
ve = (items) => items.reduce((sum, item) => sum + (+item.price), 0)

be = (state) => {
  const balance     = state.selection.userBalance
  const skinsValue  = ve(state.selection.userSkins)
  const targetValue = ve(state.selection.upgradeSkins)
  if ((skinsValue || balance) && targetValue) {
    const stake = (skinsValue || 0) + balance
    return round((stake - stake * kdp) / targetValue, 4)
  }
  return 0
}

ye = (state) => 100 * Math.min(be(state), maxChance)
```

So:

> **chance = min( (stake × (1 − kdp)) / targetValue , maxChance )**
> where **stake = Σ(staked skin prices) + staked balance**

With `kdp = 0.1` this is a flat 10% house edge on the raw value ratio, capped at 80%.

Two sibling helpers, `ke` and `Se`, compute the skins-only and balance-only contributions for display using the same expression. A third helper caps how much balance is useful to add:

```
maxUsefulBalance = targetValue × maxChance / (1 − kdp) − stakedSkinsValue
```

### Balance is stakeable, not just skins

`selection.userBalance` is a first-class part of the stake, and `__upgraderLang` includes a `balanceSlider: 'Use balance'` control. This is a real feature, not an edge case — a player can top up a stake with points to reach a target.

### What must be supplied locally

| Endpoint       | Local source                                                                 |
| -------------- | ---------------------------------------------------------------------------- |
| `userSkins`    | The inventory from S-07                                                       |
| `userBalance`  | `kd_balance`, already served by the existing balance interception             |
| `upgradeSkins` | **Derivable** — the 2635 items across the 101 drop tables are a natural catalogue |
| `upgrade`      | Compute chance, roll, award target or consume stake                           |

`upgradeSkins` is the only genuinely new data, and the archive already contains a large, price-annotated, rarity-annotated item pool to build it from.

### Guard rails implied by the parameters

- `minMultiplier: 1.1` — the target must be worth at least 1.1× the stake, so an "upgrade" is always a real step up.
- `minChance: 0.01` — a floor below which an attempt should be refused rather than offered at ~0%.
- `maxSelectionCount: 15` — at most 15 skins staked at once.

### Page state

`en/skins/Upgrader.html` is already patched (de-mangled, `simulator.js` injected, `isLoggedIn: true`) and loads `upgrader.305b88b30a0e10765408.bundle.js`. It also opens a `socket.io` connection to `key-drop.io:3001` for stats, which will fail offline — the same dead socket `livedrop-ticker` (S-09) addresses.

## Code References

- `public/keydrop/en/skins/Upgrader.html` — `__upgraderEndpoints`, `__upgraderInitialData`, `__upgraderActions`, `__upgraderLang`
- `public/keydrop/web/KD/jsm/upgrader.305b88b30a0e10765408.bundle.js` — `ve` (value sum), `be` (raw chance), `ye` (capped percentage), `ke` / `Se` (component displays)
- `context/changes/skins-cases-open/plan.md` — the endpoint-table-driven interception this slice extends
- `context/changes/inventory/plan.md` — supplies `userSkins` and the award/removal paths
- `public/keydrop/simulator.js:38-47` — `weightedDraw`, the existing RNG pattern

## Architecture Insights

- **The parked rationale should have been checked against the archive.** "Bot-based, needs a server" described the *multiplayer* upgrader from the seed idea; the shipped keydrop upgrader is single-player against the house. This is worth remembering as a pattern — the PRD's Non-Goals inherited an assumption from the seed note rather than from the code.
- **This slice is mostly plumbing, not game design.** The mechanic is fully specified; the work is wiring four endpoints and sourcing a catalogue.
- **It composes with S-01's interception design.** Because that slice routes by each page's declared endpoint table, the upgrader's four endpoints are handled by the same mechanism rather than needing a parallel one.
- **It is the first slice that can *destroy* inventory**, which makes the ordering of "consume stake" versus "award target" a correctness question, not a style one.

## Historical Context (from prior changes)

- `context/foundation/prd.md` §Non-Goals — the original deferral, reversed 2026-08-04 with rationale recorded.
- `context/foundation/shape-notes.md` seed idea — *"simulate somehow the things like upgrader (with bots or sth for now but later maybe online with other…)"*. The "bots" idea was about a future multiplayer variant; the actual keydrop upgrader never needed them.

## Open Questions

None blocking. The mechanic, parameters, and formula are fully determined. The `upgradeSkins` catalogue composition (which of the 2635 items to expose, and how to band them by price) is a plan-level design choice.
