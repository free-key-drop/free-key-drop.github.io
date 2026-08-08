---
date: 2026-08-08T00:00:00Z
researcher: Claude
git_commit: 32c770155c55e517b46c0c2665c21c29129d6499
branch: chore/mirror-move-and-context
repository: free-key-drop.github.io
topic: "Post-case-open 'upgrade this item' prompt doesn't work"
tags: [research, codebase, upgrader, case-opening, dead-link, win-modal]
status: complete
last_updated: 2026-08-08
last_updated_by: Claude
---

# Research: Post-case-open "upgrade this item" prompt doesn't work

**Date**: 2026-08-08
**Researcher**: Claude
**Git Commit**: 32c770155c55e517b46c0c2665c21c29129d6499
**Branch**: chore/mirror-move-and-context
**Repository**: free-key-drop.github.io

## Research Question

After opening a case, there's an "upgrader" option shown that doesn't work. Why, and what would it take to fix?

## Summary

There are **two distinct broken elements**, both invisible to `simulator.js`'s existing interception because both are plain anchor navigations, not `fetch`/XHR/`$.ajaxPrefilter` calls (simulator.js only patches those three surfaces):

1. **A generic "Upgrade all" button**, rendered by the shared case-opening bundle for any skin-type win, with a literal `href="/skins/Upgrader"` — a root-absolute clean URL that only ever resolved via key-drop.com's live server routing. This static mirror serves the real page at `en/skins/Upgrader.html`; the button's target 404s here regardless of host.
2. **A per-item "upgrade this item" link** (`.win-modal-upgrade-link`), present on all 87 CS:GO skins case pages (not the 14 game-key pages — upgrading only applies to skins), set via an inline jQuery call inside each page's own win-modal renderer: `$('.win-modal-upgrade-link').attr('href', \`${SITE_URL}/skins/Upgrader?item=${v.ID_base}\`)`. `SITE_URL` is hardcoded to the dead live host (`https://key-drop.com/en/`) and never rewritten locally on these pages — clicking this link is a real attempted navigation to key-drop.com, which CLAUDE.md rule 2 forbids ever reaching.

Good news: the real upgrader bundle **already supports** the `?item=<id>` pre-selection this second link promises — it's not aspirational, it's a working mechanism that just needs correct wiring, plus one type-coercion bug fixed on the simulator side for the match to actually succeed.

This is genuinely new scope — no prior change (`upgrader`, `skins-cases-open`, `gamekey-cases-open`) ever analyzed or mentioned either of these two elements.

## Detailed Findings

### The two broken elements

**Generic "Upgrade all" button** — rendered client-side by the shared case bundle (`public/keydrop/web/KD/jsm/case.889fc8cb8525e49ba5f7.bundle.js`, both `.bundle.js` and `.bundle-1.js` filenames are byte-identical, loaded by skins pages and game-key pages respectively), not present in any page's static HTML. Located at bundle offset ~134237-134780:

```js
F.type===Ce.skin?(0,c.tZ)("a",{href:"/skins/Upgrader",className:"...border-teal text-teal..."},
  (0,c.tZ)("svg",...,(0,c.tZ)("use",{xlinkHref:(0,Ne.iU)("upgrader")})),
  M.loser.upgradeAll
):null
```

Conditionally rendered only when the won item is a skin (`F.type===Ce.skin`), labeled via `M.loser.upgradeAll` — which resolves to the string `"Upgrade all"` embedded in every page's own translation object (e.g. `public/keydrop/en/category/brass.html:1270`). Plain anchor, no click handler, no item id carried at all — this is a generic "go to the upgrader" link, not per-item.

**Per-item win-modal link** — set via inline page script inside each of the 87 skins case pages' `renderSingleWinModal()` (e.g. `public/keydrop/en/skins/category/ak-47.html:2938`):

