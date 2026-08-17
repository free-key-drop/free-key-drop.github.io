# Wallet and Session Integrity Implementation Plan

## Overview

Enforce that a case cannot be opened without sufficient balance, and render the balance inside the real page header instead of a floating box. This is roadmap **S-03**, covering FR-001, FR-005, FR-006, FR-007, and FR-008.

## Current State Analysis

Two distinct problems, one of which is larger than it first appears.

**FR-005 is simply unimplemented.** `simulator.js:151-158` computes the price and deducts unconditionally:

```js
var price = parseFloat(caseData.price) || 0;
for (var k = 0; k < count; k++) { … setBalance(getBalance() - price); }
```

There is no precondition check. Combined with `setBalance`'s clamp-to-zero (line 15), a player with 5.20 can open a 19.75 case and simply land at 0.00 — the clamp converts "should have been refused" into "succeeded at a floor", which is exactly the phantom-deduction class the PRD guardrail forbids.

**There is no real balance element to render into.** `refreshBalanceUI` (lines 26-39) targets `.saldo_punkty` and `window.updateBalanceNumbers` — **neither exists anywhere in `en/`**. The cause is upstream: the entire archive was scraped *logged out*.

| Page                                | `isLoggedIn` | `var LOGIN` |
| ----------------------------------- | ------------ | ----------- |
| `pl/category/brass.html` (original) | `false`      | `0`         |
| `en/category/brass.html` (patched)  | `true`       | `1`         |

Flipping a flag does not conjure markup the scraper never saw. `saldo_punkty` appears in exactly two files — `simulator.js` itself and keydrop's `web/KD/js/app.js` — and in **zero** page HTML. So both of `refreshBalanceUI`'s preferred paths are dead on arrival, and `swapHeaderToLoggedIn` (lines 206-219) falls back to appending a `div#sim-balance-display` as the header's last child, which lands over the nav.

**Already satisfied, needing regression coverage only:** FR-001 (session flags patched, `window.LOGIN = 1` set on boot, login modal triggers hidden) and FR-008 (persistence via `localStorage`, verified surviving navigation).

## Desired End State

The balance sits in the page header as a natural part of it, and an unaffordable opening is refused clearly — with the balance untouched and no resemblance to an error state.

### Key Discoveries:

- `simulator.js:151-158` — unconditional deduction; the gate must be added **before** the loop.
- Skins pages have `maxRollsLength: 5`, so the check is against `price × count`, not a single unit.
- `simulator.js:15` — the zero-clamp masks overdraft; it should remain as a safety net, not as the enforcement mechanism.
- The real header is `<header class="sticky top-0 z-20 bg-repeat md:relative bg-navy-600">` wrapping `<div class="container flex h-20 md:h-24">` — compiled Tailwind-style utilities with keydrop's palette. A constructed element should join that flex row and reuse those classes to inherit the look at both breakpoints.
- The header's `background-image` still points at the live CDN and will fail — cosmetic, unrelated to this change, worth not confusing with it.
- A refused opening must **not** reuse the page's generic error toast, which is the same surface D2 produced ("Something went wrong"); a legitimate refusal would be indistinguishable from a bug.

## What We're NOT Doing

- Not restoring keydrop's original logged-in header markup — it does not exist in the archive and cannot be recovered.
- Not building the admin top-up flow — that is `hidden-admin-panel` (S-04).
- Not fixing the header background image or other CDN-dependent decoration.
- Not adding history or stats — that is `opening-history-stats` (S-06).
- Not changing drop probabilities, interception, or artwork behaviour.

## Implementation Approach

Add the affordability gate at the single point where cost is known and before any state is written, then replace the floating balance box with an element constructed into the header's existing flex row.

The gate is the higher-value half: it closes a correctness hole the PRD explicitly kept as must-have, reasoning that *"enforcement makes the simulator feel real — that's the point."*

For the refusal surface, this plan chooses **disable-and-explain**: when the balance cannot cover `price × count`, the open control is visibly unavailable and an inline message states why. This keeps a legitimate refusal clearly distinct from an error, and needs no modal. *(If a keydrop-native modal is preferred, that is a straightforward substitution — the gate logic is unaffected.)*

