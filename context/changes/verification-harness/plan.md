# Verification Harness Implementation Plan

## Overview

Introduce `npm run verify` — a four-tier check that proves the simulator actually works, so an unattended `/10x-implement` run can validate its own output. This is roadmap **F-02**, and it is the direct mitigation for how the previous change shipped: marked `implemented` while 100 of 101 case pages were broken, because its success criteria were `grep -c` against a single file.

Tiers 1 and 2 cover what exists today. Tier 3 covers the two slices whose correctness risk is arithmetic rather than visual — `hidden-admin-panel` (S-04) and `upgrader` (S-08) — by shipping their assertions here, ahead of the features, so neither slice can be self-graded by the change that builds it. Tier 4 covers the property nothing else in the project asserts at all: that the spin animates, the sounds play, and the page stays silent on the network.

## Current State Analysis

There is no test tooling of any kind — no runner, no browser automation, no assertions. Verification to date has been manual spot-checking plus greps on one representative file per phase.

Two defects currently in the tree define what the harness must catch, and they differ in an instructive way:

- **D1** — 13 game-key pages retain Cloudflare `type="<hex>-text/javascript"` mangling. Fully greppable.
- **D2** — 87 skins pages are structurally perfect and still fail, because `endpoints.open` is a URL the interceptor does not match. **No static check on the page finds this.**

That asymmetry is why one tier is insufficient. A structural sweep would have caught D1 and missed D2 entirely.

Favourable properties for testing: all wallet state lives in `localStorage` (`kd_balance`, `kd_next_loser_id`), and the open call returns a synthetic JSON response, so results are observable without depending on animation timing.

## Desired End State

`npm run verify` runs a structural audit over `en/`, a browser test that opens a real case, a settlement tier covering the wallet-arithmetic slices, and a fidelity tier covering the spin, the sounds, and network cleanliness — then exits non-zero if any *unowned* check fails. Running it on the current tree **correctly reports D1 and D2 as failures**. After `gamekey-cases-open` and `skins-cases-open` land, it passes — the tier-3 specs stay pending against their owning changes until those slices are built, and flip to blocking the moment they are.

### Key Discoveries:

- `public/keydrop/simulator.js:144` matches only `/game/cases/open`; skins pages declare `.../en/skins/open` — the D2 root cause, invisible to page-level static checks.
- The endpoint set is small and closed: exactly 2 distinct `open` values, plus `balance`, `sell`, `sellAll` consistent across all 101 pages. This makes a cross-file invariant tractable.
- `simulator.js:12-18` — `setBalance` rounds via `Math.round(val*100)/100` then clamps negatives to 0. The clamp masks overdraft, so balance assertions must use exact expected values.
- `simulator.js:38-47` — `weightedDraw` uses `Math.random()`; `loser_id` increments through `localStorage`, so it is stateful across runs and must be cleared between tests.
- `public/keydrop/en/category/brass.html` is the only page that works end-to-end today — the natural game-key fixture and the oracle for "correct".
- Pages reference `socket.io` against `key-drop.io:3001`, which will fail offline and must not fail the suite.
- 13 non-English locale folders (~1300 pages) are unpatched by decision; any repo-wide grep must be scoped to `en/` or it produces ~1300 false failures.

## What We're NOT Doing

- Not fixing D1 or D2 — those are `gamekey-cases-open` and `skins-cases-open`. This change only proves they exist.
- Not testing all 101 pages in a browser; structural invariants carry the "every case" guarantee.
- Not stubbing `Math.random` or asserting which item dropped.
- Not adding a case-drop distribution test. (Tier 3 *does* carry a win-rate check for the upgrader, because there the probability **is** the mechanic and a wrong `kdp` is otherwise undetectable.)
- Not building the admin panel or the upgrader — S-04 and S-08 own the features. Tier 3 owns only their assertions.
- Not writing tier-3 assertions for slices whose risk is visual or structural — `graceful-missing-art`, `livedrop-ticker`, `gold-area` stay on manual acceptance.
- Not fixing any asset, font, or CDN reference — `offline-asset-integrity` (F-03) owns that. Tier 4 only asserts the result.
- Not screenshot or pixel diffing. The real site is gone, so there is no reference image; tier 4 asserts behaviour and network cleanliness, which are checkable, rather than appearance, which is not.
- Not auditing the non-English locale folders.
- Not adding CI — local `npm run verify` only.

## Implementation Approach

Four tiers behind one command.

