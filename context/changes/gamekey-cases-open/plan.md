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

- [ ] 1.1 Zero mangled tokens across all of `en/`
- [ ] 1.2 `npm run verify` mangled-token invariant passes
- [ ] 1.3 Each file retains exactly one legitimate `type="text/javascript"`
- [ ] 1.4 Each file retains `simulator.js` and `isLoggedIn: true`
- [ ] 1.5 Diff touches only script-tag `type` attributes
- [ ] 1.6 Browser test opens a case on a previously-broken page
- [ ] 1.7 `brass.html` browser test still passes

#### Manual

- [ ] 1.8 `hero.html` plays spin, sound, and reveal
- [ ] 1.9 Balance decreases correctly on a previously-broken page
- [ ] 1.10 Three additional pages spot-checked
- [ ] 1.11 No console errors from the page's own scripts
