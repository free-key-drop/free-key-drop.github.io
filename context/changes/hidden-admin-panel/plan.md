# Hidden Admin Panel Implementation Plan

## Overview

Add a login-free page at an obscure path where the owner can top up, overwrite, and reset the virtual balance. This is roadmap **S-04**, covering FR-009 through FR-011 and FR-013. It creates one new file and modifies one existing file, so it runs fully in parallel with the gameplay work.

## Current State Analysis

The wallet is entirely `localStorage`, with two keys and a small set of rules enforced in `simulator.js`:

| Key                | Type   | Default | Written by                            |
| ------------------ | ------ | ------- | ------------------------------------- |
| `kd_balance`       | number | `100`   | `setBalance()` (lines 12-18)          |
| `kd_next_loser_id` | int    | `1000`  | `nextLoserId()` (lines 20-24)         |

- **Read** (`getBalance`, lines 7-10): `parseFloat`; if `NaN`, falls back to `STARTING_BALANCE` (100).
- **Write** (`setBalance`): `Math.round(val * 100) / 100`, then clamp negatives to `0`, then persist and refresh UI.

There is no admin surface today. The previous change explicitly deferred a top-up UI, accepting a fixed starting balance.

`refreshBalanceUI()` runs only within its own document — nothing listens for `localStorage` changes from another tab.

## Desired End State

Loading the panel's path shows the current balance and offers add, set, and reset. Writes are immediately visible to an already-open game tab. The panel's arithmetic is indistinguishable from the simulator's.

### Key Discoveries:

- `simulator.js:12-18` — the rounding-then-clamp rule the panel must reproduce exactly, or the PRD's no-phantom-deduction guardrail breaks at the seam between two writers.
- `simulator.js:7-10` — **deleting `kd_balance` yields 100, not 0.** "Reset to zero" therefore means *writing* `0`, not removing the key. This is the easiest bug to introduce here.
- Introducing the panel makes the wallet a two-writer system for the first time; today `simulator.js` is the only writer.
- Per `prd.md` §Access Control, the panel has **no credentials** — the site is static, so the page is readable by anyone who knows the path. This is an accepted product decision, not an oversight.
- FR-013's "reset history" has no target yet — history is `opening-history-stats` (S-06), not built. Reset must be structured so adding keys later is a one-line change.
- Mirror paths in use: `en/`, `pl/` and 12 other locales, `web/`, `csgo_icons/`, `uploads/`, `images/`, `game/`. A new file at the mirror root cannot collide.

## What We're NOT Doing

- Not adding authentication of any kind — explicitly out of scope per the PRD.
- Not building history or stats display — that is `opening-history-stats` (S-06).
- Not changing how the game reads the balance, beyond adding cross-tab propagation.
- Not modifying any mirrored keydrop page.
- Not styling the panel to match keydrop — it is an owner tool, not part of the simulated site.

## Implementation Approach

Ship a single self-contained HTML page inside the mirror that reads and writes the same `localStorage` keys the simulator uses. Because correctness depends on both writers agreeing on the rounding and clamping rule, the rule is exported from `simulator.js` and consumed by the panel rather than reimplemented — a second copy would drift.

Add a `storage` event listener to `simulator.js` so an open game tab reflects panel changes without a reload.

## Critical Implementation Details

**Reset writes zero; it does not delete.** `getBalance()` treats a missing or unparseable value as `100`, so clearing the key produces a full wallet — the opposite of the intent. FR-013 requires the balance to land on `0`.

**The rounding rule must have exactly one definition.** Two writers applying `Math.round(v*100)/100` independently is how rounding drift enters a system. Expose the existing helper and use it from both sides.

**The panel must not be reachable by guessing.** It carries no auth, so its only protection is the path. Do not link to it from any mirrored page, and do not add it to any index.

---

## Phase 1: Panel with balance display, add, and set

### Overview

Create the admin page and expose the simulator's wallet rules for reuse.

### Changes Required:

#### 1. Wallet rule exposure

**File**: `public/keydrop/simulator.js`

**Intent**: Make the canonical balance read/write rules reusable by a second writer so the rounding and clamping logic has one definition.

**Contract**: `getBalance` and `setBalance` (with their existing rounding-then-clamp semantics) become reachable from another document context — e.g. via a small namespaced global. Existing internal call sites and behaviour are unchanged; this is exposure only, not a rewrite.

#### 2. Admin page

**File**: `public/keydrop/kd-admin-7f3a91.html` (new)

**Intent**: Give the owner a direct surface for balance control, reachable only by knowing the path.

**Contract**: A self-contained page (no build step, no external requests) that:

- displays the current balance on load, read through the shared rule;
- **adds** a user-supplied amount to the current balance (FR-010);
- **sets** the balance to a supplied absolute amount (FR-011);
- rejects non-numeric input without writing;
- applies the shared rounding-and-clamp rule to every write, never bespoke arithmetic.

The page is not linked from anywhere in the mirror.

### Success Criteria:

#### Automated Verification:

- The panel path serves 200 and the file contains no external resource references
- Setting the balance to a value writes exactly that value to `kd_balance`
- Adding an amount produces `previous + amount`, rounded to 2 decimals
- Adding a fractional amount that would drift (e.g. repeated `0.1` additions) stays exact
- A negative set clamps to `0`
- Non-numeric input leaves `kd_balance` unchanged
- No page in `public/keydrop/` links to the panel path