**Tier 1 — structural audit** asserts *invariants*, not snapshots. The critical one is a cross-file check: every distinct endpoint value declared anywhere in `en/` must be matched by the interceptor in `simulator.js`. That converts D2's defect class — a runtime-only failure — into something greppable, which is the single highest-value thing this harness does.

**Tier 2 — browser test** covers the two page types that genuinely differ (game-key and CS:GO skins). Within a type, pages differ only in data. Assertions are invariant-based: an item was revealed, and the balance fell by exactly `price × count`.

**Tier 3 — settlement tier** covers the two slices where a wrong answer is silent money: the admin panel (a *second* writer to `kd_balance`, so rounding must match `simulator.js` at the seam) and the upgrader (consumes staked property and settles on a probability). These assertions are written here rather than inside S-04 and S-08 because a change that ships its own acceptance test grades itself — exactly the failure this harness exists to prevent.

**Tier 4 — fidelity tier** asserts what no state check can see: the spin animation reaches a settled end state, the three sounds load and fire, the revealed item matches the item the response carried, and an offline opening produces zero failed requests. It is the only tier with no oracle — the real site cannot be diffed against — so it asserts *behaviour and cleanliness*, never appearance.

**Pending vs. failing.** Tier 3 targets features that do not exist yet, so a plain run would be a wall of meaningless red. Every spec declares its owning change; the runner resolves each owner's status and reports a spec against an unbuilt feature as `PENDING (owned by <change-id>)`, excluded from the exit code. Once the owning change is `implemented`, the same spec becomes blocking with no edit to the spec itself. This also fixes an existing hole: without it, the Phase 2 affordability test would keep `verify` permanently non-zero and useless as a gate.

## Critical Implementation Details

**The harness must be red on arrival, and that is the acceptance criterion.** On the current tree the token invariant fails for 13 pages and the endpoint invariant fails for all 87 skins pages. An implementer who tunes the audit until it passes has destroyed the entire value of this change. Phase success is "the harness reports exactly the known defects with accurate counts" — not "the harness is green."

**The affordability test is expected to fail until `wallet-session-integrity` lands.** FR-005 is currently unimplemented — the simulator deducts unconditionally and clamps at zero. Include the test, declare `wallet-session-integrity` as its owner, and let the pending mechanism report it rather than fail the run, so it is not mistaken for a harness bug.

**Ownership is declared per spec, never inferred.** A spec with no declared owner is a blocking spec — that default is deliberate, so forgetting the declaration makes the suite stricter, not laxer. The runner reads change status from `context/changes/<id>/change.md`; a declared owner that does not resolve to a real change is itself a harness failure.

**Tier 3 must reuse the wallet rounding rule, not restate it.** `simulator.js:12-18` rounds via `Math.round(val*100)/100` then clamps negatives to zero. If the tier-3 helper hardcodes its own arithmetic, it will agree with a wrong panel and disagree with a right one. The assertion must be *"the panel's write equals what the simulator's rule produces for the same input"* — the seam is the thing under test.

**The upgrader win-rate check needs a fixed seed or a stated tolerance, and must declare which.** It is the only statistical assertion in the project. An un-tolerated equality check on a random process is a flaky suite, and a flaky suite gets ignored — which is how the current defects shipped.

**Scope every filesystem sweep to `en/`.** The other 13 locale folders are intentionally unpatched.

**Network isolation.** Pages attempt a `socket.io` connection and load external analytics; these will fail offline. The browser tier must not treat page-level network errors or console noise as test failures — only the asserted behaviours matter.

---

## Phase 1: Structural audit and the `verify` entry point

### Overview

Add a script that asserts structural invariants across `en/`, and wire `npm run verify` to it.

### Changes Required:

#### 1. Audit script

**File**: `scripts/audit` (new)

**Intent**: Assert whole-set structural invariants over the patched mirror and exit non-zero with a per-check summary when any fails.

**Contract**: Scoped to `public/keydrop/en/`. Emits a per-check pass/fail line with counts, then exits `0` only if all checks pass. Checks:

