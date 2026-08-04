---
date: 2026-08-04
researcher: Claude (Opus 5)
git_commit: 5354dc8
branch: main
repository: free-key-drop.github.io
topic: "Why all 87 CS:GO skin case pages fail to open, and what the correct fix shape is"
tags: [research, codebase, simulator, interception, endpoints, north-star]
status: complete
last_updated: 2026-08-04
last_updated_by: Claude (Opus 5)
---

# Research: CS:GO skin cases do not open (S-01)

## Research Question

All 87 CS:GO skin case pages show "Something went wrong" when opening. The pages are structurally patched correctly. What is the actual cause and what is the right shape of fix?

## Summary

**Confirmed root cause, reproduced in a browser.** `simulator.js` intercepts the open call by matching the literal path `/game/cases/open`. The skins pages declare a *different* endpoint — `https://key-drop.com/en/skins/open` — which does not match, so the request falls through to the real `fetch`, hits a dead domain, and rejects. The page's error handler renders the toast.

In-page probe on `en/skins/category/ak-47.html`:

```
endpoints.open : "https://key-drop.com/en/skins/open"
fetch patched  : true
probe result   : TypeError: Failed to fetch
```

The same probe on the working `en/category/brass.html` returned `status 200` and a correct weighted draw.

**The fix must not be a second hardcoded URL.** Three further findings below show that URL-literal matching is the defect class, not just this instance.

## Detailed Findings

### The endpoint set is small, closed, and machine-readable

Measured across all 101 `en/` case pages:

| Key       | Value                                              | Pages |
| --------- | -------------------------------------------------- | ----- |
| `open`    | `https://key-drop.com/en/game/cases/open`           | 14    |
| `open`    | `https://key-drop.com/en/skins/open`                | 87    |
| `balance` | `https://key-drop.com/en/balance` (+ relative `/balance`) | 101 |
| `sell`    | `https://key-drop.com/en/skins/Control/sell/{id}`   | 101   |
| `sellAll` | `https://key-drop.com/en/skins/Control/sell_all`    | 101   |

Every page **declares its own endpoints** in `window.__case.endpoints`. `simulator.js` already intercepts `__case` assignment via `Object.defineProperty` (line 113), so it has the endpoint table in hand *before* the bundle ever issues a request. Matching against the declared table is strictly more robust than matching hardcoded URL fragments, and it eliminates this whole defect class.

### A naive generalisation would break selling

`/en/skins/open` and `/en/skins/Control/sell/{id}` share the `/skins/` prefix. Any loosened pattern like `/\/skins\//` would swallow the sell calls into the open handler. The `open` match must be anchored (path ends in `/open`) or, preferably, taken from the declared endpoint value.

### Skins pages support multi-roll; game-key pages do not

`maxRollsLength` is `5` on skins pages and `1` on game-key pages — matching the 1/2/3/4/5 buttons visible in the UI. The open handler already loops `count` times and deducts per iteration (lines 153-158), so multi-roll deduction is handled. But see the next finding.

### Latent bug: `sell_all` always credits zero

Line 178 reads `window.__case._lastWon`, but **`_lastWon` is never assigned anywhere in the file** (verified: single occurrence). So "sell all" after an opening computes a total over an empty array and credits nothing. This is invisible today because openings fail on 87 pages, but it will surface the moment they work — most visibly on multi-roll skins openings, which are exactly this slice's scope. The open handler should record what it awarded.

### `XMLHttpRequest` is unpatched

Verified in-page: `xhrPatched: false`. Only `window.fetch` (line 133) and `$.ajaxPrefilter` (line 193) are covered. The `case` bundle appears to use `fetch` — brass.html works — but any code path using raw XHR would escape to the network exactly like D2 does. Patching XHR defensively closes the last hole rather than assuming full coverage.

### Balance interception has a self-exclusion quirk

Line 136 matches `/\/balance/` but excludes URLs containing `simulator`. Harmless today; worth preserving intent if the matching logic is rewritten.

## Code References

- `public/keydrop/simulator.js:144` — `if (/\/game\/cases\/open/.test(url))` — **the defect**
- `public/keydrop/simulator.js:133-135` — `window.fetch` override and URL extraction
- `public/keydrop/simulator.js:136-142` — balance handler, with the `simulator` self-exclusion
- `public/keydrop/simulator.js:145-162` — open handler: `count` loop, `weightedDraw`, per-roll `setBalance`
- `public/keydrop/simulator.js:165-175` — sell handler (matches correctly today)
- `public/keydrop/simulator.js:177-184` — sell_all handler reading the never-assigned `_lastWon`
- `public/keydrop/simulator.js:186-187` — fallthrough to real `fetch`; the path D2 takes
- `public/keydrop/simulator.js:112-128` — `__case` setter; where the endpoint table becomes available
- `public/keydrop/en/skins/category/ak-47.html` — representative fixture, `maxRollsLength: 5`
- `public/keydrop/en/category/brass.html` — known-good comparison

## Architecture Insights

- **Intercept by declared contract, not by URL literal.** Each page hands the simulator its own endpoint table. Deriving the match set from `__case.endpoints` at assignment time makes the interceptor correct for any page, including ones nobody has looked at, and turns "we forgot a URL" from a runtime failure into an impossibility.
- **This defect class is recurrent here.** The prior change fixed the *structural* half of the skins patch and left the *behavioural* half broken, because its success criteria were greps. `verification-harness` (F-02) is the paired mitigation, and it should assert that every distinct declared endpoint in `en/` is covered by the interceptor.
- **Failure is silent from the page's perspective.** The bundle's catch renders a generic toast; nothing reaches the console. Anyone debugging by console alone will see a clean log on a broken page — as observed.

## Historical Context (from prior changes)

- `context/changes/simulator-skins-nav/plan.md` — patched the 87 skins pages. Its "Implementation Approach" states *"no new JavaScript logic required (the existing simulator.js handles any price range)"*. That assumption is precisely what failed: price range was never the issue, the endpoint was.
- `context/foundation/archive-recon.md` §D2 — measured evidence and browser reproduction.

## Open Questions

1. **Do any bundle code paths issue open/sell over raw `XMLHttpRequest`?** Owner: builder. Non-blocking — patching XHR defensively covers it regardless of the answer.
2. **Should `_lastWon` be fixed in this change or split out?** It is in the same handler and would otherwise ship a visibly broken "sell all" the moment this slice succeeds. Recommend in-scope.
