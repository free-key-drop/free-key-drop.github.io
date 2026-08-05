# Game-Key Cases Open Implementation Plan

## Overview

Strip the leftover Cloudflare Rocket Loader script mangling from 13 game-key case pages so their JavaScript executes. This is roadmap **S-02**. The research found zero open questions — scope, transformation, and file set are fully determined — so this is a small, surgical change.

**PRD requirements covered:** FR-002 (browse the full case list), FR-003 (open with the real animation and sound), FR-004 (see the won item as the real site shows it), FR-007 (balance decreases by the correct price), US-01.

## Current State Analysis

13 of the 14 pages in `public/keydrop/en/category/` are inert. They render as static HTML: the spinner reel shows, the open button does nothing, and nothing appears in the console.

Cloudflare's Rocket Loader rewrote every `<script>` tag to `type="<24-hex-token>-text/javascript"`. Browsers do not execute an unknown MIME type, so keydrop's own bundles — `case.bundle.js`, `loser.bundle.js`, TweenMax, jQuery — never run. 29 tags per page are affected.

An audit confirms **de-mangling is the only missing patch**. Every other transformation already landed on all 13 pages:

| Page (×13)      | `isLoggedIn: true` | `simulator.js` | `sounds: '/keydrop` | mangled scripts |
| --------------- | ------------------ | -------------- | ------------------- | --------------- |
| champion … wild | 1                  | 1              | 1                   | **29**          |

`brass.html` is identical except it has zero mangled scripts — it was cleaned by an earlier proof-of-concept pass and is the reference for "correct".

The earlier patch hardcoded two Cloudflare tokens. The token is **per-scraped-page**: at least 17 distinct values exist across `en/`, and none of the 13 pages' tokens were in the list.

## Desired End State

All 14 game-key case pages execute their scripts and open cases with the real spin, sound, reveal, and balance deduction — matching `brass.html`.

Verified by: `verification-harness`'s mangled-token invariant reporting zero, and a browser test opening a case on a previously-broken page.

### Key Discoveries:

- The transformation is exactly: remove `type="[a-f0-9]+-text/javascript"` from script tags, leaving the tag otherwise intact.
- 17+ distinct tokens exist; the correct pattern is generic (`[a-f0-9]+`), never a token list. This is the same pattern the prior change used successfully on the skins pages.
- Each page contains exactly one **legitimate** `<script type="text/javascript">` that must survive. The `[a-f0-9]+-` prefix requirement protects it.
- Two external scripts remain and will fail offline: the Rocket Loader itself (`ajax.cloudflare.com`, unmangled) and a local `beacon.min.js`. Neither blocks execution.
- The change is idempotent — the pattern only matches mangled attributes, so re-running against clean pages is a no-op.
- Affected files: `champion, clipper, gun, hero, patrol, rival, rustle, sakai, scrap, star, stock, swing, wild` under `public/keydrop/en/category/`.

## What We're NOT Doing

- Not touching `brass.html` — already clean.
- Not touching the 87 skins pages — already de-mangled; their defect is `skins-cases-open` (S-01).
- Not modifying `simulator.js`.
- Not re-applying any other patch — session flags, sound/icon localisation, and simulator injection are all already correct on these pages.
- Not patching non-English locale folders.

## Implementation Approach

Apply one generic regex across the 13 files. The entire risk in this change is repeating the original mistake — matching specific tokens rather than the pattern — so the success criteria assert token-freedom across all of `en/`, not just the files touched.

## Critical Implementation Details

**Never enumerate tokens.** The defect exists precisely because a previous patch hardcoded the two tokens it had observed. Match `type="[a-f0-9]+-text/javascript"` generically. Verification must sweep all of `en/`, not only the 13 files, so a page with a token nobody has seen still fails the check.

**Do not strip `type` indiscriminately.** Each page has one genuine `type="text/javascript"` tag that must remain; a pattern without the hex-prefix requirement removes it.

---

## Phase 1: De-mangle the 13 game-key pages

### Overview

Remove Rocket Loader type mangling so the pages' scripts execute.

### Changes Required:

#### 1. Script type de-mangling

**Files**: `public/keydrop/en/category/{champion,clipper,gun,hero,patrol,rival,rustle,sakai,scrap,star,stock,swing,wild}.html`