- **No Rocket Loader mangling** — zero matches for `type="[a-f0-9]+-text/javascript"`. Must use the generic pattern, never a token list; at least 17 distinct tokens exist. *(Currently fails: 13 pages × 29 occurrences.)*
- **Simulator injected** — all 101 case pages reference `/keydrop/simulator.js`.
- **Session flags patched** — all 101 case pages have `isLoggedIn: true`; none retain `var LOGIN = 0`.
- **Endpoint coverage invariant** — collect every distinct `endpoints.*` value declared across `en/`, and assert each is matched by an interception pattern in `simulator.js`. *(Currently fails: `.../en/skins/open` is unmatched.)*
- **No live CDN references** — no remaining `key-drop.com/web/KD/static/*` icon or flag URLs.
- **One legitimate script type survives** — the genuine `type="text/javascript"` is not stripped.

The endpoint-coverage check is the load-bearing one; it must compare *declared* endpoints against *matched* patterns rather than hardcoding either list.

#### 2. Verify entry point

**File**: `package.json`

**Intent**: Expose a single command that gates a change as done.

**Contract**: `npm run verify` runs the audit and exits non-zero on failure. Phase 2 extends the same command with the browser tier; the composition must be such that either tier failing fails the whole command.

### Success Criteria:

#### Automated Verification:

- `npm run verify` exits non-zero on the current tree
- Output names the mangled-token failure with the count `13` pages
- Output names the endpoint-coverage failure and identifies `/en/skins/open` as unmatched
- The simulator-injection and session-flag checks **pass** (they are already correct)
- Re-running after manually de-mangling one page reduces the reported page count by exactly 1
- No check reports failures from non-English locale folders

#### Manual Verification:

- Reading the output makes it obvious which change owns each failure
- The endpoint check would catch a hypothetical third endpoint added to a new page

**Implementation Note**: **Pause here.** Nothing verifies the verifier — this is the one change with no automated backstop, so every phase of it stops for you. Do not "fix" failing checks; failures here are the correct result.

---

## Phase 2: Browser tier

### Overview

Add browser automation that opens a real case on both page types and asserts the wallet moved correctly.

### Changes Required:

#### 1. Browser test tooling

**Files**: `package.json`, browser-test config (new)

**Intent**: Add Playwright and configure it to drive the locally served mirror.

**Contract**: Tests run against the server started by the `dev` script from `static-serve-baseline` (F-01), using its documented port. Page-level network failures (`socket.io`, analytics) and console noise must not fail tests. Each test clears `kd_balance` and `kd_next_loser_id` before running so `loser_id` state cannot leak between tests.

#### 2. Case-opening tests

**File**: browser test spec (new)

**Intent**: Prove a case actually opens on each of the two page types, and that the wallet math is exact.

**Contract**: Two fixtures — `en/category/brass.html` (game-key) and `en/skins/category/ak-47.html` (CS:GO skins). For each:

- seed `kd_balance` to a known value via `localStorage` before load,
- trigger an opening,
- assert an item element is revealed,
- assert the revealed item's identity appears in that page's `__case.items` drop table,
- assert `kd_balance` equals the seeded value minus `price × count` **exactly** (no tolerance — the PRD forbids rounding drift).

Plus one known-red case: with `kd_balance` seeded below the case price, the opening must be refused and the balance unchanged. Record this as owned by `wallet-session-integrity` (S-03) until that change lands.

#### 3. Compose into `verify`

**File**: `package.json`

**Intent**: Make `npm run verify` run both tiers.

**Contract**: Audit runs first (fast, no server needed), browser tier second. Either failing fails the command.

### Success Criteria:

#### Automated Verification:

- `brass.html` test **passes** — it is the one working page today
- `ak-47.html` test **fails**, and the failure is the D2 symptom (the open call escaping to the network), not a harness error
- Balance assertion on `brass.html` shows an exact decrease equal to the case price
- The affordability test fails and is reported as owned by `wallet-session-integrity`
- Tests pass with no network access to key-drop.com or key-drop.io
- `npm run verify` exits non-zero overall

#### Manual Verification:

- A deliberately broken `simulator.js` (e.g. reverting the balance write) causes a clear, attributable test failure
- Total `npm run verify` runtime is short enough to run on every implement without waiting

**Implementation Note**: **Pause here.** Confirm the two fixtures fail and pass for the reasons stated, not by coincidence — a browser test that passes for the wrong reason is worse than none.

---

## Phase 3: Settlement tier — admin panel and upgrader

### Overview

Add the ownership/pending mechanism, a shared wallet-arithmetic helper, and two spec groups asserting the money behaviour of S-04 and S-08 before either is built.

### Changes Required:

#### 1. Spec ownership and pending resolution

**Files**: browser-test config, a small runner helper (new)

