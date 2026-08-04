---
date: 2026-08-04
researcher: Claude (Opus 5)
git_commit: 5354dc8
branch: main
repository: free-key-drop.github.io
topic: "Why the balance renders in a floating box and why affordability is never enforced"
tags: [research, codebase, wallet, balance-ui, session, fr-005]
status: complete
last_updated: 2026-08-04
last_updated_by: Claude (Opus 5)
---

# Research: Wallet and session integrity (S-03)

## Research Question

The balance shows in a crude floating box overlapping the header, and a case can be opened with insufficient funds. What is actually wrong, and what does "render it in the real header" require?

## Summary

Two distinct problems, one of which is larger than it looks.

1. **FR-005 is simply unimplemented.** Nothing checks affordability. The open handler deducts unconditionally and `setBalance` clamps at zero, so a player with 5.20 can open a 19.75 case and land at 0.00.

2. **There is no real balance element to render into.** `simulator.js` targets `.saldo_punkty` and `window.updateBalanceNumbers` — **neither exists anywhere in `en/`**. The reason is upstream: the whole archive was scraped *logged out*, so keydrop's logged-in header UI was never captured in the HTML. The floating box is a fallback that fires because the primary path is dead.

So this slice cannot "restore" the header balance — it must **construct** it, styled to match the surrounding header.

## Detailed Findings

### The archive was scraped logged out

| Page                     | `isLoggedIn` | `var LOGIN` |
| ------------------------ | ------------ | ----------- |
| `pl/category/brass.html` (original) | `false` | `0` |
| `en/category/brass.html` (patched)  | `true`  | `1` |

Every original locale page carries the logged-out state; `en/` differs only because the patch flipped the flags. Flipping a flag does not conjure markup that the scraper never saw. Confirmed: `saldo_punkty` appears in exactly two files — `simulator.js` itself and keydrop's `web/KD/js/app.js` — and in **zero** page HTML.

`window.updateBalanceNumbers` is likewise never defined on `en/` pages, so `refreshBalanceUI`'s preferred path (line 28) is dead on arrival.

### What actually renders today

`swapHeaderToLoggedIn()` (lines 206-219) hides the login modal trigger and appends a `div#sim-balance-display` to `document.querySelector('header')` with inline flex styles and a gold `14px` sans-serif label. Because it is appended as the header's last child rather than placed within the header's layout grid, it lands below/over the nav — the overlap visible in the running page.

### The real header's structure

```html
<header class="sticky top-0 z-20 bg-repeat md:relative bg-navy-600"
        style="background-image: url(https://key-drop.com/web/KD/static/svgs/pattern.svg)">
  <div class="container flex h-20 md:h-24">
    <div class="flex items-center h-full"> … logo … </div>
```

Compiled Tailwind-style utilities with keydrop's palette (`bg-navy-600`) and a `container flex` row at `h-20 md:h-24`. A constructed balance element should join that flex row and reuse those classes so it inherits the real look at both breakpoints.

Note the header `background-image` still points at the live CDN and will fail — unrelated to this slice but visible in the same area.

### Affordability is unenforced

`simulator.js:151-158`:

```js
var price = parseFloat(caseData.price) || 0;
for (var k = 0; k < count; k++) {
  var won = weightedDraw(items);
  …
  setBalance(getBalance() - price);
}
```

No precondition check. Combined with `setBalance`'s clamp-to-zero (line 15), an unaffordable opening silently succeeds and the balance floors. For multi-roll skins pages (`maxRollsLength: 5`) the total cost is `price × count`, so the check must be against the full cost, not a single unit — and it must run *before* the loop, not per-iteration.

The PRD is explicit that this matters: FR-005 was kept must-have with the reasoning that *"enforcement makes the simulator feel real — that's the point."*

### What already works

- **FR-001 (Steam bypass)** is satisfied: flags patched, `window.LOGIN = 1` set on boot (line 227), login modal triggers hidden (lines 207-209).
- **FR-008 (persistence)** is satisfied by `localStorage`; verified in-browser, the balance survived navigation across pages. Needs regression coverage, not new code.

### Failure surface for the error toast

When an opening is refused, the page's own error handling renders a generic "Something went wrong" toast — the same one D2 produces. An affordability refusal should not reuse that path, or a legitimate refusal will be indistinguishable from a bug.

## Code References

- `public/keydrop/simulator.js:26-39` — `refreshBalanceUI()`; both primary selectors are dead in `en/`
- `public/keydrop/simulator.js:206-219` — `swapHeaderToLoggedIn()`; builds the floating `#sim-balance-display`
- `public/keydrop/simulator.js:151-158` — open handler; unconditional deduction, no affordability gate
- `public/keydrop/simulator.js:12-18` — `setBalance()`; clamp-at-zero that masks overdraft
- `public/keydrop/simulator.js:226-232` — boot sequence
- `public/keydrop/en/category/brass.html` — header markup and class vocabulary
- `public/keydrop/pl/category/brass.html` — unpatched original proving the logged-out scrape

## Architecture Insights

- **A patched flag is not a patched UI.** The `isLoggedIn: true` edit convinced the *data* that a session exists, but the logged-in DOM was never in the archive. Any future work assuming "the real site's element is in there somewhere" should check first — this is the second time an assumption about captured markup has proven false.
- **Clamping hid a missing rule.** `setBalance`'s zero-clamp is defensive and correct in isolation, but it silently converted "should have been refused" into "succeeded at a floor", which is exactly the phantom-deduction class the PRD guardrail names.
- **This slice depends on S-01 and S-02 for verification, not for code.** The files it edits exist now; what it needs from them is a working open flow on both page types to assert the gate against.

## Historical Context (from prior changes)

- `context/changes/simulator-skins-nav/plan.md` §"What We're NOT Doing" — deferred the balance top-up UI and accepted the shared 100 PLN balance, which is why the header treatment was never revisited.
- `context/foundation/prd.md` FR-005 Socrates note — records the explicit decision to keep enforcement despite the admin being able to top up at will.

## Open Questions

1. **How should a refused opening surface to the player** — disabled open button, inline message, or keydrop's own modal? Owner: builder. Non-blocking, but it should not reuse the generic error toast.
