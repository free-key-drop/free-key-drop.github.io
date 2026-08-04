---
date: 2026-08-04
researcher: Claude (Opus 5)
git_commit: 5354dc8
branch: main
repository: free-key-drop.github.io
topic: "What npm run verify must assert, and what makes case-opening testable"
tags: [research, codebase, testing, playwright, verification]
status: complete
last_updated: 2026-08-04
last_updated_by: Claude (Opus 5)
---

# Research: Verification harness (F-02)

## Research Question

There is no test tooling in this repo. What must `npm run verify` assert so that an unattended `/10x-implement` run can prove a case actually opens, and what in the current code makes that easy or hard?

## Summary

The two defects currently in the tree are the specification for this harness. Both were introduced by a change that was marked `implemented` and verified by grep and spot-check — a structural audit alone would have caught one of them (D1) and would **not** have caught the other (D2), because D2 produces valid-looking HTML that fails only at runtime. That asymmetry is the argument for both layers.

The harness needs two tiers:

1. **Structural audit** — cheap, runs over all `en/` pages, catches whole classes of "patch missed N files".
2. **Browser test** — drives a real page, catches "the patch applied but the behaviour is still wrong".

The system is unusually testable in one respect: the entire result of an opening is observable through `localStorage` and a deterministic JSON response, so tests need not depend on animation timing.

## Detailed Findings

### Both known defects, as test cases

- **D1 (structural, greppable):** 13 pages retain `type="<24-hex>-text/javascript"`. A grep for `type="[a-f0-9]{16,}-text/javascript"` returning non-zero across `en/` is a complete detector.
- **D2 (runtime only):** 87 pages are structurally perfect — de-mangled, `simulator.js` injected, `isLoggedIn: true` — and still fail, because `endpoints.open` is a URL the interceptor does not match. No static check on the page finds this. It only surfaces as a failed network call and a "Something went wrong" toast.

**Design consequence:** the structural tier must additionally assert a *cross-file invariant* — that every distinct `endpoints.*` value found in `en/` is matched by a pattern in `simulator.js`. That converts D2's class of bug into a greppable one for the future.

### Exactly two open endpoints exist

Measured across all 101 case pages:

```
 14  open: 'https://key-drop.com/en/game/cases/open'
 87  open: 'https://key-drop.com/en/skins/open'
101  balance: 'https://key-drop.com/en/balance'   (plus a relative '/balance')
101  sell: 'https://key-drop.com/en/skins/Control/sell/{id}'
101  sellAll: 'https://key-drop.com/en/skins/Control/sell_all'
```

The endpoint set is small and closed, so the invariant check is tractable.

### What is observable after an opening

`simulator.js` returns a synthetic `Response` for the open call:

```json
{"status": true, "data": [{ "...item fields...", "loser_id": 1005, "id_loser": 1005 }]}
```

and writes the new balance to `localStorage` under `kd_balance`, rounded via `Math.round(val * 100) / 100`. A test can therefore:

- seed `kd_balance` before load to control preconditions,
- read `kd_balance` after to assert the exact deduction,
- assert the revealed item's DOM node exists.

This avoids asserting on the spin animation's timing, which is driven by TweenMax and is the least deterministic part of the page.

### Verified-good reference page

`en/category/brass.html` is the one page that currently works end-to-end. Confirmed in-browser: posting to its `endpoints.open` returned a weighted draw with a localised cover path, and the balance moved 21.00 → 5.20 (price 15.80). It is the natural smoke-test fixture and the oracle for "what correct looks like".

### Sources of non-determinism

- `weightedDraw()` uses `Math.random()`. Tests asserting *which* item dropped must stub randomness; tests asserting *that an item dropped and the balance fell by the price* need no stubbing. Prefer the latter as the default assertion.
- `loser_id` increments through `localStorage` key `kd_next_loser_id`, so it is stateful across tests — clear it between runs or assertions on it will drift.
- The live-drop ticker and a `socket.io` connection to `key-drop.io:3001` are referenced by the pages. The socket will fail (offline) and must not be allowed to fail the suite.

### Scoping

Audits must be scoped to `en/`. The 13 other locale folders (~1300 pages) are unpatched by decision and would produce ~1300 false failures on any repo-wide grep.

## Code References

- `public/keydrop/simulator.js:38-47` — `weightedDraw()`, the `Math.random()` source
- `public/keydrop/simulator.js:11-17` — `setBalance()` and the `Math.round(val*100)/100` rounding rule
- `public/keydrop/simulator.js:136-142` — balance interception
- `public/keydrop/simulator.js:144-163` — open interception; matches only `/game/cases/open`
- `public/keydrop/simulator.js:186-187` — fallthrough to real `fetch`, the failure path for D2
- `public/keydrop/en/category/brass.html` — the known-good fixture
- `context/foundation/archive-recon.md` — measured defect inventory

## Architecture Insights

- **The gap that let both defects ship is verification, not skill.** The prior plan's success criteria were all `grep -c` assertions on a *single* representative file (`ak-47.html`), which passed while 100 pages were broken. Per-file spot checks must be replaced by whole-set assertions.
- **State lives in exactly one place** (`localStorage`), which makes precondition seeding and postcondition assertion trivial. Lean on this rather than on DOM scraping where possible.
- **Structural checks should encode invariants, not snapshots.** "No mangled tokens anywhere in `en/`" survives future page additions; "`ak-47.html` contains simulator.js" does not.

## Historical Context (from prior changes)

- `context/changes/simulator-skins-nav/plan.md` §Success Criteria — the automated verification was `grep -c` against one file per phase. This is the direct cause of the current state and the strongest argument for this change.
- `context/foundation/prd.md` §Success Criteria Guardrails — "a wrong spin or silent reveal is a failure state" and "every case must be openable" are whole-set claims, so verification must be whole-set too.

## Open Questions

1. **Can spin completion be asserted deterministically, or should the test assert post-spin DOM state plus balance delta instead?** Owner: builder. Non-blocking — the balance-delta assertion is sufficient to catch both known defects, so the harness is valuable even if animation assertion proves flaky.
2. **Should the browser test run against every one of the 101 pages, or a representative sample plus a structural guarantee?** Whole-set browser runs are slow; the structural tier may be able to carry the "every case" guarantee. A plan-level decision.