```js
$('.win-modal-upgrade-link').attr('href', `${SITE_URL}/skins/Upgrader?item=${v.ID_base}`)
```

`SITE_URL` is defined per-page (e.g. `ak-47.html:136`) as `"https://key-drop.com/en/"`, never localized. Confirmed present on 87 of 101 case pages (`grep -rl "win-modal-upgrade-link"`), exactly matching the 87 CS:GO skins pages — absent from the 14 game-key pages, consistent with the bundle's skin-only gating on the other button.

### Why simulator.js never catches either one

`simulator.js` intercepts exactly three surfaces: `window.fetch`, `XMLHttpRequest.open/send`, and `$.ajaxPrefilter`. A plain `<a>` followed by a real browser navigation is none of those. This is the click-through analogue of defect D2 (a real element whose failure mode no static grep of `simulator.js` would ever surface) — except D2 was an AJAX endpoint mismatch; this is a raw anchor navigation, a class of defect the project's existing audit and interception model has no coverage for at all.

### The pre-selection handoff already exists in the real bundle

`public/keydrop/web/KD/jsm/upgrader.305b88b30a0e10765408.bundle.js` (loaded by `en/skins/Upgrader.html:1636`) contains an XState entry action on its `browsing` state (offset ~38198, action itself at offset ~40895):

```js
selectSkinFromQueryString: (0,ae.f0)(function(e) {
  var t = e.skins.find(function(e) { return e.id === new URLSearchParams(document.location.search).get("item") });
  t && (e.selectedSkins[0] = t)
})
```

Entered once the user's skins load (`hasInitialData`), it reads `?item=` from the URL, finds the matching skin by `id` in the already-loaded inventory, pre-stakes it into `selectedSkins[0]`, then calls `resetQueryString` (`window.history.replaceState(...)`) to strip the param. **This is a fully working mechanism already shipped in the real bundle** — the working contract is simply: navigate to `Upgrader.html?item=<id>`, where `<id>` matches an entry already present in `window.__upgraderEndpoints.userSkins`'s response.

**The landmine**: the comparison is strict (`===`). `URLSearchParams.get()` always returns a string. `simulator.js`'s `handleUpgraderUserSkins()` (`simulator.js:1533`) currently emits `id: r.loser_id` — and `loser_id` is always a Number (from `nextLoserId()`'s `parseInt(...)` arithmetic, `simulator.js:44-48`). `Number === String` is always `false` in JS. So even a perfectly-formed `?item=1023` URL would silently pre-select nothing today — no error, no visible failure, just a quietly empty stake selector. Every other place in `simulator.js` that matches on `loser_id` already coerces both sides to `String(...)` first (`simulator.js:1613, 1622, 1642-1643, 1883, 1912-1913`) — `handleUpgraderUserSkins` emitting a bare Number is the one inconsistent spot.

### Scope confirmation — genuinely new

Full-text search of `context/changes/**/` and `context/archive/**/` found no prior mention of either element:
- `context/changes/upgrader/{research,plan}.md` documents `Upgrader.html`'s own four endpoints exhaustively but never discusses an entry point *from* the case-opening reveal screen.
- `context/changes/skins-cases-open/plan.md:47` explicitly scoped the upgrader *out*: "Not implementing the upgrader or skin-changer interactive features."
- `context/changes/gamekey-cases-open/{research,plan}.md` — same pattern, no mention.
- `context/foundation/prd.md:88` (FR-016) only documents selling a won item from the post-opening modal — no upgrade affordance mentioned.
- `context/archive/` is empty aside from its README.

## Code References

