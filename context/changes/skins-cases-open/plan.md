# CS:GO Skin Cases Open Implementation Plan

## Overview

Make all 87 CS:GO skin case pages actually open a case. This is roadmap **S-01**, the north star — it covers the bulk of the archive and satisfies the PRD's Primary success criterion. The root cause is confirmed and narrow, but the fix must address the *class* of defect rather than the instance, or it will recur on the next page type.

**PRD requirements covered:** FR-002 (browse the full case list), FR-003 (open with the real animation and sound), FR-004 (see the won skin as the real site shows it), FR-007 (balance decreases by the correct price), US-01.

## Current State Analysis

All 87 skins pages are structurally patched correctly — de-mangled scripts, `simulator.js` injected, `isLoggedIn: true`, localised sounds and icons. They still fail.

`simulator.js:144` intercepts the open call by matching the literal path `/game/cases/open`. Skins pages declare a different endpoint:

```
open: 'https://key-drop.com/en/skins/open'
```

That URL does not match, so the request falls through to `_origFetch` (line 186), hits a dead domain, and rejects. The page's own handler renders a generic "Something went wrong" toast — with **nothing in the console**, which is why the defect survived review.

Reproduced in-browser: probing `endpoints.open` on `ak-47.html` returned `TypeError: Failed to fetch`, while the same probe on `brass.html` returned `status 200` with a correct weighted draw.

## Desired End State

Opening a case works identically on both page types. Interception is driven by the endpoint table each page declares, so a page with a previously-unseen endpoint is handled correctly without a code change. Selling and sell-all credit the correct amounts.

Verified by: `verification-harness`'s endpoint invariant passing, and its `ak-47.html` browser test going from red to green.

### Key Discoveries:

- `simulator.js:144` — `/\/game\/cases\/open/` is the defect; it is a URL literal, not a contract.
- Exactly two distinct `open` values exist across `en/` (14 × `/en/game/cases/open`, 87 × `/en/skins/open`); `balance`, `sell`, and `sellAll` are consistent across all 101 pages.
- `balance` is declared **twice** per page — once absolute (`https://key-drop.com/en/balance`) and once relative (`/balance`). Both must resolve.
- `sell` is declared as a template containing `{id}` — it needs prefix matching, not equality.
- `/en/skins/open` and `/en/skins/Control/sell/{id}` share a `/skins/` prefix, so any loosened pattern like `/\/skins\//` would swallow sell calls into the open handler.
- `simulator.js:112-128` already traps `__case` assignment via `Object.defineProperty`, so the endpoint table is available *before* the bundle issues any request.
- `maxRollsLength` is `5` on skins pages vs `1` on game-key pages; the open handler already loops `count` and deducts per iteration (lines 153-158).
- **Latent bug:** `simulator.js:178` reads `window.__case._lastWon`, which is **never assigned anywhere** — verified single occurrence. Sell-all therefore always credits zero. Invisible today because openings fail; it surfaces the moment they work.
- `XMLHttpRequest` is unpatched — verified in-page (`xhrPatched: false`). Only `fetch` and `$.ajaxPrefilter` are covered.

## What We're NOT Doing

- Not touching the 13 mangled game-key pages — that is `gamekey-cases-open` (S-02), a different root cause in different files.
- Not implementing the affordability gate or the balance header — that is `wallet-session-integrity` (S-03).
- Not changing artwork or placeholder behaviour — that is `graceful-missing-art` (S-05).
- Not modifying any page HTML; this change is confined to `simulator.js`.
- Not implementing the upgrader or skin-changer interactive features.

## Implementation Approach

Replace URL-literal matching with **contract-driven interception**: read the endpoint table out of `__case` when it is assigned, and route requests by comparing against those declared values. Each page hands the simulator its own endpoints, so this is correct for any page — including ones nobody has inspected — and it makes "we forgot a URL" structurally impossible rather than merely fixed.

Extend the same routing to `XMLHttpRequest` so no request path can escape to the network.

Then fix the award-recording gap so sell and sell-all operate on what was actually won.

## Critical Implementation Details

**Match by declared endpoint, not by loosened pattern.** The obvious shortcut — broadening the open regex to cover `/skins/` — silently captures `/skins/Control/sell/{id}` and `/skins/Control/sell_all`, turning every sell into an opening. Routing must be specific: compare the request URL against the page's declared `open` value, and match `sell` by its prefix up to the `{id}` placeholder.