## Critical Implementation Details

**Check before the loop, not inside it.** A per-iteration check on a five-roll would allow a partial opening — three items awarded, two refused — leaving the player in a state the real site never produces. Compute total cost first and refuse the whole action atomically.

**Do not surface refusals through the page's error handler.** That path renders the same generic toast as a genuine failure, which would make the affordability gate look like the bug that D2 was.

**The header element is constructed, not restored.** There is no original markup to match against, so the acceptance bar is "reads as part of the header at both breakpoints", verified visually — not "matches a reference element".

**Keep the zero-clamp.** It is correct defensive behaviour; it just must stop being the only thing standing between the player and an overdraft.

---

## Phase 1: Affordability enforcement

### Overview

Refuse openings the balance cannot cover, atomically and legibly.

### Changes Required:

#### 1. Pre-flight affordability gate

**File**: `public/keydrop/simulator.js`

**Intent**: Prevent an opening whose total cost exceeds the current balance, so the wallet can never go negative-then-clamped.

**Contract**: In the open handler, before any draw or balance write, compute `price × count` and compare against the current balance. If insufficient, return without awarding items and without modifying `kd_balance` or `kd_next_loser_id`. The response must be distinguishable by the caller from a server error so the page does not render its generic failure toast. The existing zero-clamp in `setBalance` remains untouched.

#### 2. Refusal surface

**File**: `public/keydrop/simulator.js`

**Intent**: Tell the player why the opening did not happen, without it reading as a malfunction.

**Contract**: When the balance cannot cover the currently-selected roll count, the open control is presented as unavailable and an inline explanation names the shortfall. State updates when the balance changes or the roll count is changed, so selecting a lower count re-enables the control if affordable.

### Success Criteria:

#### Automated Verification:

- With balance below the case price, an opening awards nothing and leaves `kd_balance` unchanged
- With balance below `price × 5` but above `price`, a five-roll is refused while a single roll succeeds
- A refused opening does not increment `kd_next_loser_id`
- A refused opening does not trigger the page's generic error toast
- With sufficient balance, opening still succeeds and deducts exactly `price × count`
- Balance never reaches a negative value in `localStorage`
- `verification-harness`'s affordability test goes from red to green

#### Manual Verification:

- With a low balance the open button is visibly unavailable and the reason is clear
- Lowering the roll count re-enables opening when it becomes affordable
- Topping up via the admin panel re-enables the control
- A refusal never looks like the "Something went wrong" failure

**Implementation Note**: Runs unattended — `npm run verify` is the gate. Report, do not pause. If a success criterion cannot be met, stop and say why rather than weakening the criterion.

---

## Phase 2: Balance in the real header

### Overview

Replace the floating balance box with an element built into the header's layout.

### Changes Required:

#### 1. Header balance element

**File**: `public/keydrop/simulator.js`

**Intent**: Present the balance as part of the site rather than as an overlay, satisfying FR-006 without breaking the 1:1 guardrail.

**Contract**: `swapHeaderToLoggedIn` inserts the balance into the header's existing `container flex` row rather than appending to `<header>`, reusing the surrounding utility classes so it inherits the palette and the `h-20 md:h-24` sizing. The `#sim-balance-display` overlay is removed. The element must render correctly at both the mobile and desktop breakpoints the header defines.

#### 2. Balance refresh path

**File**: `public/keydrop/simulator.js`

**Intent**: Make `refreshBalanceUI` update the element that actually exists.

**Contract**: `refreshBalanceUI` updates the constructed header element. The dead `.saldo_punkty` and `updateBalanceNumbers` paths are removed or retained only as harmless no-ops. All existing callers — boot, post-`setBalance`, and the `storage` listener from `hidden-admin-panel` if present — continue to work unchanged.

### Success Criteria:

#### Automated Verification:

- The balance element exists inside the header's container row, not as a direct child of `<header>`
- `#sim-balance-display` no longer appears in the DOM
- The displayed value matches `kd_balance` on load
- The display updates immediately after an opening, without reload
- The balance is present on a game-key page, a skins page, and a hub page
- FR-008 regression: balance survives a page reload and cross-page navigation
- FR-001 regression: no login prompt appears and `window.LOGIN` is 1

