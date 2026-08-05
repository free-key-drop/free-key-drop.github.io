# Keydrop Simulator

A **local, offline, single-user** free-play simulator built from a complete static mirror of key-drop.com. The real pages, the real spin animation, the real sounds, the real drop probabilities — driven by a virtual wallet in `localStorage`. Nothing ever contacts keydrop's servers or real money.

The archive already contains everything needed. The work is not to build a case opener — it is to make the one that's already there actually run.

## Rules that override everything else

1. **Only touch `public/keydrop/en/`.** Thirteen other locale folders (`pl`, `de`, `ru`, `fr`, `cs`, `hu`, `tr`, `it`, `es`, `pt`, `ro`, `fi`, `sv`, `cn`, `en_US`) hold ~1300 duplicate pages. They are intentionally unpatched. Any sweep, grep, or edit that is not scoped to `en/` will produce ~1300 false results or ~1300 unwanted edits.
2. **Never make a network request to `key-drop.com`, `key-drop.io`, or `cdn.key-drop.com`.** The CDN is verifiably dead and the product requirement is full offline operation. Dead references get intercepted or stubbed locally, never fetched.
3. **`npm run verify` is the gate, not `grep -c`.** A previous change was marked `implemented` while 100 of 101 case pages were broken, because its success criteria were greps against one representative file. If `verify` does not exercise it, it is not verified.
4. **Never edit a test to make it pass.** `context/changes/verification-harness/plan.md` Phase 3 holds acceptance specs for slices that have not been built yet. Correcting a selector or path is expected; changing an asserted number is not, and must be reported explicitly.
5. **This mirror is a replica of a live commercial site. Local-only, never deployed or published.**

## Layout

| Path | What it is |
| --- | --- |
| `public/keydrop/` | The mirror — 3268 files, 391 MB. Real HTML, CSS, bundles, 3 sounds. |
| `public/keydrop/simulator.js` | **The whole simulator.** Wallet + interception, ~200 lines. Almost all work lands here. |
| `public/keydrop/en/category/*.html` | 14 game-key case pages |
| `public/keydrop/en/skins/category/*.html` | 87 CS:GO skin case pages |
| `context/foundation/` | `prd.md`, `roadmap.md`, `archive-recon.md` (measured baseline) |
| `context/changes/<id>/plan.md` | One plan per roadmap slice — read this before implementing that slice |
| `app/`, `react-router.config.ts` | Unused React Router scaffold. `static-serve-baseline` (F-01) deletes it. |

## How it works

`simulator.js` patches the network layer client-side and answers the page's own API calls with synthetic JSON, so the shipped keydrop bundles run unmodified.

- Intercepts **`fetch` and `$.ajaxPrefilter`**. `XMLHttpRequest` is **not** patched — verified in-browser.
- Each case page declares its own `endpoints` object and an inline `var __case` drop table. 101 tables, 2635 items, each carrying an official `pfPercent` weight; every table sums to ~100%.
- `weightedDraw()` picks by `pfPercent` using `Math.random()`.
- Auth is bypassed, not simulated: `isLoggedIn: true` and `LOGIN = 1` are forced.

### Wallet

Two `localStorage` keys, and they are the entire persistent state today:

- `kd_balance` — **absent means `100`, not `0`.** "Reset to zero" therefore means *writing* `0`, never deleting the key.
- `kd_next_loser_id` — an incrementing counter; stateful across runs, so tests must clear it.

The rounding rule at `simulator.js:12-18` is load-bearing:

```js
var rounded = Math.round(val * 100) / 100;
if (rounded < 0) rounded = 0;
```

Round to 2dp, **then** clamp negatives to zero. Any second writer to `kd_balance` (the admin panel) must reproduce this exactly — the PRD forbids rounding drift at the seam. Note the clamp currently **masks overdraft**, which is why balance assertions use exact expected values and never a tolerance.

## Known defects the harness must keep catching

