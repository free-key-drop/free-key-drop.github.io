# Upgrader Target Validation Message Implementation Plan

## Overview

The upgrader shows "You can't upgrade to a cheaper skin" whenever a selection is invalid — but that text is only accurate for one of two unrelated failure reasons the bundle conflates into a single check. Staking a cheap item against a very expensive target (a legitimate, low-chance upgrade) trips the *other* reason and gets the same, wrong-sounding message. This plan fixes the message text, not the underlying logic (which is already correct).

## Current State Analysis

- The message lives in `public/keydrop/en/skins/Upgrader.html:1000-1002`, a locally-editable lang table (`window.__upgraderLang.notifications.invalidSelection`), not inside the compiled third-party bundle.
- The bundle's own validation function (minified, `upgrader.305b88b30a0e10765408.bundle.js`) combines two independent checks into one boolean before showing this message:
  1. **Price-direction check**: each target must cost at least `stakeValue × minMultiplier` — correctly implemented, and the only case where "cheaper" is an accurate description.
  2. **Minimum-chance floor**: the computed chance (`(stake × (1 − kdp)) / targetValue`) must be at least `minChance` (0.01, from `Upgrader.html:966`) — a completely different reason, unrelated to "cheaper," that fails for a cheap-stake-vs-very-expensive-target upgrade (confirmed by walkthrough: stake 5 vs target 5000 → chance 0.0009 < 0.01).
- Both checks are correct and match the archive's recovered parameters (`upgrader/plan.md`: `chance = min((stake × (1 − kdp)) / targetValue, maxChance)`) — this is not a logic bug, it's a wording bug. The bundle shows the same generic toast regardless of which check failed, and has no hook this project's established interception pattern can reach to distinguish them without patching internal, unexposed bundle closures — something this project avoids in favor of supplying correct data instead.
- **Scope, confirmed with the user**: reword the shared message to something true for both failure reasons, rather than attempting to distinguish which one fired.

### Key Discoveries:

- The lang table is genuinely local, editable HTML (`Upgrader.html:1000-1002`) — no bundle patch or runtime interception needed, unlike most of this project's fixes.
- `simulator.js`'s own server-side upgrade handler (`handleUpgrade`, `simulator.js:1728,1732`) already refuses with correctly distinct, separately-labeled reasons (`minMultiplier` vs `minChance`) — this bug is purely in the client-side pre-flight toast the bundle shows before a request is ever sent, not in the actual settlement logic.

## Desired End State

Attempting an invalid upgrade selection (either a too-cheap target, or a target so expensive the chance falls below the minimum) shows "This upgrade isn't available for this target" instead of the current message, which falsely claims "cheaper" in the second case.

Verified by: triggering both failure modes in-browser (a target priced below the stake, and a target priced so high the chance drops below 1%) and confirming both show the new, accurate text.

## What We're NOT Doing

- **Not changing the upgrade chance formula, minMultiplier, or minChance values** — all already correct and archive-authoritative.
- **Not attempting to distinguish the two failure reasons in the UI** — confirmed with the user; a single, always-true message is the chosen fix, not a two-message split (which would require patching unexposed bundle internals).
- **Not touching `handleUpgrade`'s server-side refusal logic** — already correct and already distinguishes its two reasons internally; this plan only touches the client-side pre-flight toast text.

## Implementation Approach

Single-phase, single-file text change.

## Phase 1: Reword the invalid-selection message

### Overview

Replace the misleading message text in the local lang table.

### Changes Required:

#### 1. Lang table message

**File**: `public/keydrop/en/skins/Upgrader.html`

**Intent**: The `defaultMessage` field shown whenever an upgrade selection is invalid, for either failure reason, should not specifically (and sometimes wrongly) claim the target is "cheaper."

**Contract**: `notifications.invalidSelection.defaultMessage` (~line 1000-1002) changes from `"You can't upgrade to a cheaper skins"` to `"This upgrade isn't available for this target"`. The `title` field ("Invalid selection") is accurate as-is and unchanged.

### Success Criteria:

#### Automated Verification:

- [ ] `npm run verify` passes
- [ ] `grep -c "cheaper" public/keydrop/en/skins/Upgrader.html` returns 0

#### Manual Verification:

- [ ] Stake a cheap item against a target priced below the stake (the genuine "cheaper" case): the new message appears, no console error
- [ ] Stake a cheap item against a target priced so high the computed chance falls below 1% (e.g. stake ~5 vs target ~5000): the new message appears (not the old "cheaper" text) — this is the case the user actually hit

## Testing Strategy

### Manual Testing Steps:

1. Open the upgrader with a low-value item in inventory.
2. Select a target priced just below the stake value — confirm the new message shows.
3. Select a target priced extremely high relative to the stake (chance-floor case) — confirm the new message shows here too, not the old "cheaper" wording.

## References

- Related prior work: `context/changes/upgrader/plan.md` (recovered chance formula and minChance/minMultiplier parameters this plan does not change)

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands.

### Phase 1: Reword the invalid-selection message

#### Automated

- [x] 1.1 `npm run verify` passes — d74332e
- [x] 1.2 No remaining "cheaper" string in `Upgrader.html` — d74332e

#### Manual

- [x] 1.3 Genuine "target cheaper than stake" case shows the new message — d74332e
- [x] 1.4 Chance-floor case (cheap stake, very expensive target) shows the new message, not the old wrong one — d74332e
