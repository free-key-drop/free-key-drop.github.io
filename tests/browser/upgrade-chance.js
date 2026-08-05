// The chance formula recovered verbatim from the upgrader bundle's `be`/`ye`
// functions (upgrader plan.md): chance = min((stake × (1 − kdp)) / targetValue, maxChance)
// where stake = Σ(staked skin prices) + staked balance.
//
// Written here, ahead of the feature, per verification-harness's design:
// these assertions must not be self-graded by the change that builds them.
// Once upgrader (S-08) ships its own chance function, it should expose and
// reuse this definition (or this module should import theirs) the same way
// wallet.js mirrors simulator.js — never two independent copies of the
// same formula.
export function computeUpgradeChance({ stakeValue, targetValue, kdp, maxChance }) {
  return Math.min((stakeValue * (1 - kdp)) / targetValue, maxChance);
}