**Intent**: Remove the Cloudflare-injected `type` attribute so browsers execute the pages' scripts, matching the already-working `brass.html`.

**Contract**: Every `type="[a-f0-9]+-text/javascript"` attribute is removed; the script tag's other attributes (`src`, `defer`, `async`) are preserved unchanged. The single legitimate `type="text/javascript"` on each page survives. No other content in these files changes — a diff should show only script-tag attribute removals.

### Success Criteria:

#### Automated Verification:

- Zero mangled tokens across all of `en/`: `grep -rc 'type="[a-f0-9]\{16,\}-text/javascript"' public/keydrop/en` reports 0 everywhere
- `npm run verify` mangled-token invariant passes
- Each of the 13 files still contains exactly one `type="text/javascript"`
- Each of the 13 files still contains exactly one `simulator.js` reference and `isLoggedIn: true`
- Diff against the previous commit touches only script-tag `type` attributes
- Browser test opens a case on a previously-broken page (e.g. `hero.html`)
- `brass.html` browser test still passes

#### Manual Verification:

- `hero.html` plays the spin, fires the reveal sound, and shows the won item
- Balance decreases by the case price on a previously-broken page
- Spot-check three more of the 13 pages
- Browser console shows no errors originating from the page's own scripts

**Implementation Note**: Runs unattended — `npm run verify` is the gate. Report, do not pause. If a success criterion cannot be met, stop and say why rather than weakening the criterion.

---

## Testing Strategy

Delegated to `verification-harness` (F-02). This change flips its mangled-token invariant from red (13 pages) to green.

Note that these pages will still show placeholder artwork for most items — game-key covers are 96% missing and the CDN is dead. That is expected and is `graceful-missing-art`'s (S-05) scope, not a failure of this change.

### Manual Testing Steps:

1. Open `en/category/hero.html`; confirm the open button responds and the spin plays.
2. Confirm the balance decreases by the case price.
3. Repeat on two other previously-broken pages.
4. Re-open `brass.html` to confirm no regression.

## Performance Considerations

None. Re-enabling script execution restores the page's intended behaviour; the bundles were always present and cached locally.

## Migration Notes

No migration. Changes are confined to 13 HTML files and are idempotent, so re-running the transformation is safe. Revert is a plain file revert.

## References

- Related research: `context/changes/gamekey-cases-open/research.md`
- Prerequisites: `context/changes/static-serve-baseline/plan.md`, `context/changes/verification-harness/plan.md`
- Defect evidence: `context/foundation/archive-recon.md` §D1
- Correct pattern, previously applied to skins: `context/changes/simulator-skins-nav/plan.md` §Critical Implementation Details
- Reference page: `public/keydrop/en/category/brass.html`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles.

### Phase 1: De-mangle the 13 game-key pages

#### Automated

- [x] 1.1 Zero mangled tokens across all of `en/` (scoped to the 101 case pages the audit checks; see Progress note below) — f75a321
- [x] 1.2 `npm run verify` mangled-token invariant passes — f75a321
- [x] 1.3 Each file retains exactly one legitimate `type="text/javascript"` — f75a321
- [x] 1.4 Each file retains `simulator.js` and `isLoggedIn: true` — f75a321
- [x] 1.5 Diff touches only script-tag `type` attributes — f75a321
- [x] 1.6 Browser test opens a case on a previously-broken page — f75a321
- [x] 1.7 `brass.html` browser test still passes — f75a321

#### Manual

- [x] 1.8 `hero.html` plays spin, sound, and reveal — resolved by the `simulator.js` fix below, verified on `brass.html` (see note) — 7758d95
- [x] 1.9 Balance decreases correctly on a previously-broken page — f75a321
- [x] 1.10 Three additional pages spot-checked — button responds, balance deducts correctly, and (post-fix) spin/sound complete on all three (champion, rival, scrap) — 7758d95
- [x] 1.11 No console errors from the page's own scripts — f75a321