#### Manual Verification:

- The balance reads as part of the header, with no overlap of the nav or logo
- Rendering is correct at both a narrow and a wide viewport
- Value formatting matches the two-decimal convention used elsewhere
- Nothing about the header suggests a logged-out state

**Implementation Note**: **Pause here.** The header element is *constructed*, not restored — the archive was scraped logged out, so there is no reference markup to compare against and no automated check can judge whether it looks right.

---

## Testing Strategy

The affordability gate is exact-value arithmetic and is fully covered by automated assertions. The header element is visual and depends on a constructed layout with no reference to compare against, so its acceptance is manual and explicitly breakpoint-aware.

### Manual Testing Steps:

1. Set the balance below a case price via the admin panel; confirm the open control is unavailable and explains why.
2. Select a lower roll count on a skins page; confirm affordability re-evaluates.
3. Top up; confirm the control re-enables without a reload.
4. Open a case; confirm the header balance updates immediately and by the correct amount.
5. Resize between narrow and wide; confirm the header layout holds.
6. Reload and navigate between pages; confirm the balance persists.

## Performance Considerations

None meaningful. The gate is one comparison before an already-synchronous handler, and the header element is constructed once per page load.

## Migration Notes

No migration. `localStorage` keys and semantics are unchanged. Players whose balance was previously driven to `0` by an unenforced overdraft keep that value; the admin panel is the intended way to restore it.

## References

- Related research: `context/changes/wallet-session-integrity/research.md`
- Prerequisites: `context/changes/skins-cases-open/plan.md`, `context/changes/gamekey-cases-open/plan.md` — a working open flow on both page types is required to verify the gate
- Related: `context/changes/hidden-admin-panel/plan.md` (top-up path used in manual testing)
- Requirement rationale: `context/foundation/prd.md` FR-005 Socrates note
- Header markup reference: `public/keydrop/en/category/brass.html`
- Logged-out scrape evidence: `public/keydrop/pl/category/brass.html`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles.

### Phase 1: Affordability enforcement

#### Automated

- [x] 1.1 Insufficient balance awards nothing and leaves `kd_balance` unchanged — 693d3c8
- [x] 1.2 Five-roll refused while single roll succeeds at the same balance — 693d3c8
- [x] 1.3 Refused opening does not increment `kd_next_loser_id` — 693d3c8
- [x] 1.4 Refusal does not trigger the page's generic error toast — 693d3c8
- [x] 1.5 Sufficient balance still deducts exactly `price × count` — 693d3c8
- [x] 1.6 Balance never stores a negative value — 693d3c8
- [x] 1.7 Harness affordability test goes green — 693d3c8

#### Manual

- [x] 1.8 Open control visibly unavailable with a clear reason — 693d3c8
- [x] 1.9 Lowering roll count re-enables opening when affordable — 693d3c8
- [x] 1.10 Admin top-up re-enables the control — 693d3c8
- [x] 1.11 Refusal never resembles an error state — 693d3c8

### Phase 2: Balance in the real header

#### Automated

- [x] 2.1 Balance element sits inside the header container row — 7ac54b3
- [x] 2.2 `#sim-balance-display` no longer in the DOM — 7ac54b3
- [x] 2.3 Displayed value matches `kd_balance` on load — 7ac54b3
- [x] 2.4 Display updates immediately after an opening — 7ac54b3
- [x] 2.5 Present on game-key, skins, and hub pages — 7ac54b3
- [x] 2.6 FR-008 regression: balance survives reload and navigation — 7ac54b3
- [x] 2.7 FR-001 regression: no login prompt, `window.LOGIN` is 1 — 7ac54b3

#### Manual

- [x] 2.8 Reads as part of the header with no overlap — 7ac54b3
- [x] 2.9 Correct at narrow and wide viewports — 7ac54b3
- [x] 2.10 Formatting matches the two-decimal convention — 7ac54b3
- [x] 2.11 Nothing suggests a logged-out state — 7ac54b3