- `public/keydrop/web/KD/jsm/case.889fc8cb8525e49ba5f7.bundle.js:~134237-134780` — the generic "Upgrade all" button, `href="/skins/Upgrader"`, skin-type-gated
- `public/keydrop/en/skins/category/ak-47.html:2938` (representative of 87 pages) — the per-item win-modal link, `.win-modal-upgrade-link`, dead-host href
- `public/keydrop/en/skins/category/ak-47.html:136` (representative) — `SITE_URL = "https://key-drop.com/en/"`, never localized
- `public/keydrop/web/KD/jsm/upgrader.305b88b30a0e10765408.bundle.js:~38198,~40895` — `selectSkinFromQueryString` entry action, the working `?item=` pre-selection mechanism
- `public/keydrop/simulator.js:1529-1544` — `handleUpgraderUserSkins()`, `id: r.loser_id` (Number, needs `String(...)`)
- `public/keydrop/simulator.js:44-48` — `nextLoserId()`, confirms `loser_id` is always a Number
- `public/keydrop/simulator.js:1613,1622,1642-1643,1883,1912-1913` — every other `loser_id` comparison already coerces to `String(...)`, the established pattern
- `public/keydrop/simulator.js:1995-2013,2019-2074,2077-2092` — the three surfaces simulator.js actually intercepts (fetch, XHR, `$.ajaxPrefilter`) — confirms plain anchor navigation is structurally invisible to it
- `public/keydrop/en/skins/Upgrader.html:1397,1734` — the page's only two existing `URLSearchParams` reads (`?kyc`, `?code`), neither related to item pre-selection (that logic lives entirely in the bundle, not inline on the page)

## Architecture Insights

- This is a new class of defect for this project: every prior "dead link" fix (D1, D2, the Login_page.html mangling, the my-account-page nav repoint) either patched static markup or extended `simulator.js`'s AJAX interception. A plain anchor whose `href` triggers a real top-level navigation needs a third mechanism — a delegated click handler that intercepts the click, prevents default navigation, and redirects to the correct local URL — the same pattern already established for the daily-free-case's `wireLoserOpenButton()` (`simulator.js`, rewires `.js-loser-open-btn` clicks away from a dead `https://log-key.com/` href).
- The fix likely wants exactly one delegated click handler (matching both broken elements by a robust selector — e.g. any anchor whose href contains `/skins/Upgrader`, which catches both the root-relative and dead-host-prefixed variants uniformly) rather than patching 87+ individual pages' inline scripts or the compiled bundle itself.
- Carrying the `?item=<id>` param through correctly, plus the one-line `String(r.loser_id)` fix in `handleUpgraderUserSkins`, is what turns this from "a link that goes to the right page" into "a link that actually pre-stakes the item you just won" — matching what the button visually promises, not just making it non-broken.

## Historical Context (from prior changes)

- `context/changes/upgrader/plan.md` — the chance formula and endpoint contract for the standalone upgrader were fully recovered from the bundle; this research reuses that same "read the bundle, don't guess" methodology to recover the pre-selection contract.
- `context/changes/gamekey-cases-open/plan.md`, `context/changes/skins-cases-open/plan.md` — established the precedent that a dead link inside case-page markup/bundles gets fixed via a generic, non-hardcoded pattern (D1's hex-token regex), not a one-off patch — the click-handler approach here follows the same spirit for a different defect shape.
- `context/changes/daily-free-case/plan.md` (referenced via `simulator.js`'s `wireLoserOpenButton()` comments) — the precedent for rewiring a dead anchor's click behavior via a delegated document-level listener rather than editing the page's own markup.

## Related Research

- `context/changes/upgrader/research.md` — original recovery of the upgrader's endpoint contract and chance formula
- `context/changes/account-history-view/research.md` — most recent prior research pass, same methodology (read the real bundle before assuming behavior)

## Open Questions

Both resolved with the user 2026-08-08:

- **Pre-stake fix included**: yes — the `String(r.loser_id)` correction in `handleUpgraderUserSkins` ships alongside the navigation fix, so the pre-selected item actually lands staked, not just correctly routed.
- **Both broken elements in scope**: yes — the generic "Upgrade all" button and the per-item win-modal link are both fixed via one shared click-handler mechanism.