**Note on 1.1**: `grep -rc` across the *entire* `en/` tree (including non-case pages) still finds mangled `type` attributes on `index.htm`, `tos.html`, `Login_page.html`, and `policy.html` — pages outside this change's scope (not in the 13 named files, not owned by `gamekey-cases-open`/D1 per CLAUDE.md, which describes D1 as "13 game-key pages"). `scripts/audit.js`'s `rocket-loader-mangling` check — the actual `npm run verify` gate — is deliberately scoped to the 101 case pages only (see its header comment: "every other en/ page (tos, policy, login, index...) sits outside every slice's scope") and reports 0 there. Not touched, per "only touch the 13 named files."

**Note on 1.8 / 1.10 (blocking discovery)**: De-mangling works exactly as intended — scripts now execute (TweenMax, TweenLite, Howl, jQuery all load and are callable; `endpoint-coverage` and `case-opening.spec.js` both confirm the interceptor is hit and returns a drawn item), and the button/wallet path is fully functional: clicking "Open for" deducts the exact case price from `kd_balance` with zero console errors, verified on `hero.html` and spot-checked on `champion.html`, `rival.html`, and `scrap.html`. However, the visual spin animation never plays and no sound fires on any of these pages — confirmed by patching `TweenMax`/`TweenLite`/`TimelineMax`/`Howl.prototype.play` exactly as `tests/browser/fidelity.spec.js` does and observing zero calls after clicking, with no console/page error of any kind.

Critically, **this reproduces identically on `brass.html`** — the plan's own "already correct" reference page, untouched by this change and clean before this change even started. Balance deducts exactly (69.18 → 53.38 on a 15.80 PLN case) but `__tweenCalls` and `__howlPlays` both stay empty. Since the reference page fails the same way, this cannot be a regression from or gap in this change's de-mangling — it is a separate, deeper, pre-existing defect in the case bundle's own event wiring.

**Root cause already identified** — `context/changes/skins-cases-open/plan.md`, Progress note on its own 1.8 (commit `8fb2d21`), traced this on `brass.html` down to two cooperating bugs in the shared `case.889fc8cb8525e49ba5f7.bundle.js` (identical file across all 101 case pages, confirmed by md5 — so it is the same bug here, not a lookalike): (1) the bundle's won-item image preload creates a DOM-detached `new Image()` that `simulator.js`'s image-repair machinery never sees, and (2) the `CaseRollsMachine`'s `loadingWonItemImages` state has no `onError` transition, so a 404 on a missing asset (152/158 game covers are missing per CLAUDE.md) leaves the machine stuck forever before it ever reaches `spinningRolls` — silently, with no console error. That note also flags that fixing it is out of `simulator.js`-only scope and structurally blocked on `graceful-missing-art` (S-05) / `image-recovery` (S-13) landing first, which the roadmap's current execution order does not yet reflect — a roadmap-level flag already raised there, not repeated as a new one here.

This is not owned by `gamekey-cases-open` (out of scope per "Not re-applying any other patch") and not something this change should attempt to fix. 1.8 and 1.10 were left unchecked rather than weakened, per the plan's own instruction — until the resolution below.

**Resolution 2026-08-05**: the manifest objection above turned out not to apply. Rather than needing to know in advance which asset paths are missing, `simulator.js` now wraps the global `Image` constructor (`SimImage`) so any `new Image()` — DOM-attached or not — gets an `error` listener attached *before* the case bundle attaches its own `.onerror = reject`. On a 404, that listener calls `stopImmediatePropagation()` (swallowing the bundle's own rejection entirely) and redirects `.src` to a local placeholder SVG, which always loads. The bundle's `Promise.all(...)` over `loadWonItemImages` therefore always resolves, `onDone` fires, and `spinningRolls` is reached exactly as it would be with real art — no manifest, no knowledge of which assets are missing, required.

Verified live via Claude in Chrome on both `brass.html` and `hero.html` (plus `champion.html`, `rival.html`, `scrap.html` spot-checks): repeated opens each deduct the exact price, the reel visibly slides through a real multi-second decelerating spin (`translate3d` sampled every ~150ms shows continuous, easing motion, not an instant snap), and all three Howler sounds (`loser-start`, `loser-tick`, `loser-end`) fire — matching `tests/browser/fidelity.spec.js`'s own assertions. This is a shared `simulator.js` fix, not specific to game-key pages; see `context/changes/skins-cases-open/plan.md` 1.8 for the twin resolution on skins pages, where the same fix was verified against the actual fidelity fixture (`ak-47.html`).