- **D1** — 13 game-key pages retain Cloudflare Rocket Loader mangling: `type="<hex>-text/javascript"`. At least 17 distinct hex tokens exist, so always match the generic pattern, never a token list. Owned by `gamekey-cases-open`.
- **D2** — 87 skins pages are structurally perfect and still fail: they declare `.../en/skins/open` but the interceptor matches only `/game/cases/open`. **No static check on the page finds this** — which is why the audit asserts a cross-file invariant instead (every declared endpoint must be matched by a pattern in `simulator.js`). Owned by `skins-cases-open`.

That asymmetry is the point: D1 is greppable, D2 is runtime-only. A single-tier harness catches one and misses the other.

## Workflow

Work is driven by `/10x-implement <change-id>` against `context/changes/<change-id>/plan.md`. Execution order and dependencies live in `context/foundation/roadmap.md`.

**Status in `change.md` is load-bearing, not bookkeeping.** The harness reads `status:` to decide whether a slice's acceptance specs are pending or blocking. A slice finished without flipping its status to `implemented` leaves its own gate permanently disarmed — the specs silently never run.

Before finishing any change:

- `npm run verify` passes (or fails only on defects owned by a *different*, unimplemented change)
- The plan's `## Progress` checkboxes are ticked with commit shas
- `change.md` `status:` is updated
- No edits landed outside `en/`

## Working with Claude — automation preferences

The user is not a developer and does not want to be pulled into developer-level checkpoints. These overrides apply project-wide, including inside `/10x-implement`, `/10x-archive`, and any other skill that would otherwise pause for the behaviors below:

- **Commit message approval**: never pause with `AskUserQuestion` to approve a proposed/recommended commit message. Always take the recommended option and commit directly.
- **Manual verification steps** ("click X and check the console for errors", "confirm no 404s", "verify the DOM updated"): perform these yourself using the Claude in Chrome browser tools — navigate, click, read the console/network, screenshot — instead of asking the user to do them. Check off the corresponding Progress items yourself once you've confirmed them this way; do not block on user confirmation for developer-style checks. This overrides `/10x-implement`'s default "pause for human confirmation" / "do not check off manual items until confirmed by the user" behavior for this project.
- **What still needs the user**: only client-facing judgment calls the user is equipped to make — "does opening this case feel right", "does the upgrader work the way you'd expect as a player." Frame these asks the way you would for someone testing the live site, not the codebase (no console, no selectors, no dev jargon).
- **Phase-to-phase context (decided 2026-08-05)**: `/10x-implement` should delegate each phase's implementation to a fresh subagent (Agent tool) rather than running every phase inline in one continuous conversation. Brief the subagent with the plan path, the phase number, and any heads-up context from earlier phases (it starts with no memory of them); it should run the phase itself — including the phase-end commit ritual (stage, commit, SHA write-back into plan.md Progress) — and report back what it did, the commit sha, and any plan deviations. The orchestrating conversation reads that report, spot-checks if warranted, and decides whether to continue to the next phase. This keeps each phase's context small without pulling the user into a manual `/clear`-and-resume step.

## Fidelity is a requirement, not a nice-to-have

The point of this project is that the simulator *feels* like keydrop — the spin, the sounds, the typography. That is easy to lose because nothing about it shows up in a state assertion.

Measured 2026-08-04: the two webfonts (Cairo, Catamaran) load from `fonts.gstatic.com` and have **no local copy**, so every page currently renders in a fallback typeface offline. `window.__url.images` still points at the dead live CDN on all 111 `en/` pages. `offline-asset-integrity` (F-03) fixes both; `verification-harness` Tier 4 keeps them fixed.

Never assert an animation with a fixed sleep — it passes on a broken animation given a long enough wait.

## Missing assets are permanent

Measured 2026-08-05: **198** of 1743 distinct skin icons and **152** of 158 game covers are absent, and the origin CDN is dead.

Two changes address this from opposite ends, and both are needed:

- `graceful-missing-art` (S-05) renders styled, rarity-coloured, named cards wherever art is missing. This is the permanent fallback.
- `image-recovery` (S-13) refetches what public sources still have, keyed on each item's `fullTitle` — the Steam market hash name for skins, the retail title for game keys.

**Never add a remote image URL as a runtime fallback.** S-13 fetches once, offline, into the mirror; the running simulator still makes zero network requests.