**Intent**: Let a spec target a feature that does not exist yet without turning the suite red, and make it blocking automatically once the feature lands.

**Contract**: A spec declares an owning change id. The helper resolves that id's `status` from `context/changes/<id>/change.md`. Owner not `implemented` → the spec reports `PENDING (owned by <id>)` and is excluded from the exit code; owner `implemented` → the spec runs normally and failures are blocking. Undeclared owner → blocking. Unresolvable owner → harness failure. The run summary lists pending specs and their owners as a distinct block, never mixed with failures. Phase 2's affordability test is migrated onto this mechanism.

#### 2. Wallet-arithmetic helper

**File**: test helper (new)

**Intent**: Give every wallet assertion one definition of "correct", derived from the simulator rather than duplicated.

**Contract**: Exposes the round-then-clamp rule as the simulator applies it (`simulator.js:12-18`), plus seed/read helpers for `kd_balance` and `kd_next_loser_id`. Tier 2 and tier 3 both use it. If `simulator.js` changes its rule, this helper is the single place that follows.

#### 3. Admin panel specs — owner `hidden-admin-panel`

**File**: admin-panel spec (new)

**Intent**: Assert the panel is a faithful second writer to the wallet, and that reset means zero.

**Contract**: Against the panel path declared by S-04. Assertions:

- set writes exactly the given value; add produces `previous + amount` under the shared rounding rule
- repeated fractional adds (e.g. `0.1` × 10) accumulate with no drift
- a negative set clamps to `0`; non-numeric input leaves `kd_balance` unchanged
- **reset leaves `kd_balance === 0`** — not absent, not `100` (deleting the key yields `100`; this is the single easiest bug in the slice)
- reset restores `kd_next_loser_id` to its initial value
- a `storage` event updates the displayed balance and does **not** trigger a write back
- a value written by the panel, then spent by a tier-2 case opening, produces the exact expected balance — the two-writer seam, end to end
- static check (tier 1, runs today): no page under `public/keydrop/` links to the panel path

#### 4. Upgrader specs — owner `upgrader`

**File**: upgrader spec (new)

**Intent**: Assert settlement cannot create or silently destroy value, and that the chance shown is the chance played.

**Contract**: Seeds a known inventory, then asserts:

- chance equals `min((stake × (1 − kdp)) / targetValue, maxChance)` across a table of stake/target combinations, including the `maxChance` cap — with skins alone, balance alone, and both
- page-supplied parameters win over the bundle's internal defaults (`kdp = 0.1`, `maxChance = 0.80`, not `null`/`0.75`)
- a win removes every staked skin and adds exactly one target instance; a loss removes every staked skin and adds nothing
- staked balance is deducted in **both** outcomes, using the shared rounding rule
- refusals below `minMultiplier`, below `minChance`, and above `maxSelectionCount` leave state completely unchanged
- over many trials at a fixed chance, observed win rate is within the declared tolerance (or matches a seeded expectation) — the only guard against a wrong `kdp`
- no sequence of attempts increases total holdings value without a win
- no request from the upgrader page reaches `key-drop.com`

### Success Criteria:

#### Automated Verification:

- On the current tree, all Phase 3 specs report `PENDING`, naming `hidden-admin-panel` or `upgrader`
- Pending specs do not affect the exit code — `npm run verify` still exits non-zero for D1/D2 only
- The Phase 2 affordability test reports `PENDING (owned by wallet-session-integrity)` rather than failing
- Flipping a `change.md` status to `implemented` makes that group's specs run and fail against the absent feature — proving the gate arms itself
- A spec with no declared owner runs as blocking
- A spec declaring a nonexistent change id fails the harness
- The wallet helper agrees with `simulator.js` on a table of values including negatives and third-decimal inputs

#### Manual Verification:

- The summary makes "pending" and "failing" impossible to confuse at a glance
- An implementer picking up S-04 or S-08 can read the spec file and know what "done" means without reading this plan
- The win-rate check's seed or tolerance is stated in the spec, not left implicit

**Implementation Note**: **Pause here.** These specs are written against the plans for S-04 and S-08, not against running code — expect the owning slice to correct selectors and paths, but **not** the asserted arithmetic. A slice that changes a tier-3 assertion to make itself pass must say so explicitly.

---

## Phase 4: Fidelity tier — the spin, the sound, and a clean network log

### Overview

Assert the things a state check cannot see: that the animation runs, the sounds fire, the reveal shows what the API returned, and the page is silent on the network.