#### Manual Verification:

- Opening the panel shows the balance the game last left
- After a top-up, reloading a case page shows the new balance
- The panel is usable without any keydrop styling knowledge

**Implementation Note**: Runs unattended — `npm run verify` is the gate. Report, do not pause. If a success criterion cannot be met, stop and say why rather than weakening the criterion.

---

## Phase 2: Reset and cross-tab propagation

### Overview

Add the reset control and make an open game tab observe panel writes live.

### Changes Required:

#### 1. Reset control

**File**: `public/keydrop/kd-admin-7f3a91.html`

**Intent**: Let the owner wipe wallet state back to zero (FR-013).

**Contract**: Reset **writes** `0` to `kd_balance` (it must not remove the key, which would restore the 100 default) and resets `kd_next_loser_id` to its initial value. The set of keys cleared is defined in one place so `opening-history-stats` can extend it by adding to that list. The action requires an explicit in-page confirmation step so it cannot be triggered by a stray click.

#### 2. Cross-tab propagation

**File**: `public/keydrop/simulator.js`

**Intent**: Make a game tab reflect balance changes made in the panel without a manual reload.

**Contract**: A `storage` event listener refreshes the balance UI when `kd_balance` changes in another document. It must not re-enter the write path — refresh display only, never call `setBalance` in response to an event, or two open tabs will loop.

### Success Criteria:

#### Automated Verification:

- Reset leaves `kd_balance` equal to `0`, not absent and not `100`
- Reset restores `kd_next_loser_id` to its initial value
- Reset requires confirmation — a single action without confirming does not clear
- A simulated `storage` event for `kd_balance` updates the displayed balance
- A `storage` event does not trigger a `kd_balance` write

#### Manual Verification:

- With a case page and the panel open side by side, a top-up in the panel updates the game tab without reload
- Reset returns the balance to `0`, and opening a case is then refused once `wallet-session-integrity` lands
- Two open game tabs do not fight over the value

**Implementation Note**: Runs unattended — `npm run verify` is the gate. Report, do not pause. If a success criterion cannot be met, stop and say why rather than weakening the criterion.

---

## Testing Strategy

Wallet arithmetic is the risk here, not UI. The automated criteria focus on exact values across add, set, clamp, and reset, since a rounding discrepancy between the two writers is precisely what the PRD guardrail forbids.

**The automated criteria above are already written as specs in `verification-harness` (F-02) Phase 3**, owned by this change and reported as pending until this change's status flips to `implemented`. They arm themselves at that point — so `npm run verify` is the acceptance gate here, not a self-written check. Correcting a selector or the panel path in those specs is expected; changing an asserted value is not, and must be called out explicitly if it happens.

### Manual Testing Steps:

1. Open the panel, note the balance, set it to a known value, reload a case page and confirm it matches.
2. Add a fractional amount repeatedly; confirm no drift accumulates.
3. Attempt a negative set; confirm it clamps to `0`.
4. Reset; confirm the balance is `0` and not `100`.
5. With both tabs open, top up and watch the game tab update live.

## Performance Considerations

None — a single static page performing two `localStorage` operations.

## Migration Notes

No migration. Existing wallet values are read as-is; the panel introduces no new keys. Reverting removes the page and the listener, leaving stored balances untouched.

## References

- Related research: `context/changes/hidden-admin-panel/research.md`
- Prerequisite: `context/changes/static-serve-baseline/plan.md`
- Access model: `context/foundation/prd.md` §Access Control
- Wallet rules: `public/keydrop/simulator.js:7-24`
- Deferred by: `context/changes/simulator-skins-nav/plan.md` §What We're NOT Doing

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles.

### Phase 1: Panel with balance display, add, and set

#### Automated

- [x] 1.1 Panel path serves 200 with no external resource references — c70657d
- [x] 1.2 Set writes exactly the supplied value — c70657d
- [x] 1.3 Add produces `previous + amount` rounded to 2 decimals — c70657d
- [x] 1.4 Repeated fractional additions stay exact — c70657d
- [x] 1.5 Negative set clamps to `0` — c70657d
- [x] 1.6 Non-numeric input leaves the balance unchanged — c70657d
- [x] 1.7 No mirrored page links to the panel path — c70657d

#### Manual

- [x] 1.8 Panel shows the balance the game last left — c70657d
- [x] 1.9 Top-up is reflected on a reloaded case page — c70657d

### Phase 2: Reset and cross-tab propagation

#### Automated

- [x] 2.1 Reset leaves `kd_balance` equal to `0` — be68e6e
- [x] 2.2 Reset restores `kd_next_loser_id` — be68e6e
- [x] 2.3 Reset requires explicit confirmation — be68e6e
- [x] 2.4 A `storage` event updates the displayed balance — be68e6e
- [x] 2.5 A `storage` event triggers no write — be68e6e

#### Manual

- [x] 2.6 Panel top-up updates an open game tab live — be68e6e
- [x] 2.7 Reset returns the balance to `0` — be68e6e
- [x] 2.8 Two open game tabs do not fight over the value — be68e6e