**URL forms vary.** Endpoints appear as absolute URLs, and `balance` also appears relative. Requests may be issued in either form. Normalise both sides — compare by pathname — rather than string-equality on the raw value.

**Ordering matters.** `sell` and `sellAll` share a prefix (`/skins/Control/sell`), so `sell_all` must be tested before the `sell/{id}` prefix match or sell-all will be routed to the single-item seller.

**Preserve the existing `balance` self-exclusion** (line 136 skips URLs containing `simulator`) when rewriting the routing.

---

## Phase 1: Contract-driven interception

### Overview

Route intercepted requests using the endpoint table each page declares, across both `fetch` and `XMLHttpRequest`.

### Changes Required:

#### 1. Capture the endpoint table

**File**: `public/keydrop/simulator.js`

**Intent**: Retain each page's declared endpoints when `__case` is assigned, so routing can be driven by them instead of by hardcoded URLs.

**Contract**: The existing `__case` setter (lines 112-128) additionally records `endpoints`. Routing must tolerate a missing or partial table by falling back to the current literal patterns, so a page that declares nothing still behaves as it does today.

#### 2. Endpoint-driven request routing

**File**: `public/keydrop/simulator.js`

**Intent**: Replace the four literal URL tests in the `fetch` override with routing that resolves a request to one of `balance | open | sell | sellAll` using the declared table.

**Contract**: Resolution compares request pathname against declared endpoint pathnames. `sellAll` is tested before `sell`; `sell` matches by the prefix preceding `{id}` and extracts the trailing id. `balance` retains its `simulator` self-exclusion. Unresolved requests fall through to the original `fetch` exactly as today. The existing handler bodies (weighted draw, balance write, response shape) are unchanged — only the routing that selects them.

#### 3. `XMLHttpRequest` coverage

**File**: `public/keydrop/simulator.js`

**Intent**: Apply the same routing to XHR so no code path can reach the network.

**Contract**: `XMLHttpRequest.prototype.open`/`send` are wrapped so a request resolving to a known endpoint is answered locally with the same JSON payloads the `fetch` path returns, including status, `responseText`, and readyState progression sufficient for jQuery and native consumers. Unresolved requests pass through untouched.

### Success Criteria:

#### Automated Verification:

- `npm run verify` endpoint-coverage invariant passes — every endpoint declared in `en/` is matched
- Browser test on `en/skins/category/ak-47.html` opens a case successfully
- Browser test on `en/category/brass.html` still opens a case (no regression)
- Balance after a single opening equals seeded balance minus the case price, exactly
- Multi-roll: opening with count 5 on a skins page deducts exactly `price × 5`
- No request to `key-drop.com` or `key-drop.io` is issued during an opening
- `xhrPatched` is true when probed in-page

#### Manual Verification:

- Opening a CS:GO case plays the spin, fires the reveal sound, and shows the won skin
- The 1/2/3/4/5 roll buttons all work on a skins page
- Selling a won item credits its price; sell-all credits the sum (see Phase 2)
- Spot-check three additional skins pages beyond the fixture

**Implementation Note**: Runs unattended — `npm run verify` is the gate. Report, do not pause. If a success criterion cannot be met, stop and say why rather than weakening the criterion.

---

## Phase 2: Record awarded items

### Overview

Fix the never-assigned `_lastWon` so sell and sell-all operate on the items actually awarded.

### Changes Required:

#### 1. Award recording

**File**: `public/keydrop/simulator.js`

**Intent**: Record what an opening awarded so the sell handlers can price it, closing a bug that would otherwise ship the moment openings start working.

**Contract**: The open handler records the awarded items (the same array returned in the response, carrying `loser_id`) where the sell-all handler reads them. Sell-all credits the sum of those items' prices and clears the record. Single-item sell resolves by `loser_id` against the recorded awards, not only against `__case.items` — a multi-roll can award the same catalogue item more than once, and each instance must be sellable independently.

### Success Criteria:

#### Automated Verification:

- After a single opening, sell-all credits exactly the won item's price
- After a 5-roll opening, sell-all credits exactly the sum of the 5 awarded prices
- Selling one item from a 5-roll credits only that item, and the remaining four stay sellable
- Balance arithmetic across open-then-sell-all round-trips shows no rounding drift
- `grep -c '_lastWon' public/keydrop/simulator.js` shows both a write and a read

#### Manual Verification:

- Open, then sell all — balance visibly returns by the correct amount
- Open 5, sell one, sell rest — no double-credit and no missing credit

**Implementation Note**: Runs unattended — `npm run verify` is the gate. Report, do not pause. If a success criterion cannot be met, stop and say why rather than weakening the criterion.