### Changes Required:

#### 1. Fidelity spec — owner `skins-cases-open`

**File**: fidelity spec (new)

**Intent**: Prove the opening is an *experience*, not just a correct ledger entry.

**Contract**: Against the tier-2 fixtures, through a real opening:

- the spin animation starts, runs, and reaches a settled end state — asserted on the animation's own completion signal or a stable end-state property, **never** a fixed sleep, which would pass on a broken animation given a long enough wait
- the revealed item is the item the intercepted response returned — the strongest single fidelity assertion available, because it catches the whole display path diverging from the data path
- all three sounds (`loser-start`, `loser-tick`, `loser-end`) load successfully and playback is triggered
- total elapsed time from trigger to settle falls inside a recorded plausible range — a spin that resolves in 50 ms is as wrong as one that never resolves

#### 2. Response-timing realism

**File**: fidelity spec, `public/keydrop/simulator.js`

**Intent**: Establish whether an instantaneous synthetic response breaks an animation written against a network round-trip.

**Contract**: The interceptor currently resolves immediately; the real API did not. Determine empirically whether the case bundle's timeline tolerates a zero-latency response. If it does, assert that and record the finding. If it does not, the fix is a small deliberate delay in the interceptor — and the spec pins the behaviour so it cannot silently regress.

#### 3. Offline cleanliness — owner `offline-asset-integrity`

**File**: fidelity spec

**Intent**: Keep the offline guarantee true after F-03 makes it true once.

**Contract**: With the network unavailable, a full case opening produces **zero** failed requests to `key-drop.com`, `cdn.key-drop.com`, `image.key-drop.com`, or `fonts.gstatic.com`, and no console error attributable to a missing asset. Analytics and the `key-drop.io` socket are excluded by name until `livedrop-ticker` (S-09) stubs them — excluded explicitly, one host at a time, never by broadly ignoring network failures. Also asserts no `@font-face` in `css.css` references a remote host, which is the cheap static half of the same guarantee.

### Success Criteria:

#### Automated Verification:

- On the current tree, the animation and sound specs report `PENDING (owned by skins-cases-open)`
- The cleanliness spec reports `PENDING (owned by offline-asset-integrity)`
- No fidelity spec uses a fixed sleep as its completion signal
- The revealed-item assertion fails if the reveal is forced to display a different item than the response carried
- The host exclusion list is enumerated explicitly, not a blanket network-error suppression
- Tier 4 does not push total `npm run verify` runtime beyond the stated budget

#### Manual Verification:

- Watching a spin while the tier-4 specs run, the assertions describe what is actually on screen
- The recorded plausible timing range came from observing a real opening, not from a guess
- The timing-realism finding is written down either way, so it is not re-investigated later

**Implementation Note**: **Pause here.** Fidelity is the one property with no oracle in this project — the real site is gone and cannot be diffed against. Watch a spin yourself and confirm the assertions match it before accepting this phase.

---

## Testing Strategy

This change *is* the testing strategy for the project. Its own correctness is verified by the inversion above: the harness must report exactly the defects known to exist, must pass the checks known to be satisfied, and must report the not-yet-built as pending rather than broken. A harness that is green on this tree is broken; a harness that is red forever is ignored.

### Manual Testing Steps:

1. Run `npm run verify` — confirm it fails, and that failures map to D1 and D2 only.
2. Confirm the pending block lists the affordability, admin-panel, and upgrader specs with their owning change ids.
3. Temporarily de-mangle one game-key page; re-run; confirm the mangled-page count drops from 13 to 12.
4. Temporarily add a fake endpoint to a page; confirm the endpoint invariant catches it.
5. Temporarily flip `hidden-admin-panel/change.md` to `implemented`; confirm its specs arm themselves and fail against the absent panel.
6. Revert all experiments.

## Performance Considerations

The audit is filesystem-only and should complete in well under a second. The browser tier drives two pages. Keeping total runtime short is a functional requirement, not an optimisation: a harness slow enough to skip is a harness that does not run, which is how the current defects shipped.

Tier 3 is free until S-04 and S-08 land — pending specs are skipped, not executed. When they do arm, the upgrader win-rate check is the only expensive one; it must drive settlement directly rather than through the spin animation, and its trial count is a tuning knob to keep total runtime inside the same budget.

## Migration Notes

None — this change adds files and scripts only. It modifies no product code and cannot alter simulator behaviour.

## References