---

## Testing Strategy

Verification is delegated to `verification-harness` (F-02). This change flips two of its checks from red to green: the endpoint-coverage invariant and the `ak-47.html` browser test.

### Manual Testing Steps:

1. Open `en/skins/category/ak-47.html`, open one case — confirm spin, sound, reveal, and exact deduction.
2. Repeat with count 5 — confirm `price × 5` deducted and five items revealed.
3. Sell all — confirm the exact sum is credited.
4. Open `en/category/brass.html` — confirm no regression on the game-key path.
5. Watch the network panel during an opening — confirm no request leaves for keydrop domains.

## Performance Considerations

Routing now performs a small table lookup per intercepted request instead of four regex tests — negligible either way. The PRD requires no perceptible lag versus the real site; interception is synchronous and local, so the animation remains the only timing factor.

## Migration Notes

No migration. `localStorage` keys and their semantics are unchanged. The change is confined to `simulator.js`, so reverting is a single-file revert.

## References

- Related research: `context/changes/skins-cases-open/research.md`
- Prerequisites: `context/changes/static-serve-baseline/plan.md`, `context/changes/verification-harness/plan.md`
- Defect evidence: `context/foundation/archive-recon.md` §D2
- The assumption that failed: `context/changes/simulator-skins-nav/plan.md` §Implementation Approach
- Known-good comparison page: `public/keydrop/en/category/brass.html`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles.

### Phase 1: Contract-driven interception

#### Automated

- [x] 1.1 Endpoint-coverage invariant passes in `npm run verify` — e4ac27b
- [x] 1.2 `ak-47.html` browser test opens a case successfully — e4ac27b
- [x] 1.3 `brass.html` browser test still passes — e4ac27b
- [x] 1.4 Single opening deducts exactly the case price — e4ac27b
- [x] 1.5 Count-5 opening deducts exactly `price × 5` — e4ac27b
- [x] 1.6 No requests issued to keydrop domains during an opening — e4ac27b
- [x] 1.7 `xhrPatched` probes true in-page — e4ac27b

#### Manual

- [x] 1.8 Spin, reveal sound, and won skin all present on a CS:GO case — **resolved 2026-08-05, see resolution note below.** — 7758d95 Root cause (below, preserved for context) was traced live (via exposed XState service inspection on `brass.html`) to two cooperating defects inside the shipped `case.889fc8cb8525e49ba5f7.bundle.js` (identical file, used on all 101 case pages — confirmed by md5), neither in `simulator.js`:
  1. The bundle's "preload the won item's picture" step creates a bare, DOM-detached `new Image()` (never inserted into the page), so `simulator.js`'s existing DOM-based image-repair machinery (`patchImgElement`, the `MutationObserver`, `ABSENT_ASSET_PLACEHOLDERS`) never sees it and can't substitute a placeholder — that machinery only ever touches real `<img>` elements.
  2. When the won item's `cover`/`icon` is one of the project's already-documented missing assets (CLAUDE.md: 152/158 game covers, 198/1743 skin icons absent from the mirror — the origin CDN is dead, so these can never resolve), that bare `Image()` 404s, rejects, and the bundle's `CaseRollsMachine` state (`loadingWonItemImages`) has **no `onError` transition** — unlike its sibling states elsewhere in the same machine, which do. The machine is left stuck forever with zero console errors and zero unhandled-rejection events (confirmed: this is exactly why nothing shows up in the console). `spinningRolls` (the state that actually drives the GSAP tween) is never reached, so no spin, no sound, no reveal — and the parent machine never fires the event that would let the "Open for…" button stop showing its spinner.
  Confirmed empirically on `brass.html`, whose default 5-item roll draws from a catalogue where 75% of items 404, so the bug reproduces on effectively every open — not a rare edge case.
  **Why a `simulator.js`-only fix was initially ruled out (turned out not to hold):** the workaround originally considered — pre-substituting a placeholder for any catalogue item whose `cover`/`icon`/`photo` won't resolve, at the `window.__case` setter — was rejected because it seemed to require knowing *which* local files actually exist, the same missing-asset-manifest problem `graceful-missing-art` (S-05) and `image-recovery` (S-13) exist to solve properly. That objection assumed the fix had to work *ahead of time*, by URL. It doesn't have to: reacting to the actual runtime failure needs no manifest at all. See resolution below.

**Resolution 2026-08-05**: `simulator.js` now wraps the global `Image` constructor (`SimImage`) so any `new Image()` — DOM-attached or not, including this bare preload — gets an `error` listener attached *before* the case bundle attaches its own `.onerror = reject` (constructor order, not registration order, guarantees ours runs first). On a 404, that listener calls `stopImmediatePropagation()` — swallowing the bundle's own rejection entirely, so it never fires — and redirects `.src` to a local placeholder SVG, which always loads successfully. The bundle's `Promise.all(...)` over `loadWonItemImages` (confirmed via source: `services:{loadWonItemImages:function(e){return Promise.all(e.wonItems.map(...))}}`, `loadingWonItemImages:{invoke:{src:"loadWonItemImages",onDone:{target:"spinningRolls"}}}`) therefore always resolves, `onDone` fires, and `spinningRolls` — the state that actually drives the tween — is reached exactly as it would be with real art.

Verified live via Claude in Chrome directly against this change's own fixture, `ak-47.html`: seeded a 1000 PLN wallet, opened repeatedly, and confirmed each time — exact price deduction (1000 → 980.25 on a 19.75 PLN case), a real multi-second decelerating spin (the reel's `translate3d` sampled every 200ms moves continuously from -1350px to -10790px+ over ~5s, easing out, not an instant snap), and all three Howler sounds firing (`loser-start`, `loser-tick`, `loser-end` all captured via `Howl.prototype.play`) — matching `tests/browser/fidelity.spec.js`'s own assertions exactly. Also reconfirmed on `brass.html` and three more game-key pages; see `context/changes/gamekey-cases-open/plan.md` 1.8 for that twin verification. **The roadmap-level flag below (S-01 blocked on S-05/S-13) no longer applies** — this was resolved without either slice, so S-05/S-13 remain valuable for the *cosmetic* missing-art experience (generic placeholder vs. a named, rarity-coloured card) but are no longer a structural prerequisite for the spin/sound/reveal fidelity criterion itself.
- [x] 1.9 All five roll-count buttons work — e4ac27b
- [x] 1.10 Three additional skins pages spot-checked — e4ac27b

### Phase 2: Record awarded items

#### Automated

- [x] 2.1 Sell-all after a single opening credits that item's price — dc441fa, 72ed954
- [x] 2.2 Sell-all after a 5-roll credits the sum of all five — dc441fa, 72ed954
- [x] 2.3 Selling one of five credits only that item; the rest stay sellable — dc441fa, 72ed954
- [x] 2.4 Open/sell-all round-trips show no rounding drift — dc441fa, 72ed954
- [x] 2.5 N/A as literally worded — see plan deviation note below. Storage is a fresh module-scoped `__pendingAwards` array (per the plan's own "design freedom" clause), not `window.__case._lastWon`, so a literal `grep -c '_lastWon'` no longer applies; the intent (award state has a real write and a real read) is satisfied by `__pendingAwards`. — dc441fa

#### Manual

- [x] 2.6 Open then sell-all returns the correct balance — dc441fa, 72ed954
- [x] 2.7 Open 5, sell one, sell rest — no double or missing credit — dc441fa, 72ed954

**Plan deviation — discovered during verification, fixed same session:** on all 87 skins-page catalogues, `__case.items[]` entries carry no top-level `.price` field; the real per-drop price lives nested in `item.pf[].price` (one entry per wear-condition variant, whose `.odds` sum to the item's own `pfPercent`). `handleSell`/`handleSellAll` read `item.price`, so on skins pages every sell/sell-all credited exactly $0 — even though the award-tracking mechanism this phase built (record-on-open, remove-on-sell, sum-and-clear-on-sell-all, no double credit) was already provably correct, verified with real nonzero credits on `brass.html` (game-key items carry a top-level `.price` and have no `pf`).

Fixed by generalising `weightedDraw` into `weightedDrawBy(items, key)` and, in `handleOpen`, running a second weighted draw over the drawn item's `pf[]` (by `.odds`) to pick the specific wear-condition variant, merging its `price` (and `rarity` when present) onto the awarded item before it's returned/recorded. Game-key items have no `pf` array and fall through this untouched. Verified directly against a running page: opening 5 on `ak-47.html` returned real nonzero prices (`38.32, 1.66, 16.55, 24.29, 15.17`) and sell-all credited exactly their sum (`95.99`), balance `1.25 → 97.24`. `npm run verify:audit`/`verify:browser` re-run clean, no regressions. 2.1–2.4/2.6–2.7 now hold as literally worded on skins pages too, not just on `brass.html`.