- Related research: `context/changes/verification-harness/research.md`
- Prerequisite: `context/changes/static-serve-baseline/plan.md` (supplies the serve command and port)
- Tier-3 specs are written against: `context/changes/hidden-admin-panel/plan.md` (panel path, reset semantics, storage propagation) and `context/changes/upgrader/plan.md` (chance formula, settlement rules, parameter precedence)
- Defects this must catch: `context/foundation/archive-recon.md` §D1, §D2
- Root cause of the verification gap: `context/changes/simulator-skins-nav/plan.md` §Success Criteria
- Guardrails being enforced: `context/foundation/prd.md` §Success Criteria

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles.

### Phase 1: Structural audit and the `verify` entry point

#### Automated

- [x] 1.1 `npm run verify` exits non-zero on the current tree — c345c31
- [x] 1.2 Mangled-token failure reported with page count 13 — c345c31
- [x] 1.3 Endpoint-coverage failure identifies `/en/skins/open` as unmatched — c345c31
- [x] 1.4 Simulator-injection and session-flag checks pass — c345c31
- [x] 1.5 De-mangling one page reduces the reported count by exactly 1 — c345c31
- [x] 1.6 No failures reported from non-English locale folders — c345c31

#### Manual

- [x] 1.7 Output makes it obvious which change owns each failure — c345c31
- [x] 1.8 Endpoint check would catch a hypothetical new endpoint — c345c31

### Phase 2: Browser tier

#### Automated

- [x] 2.1 `brass.html` case-opening test passes — 33126fc
- [x] 2.2 `ak-47.html` test fails with the D2 symptom, not a harness error — 33126fc
- [x] 2.3 Balance decreases by exactly the case price on `brass.html` — 33126fc
- [x] 2.4 Affordability test fails, reported as owned by `wallet-session-integrity` — 33126fc
- [x] 2.5 Tests pass with no network access to keydrop domains — 33126fc
- [x] 2.6 `npm run verify` exits non-zero overall — 33126fc

#### Manual

- [x] 2.7 A deliberately broken `simulator.js` produces an attributable failure — 33126fc
- [x] 2.8 Total runtime is short enough to run on every implement — 33126fc

### Phase 3: Settlement tier — admin panel and upgrader

#### Automated

- [x] 3.1 All Phase 3 specs report `PENDING` with their owning change id named — f77946e
- [x] 3.2 Pending specs do not affect the exit code — D1/D2 remain the only failures — f77946e
- [x] 3.3 Affordability test reports `PENDING (owned by wallet-session-integrity)`, not a failure — f77946e
- [x] 3.4 Flipping an owner to `implemented` arms its specs and they fail against the absent feature — f77946e
- [x] 3.5 An undeclared-owner spec runs as blocking; an unresolvable owner fails the harness — f77946e
- [x] 3.6 Wallet helper agrees with `simulator.js` across negatives and third-decimal inputs — f77946e
- [x] 3.7 Admin-panel specs cover set, add, drift, clamp, non-numeric, reset-to-zero, `kd_next_loser_id`, storage propagation, and the two-writer seam — f77946e
- [x] 3.8 Upgrader specs cover the chance table, parameter precedence, win/loss settlement, balance staking, all three refusals, win rate, and no-value-creation — f77946e

#### Manual

- [x] 3.9 Pending and failing are impossible to confuse in the summary — f77946e
- [x] 3.10 An S-04 / S-08 implementer can read the spec and know what done means — f77946e
- [x] 3.11 The win-rate check states its seed or tolerance explicitly — f77946e

### Phase 4: Fidelity tier

#### Automated

- [x] 4.1 Animation and sound specs report `PENDING (owned by skins-cases-open)` — e641754
- [x] 4.2 Cleanliness spec reports `PENDING (owned by offline-asset-integrity)` — e641754
- [x] 4.3 No fidelity spec uses a fixed sleep as a completion signal — e641754
- [x] 4.4 Revealed-item assertion fails when the reveal is forced to diverge from the response — e641754
- [x] 4.5 Host exclusions are enumerated explicitly, not blanket-suppressed — e641754
- [x] 4.6 Tier 4 keeps total `npm run verify` inside the runtime budget — e641754

#### Manual

- [x] 4.7 Assertions match what is actually on screen during a real spin — e641754
- [x] 4.8 The plausible timing range came from observation, not a guess — e641754
- [x] 4.9 The timing-realism finding is recorded either way — e641754
