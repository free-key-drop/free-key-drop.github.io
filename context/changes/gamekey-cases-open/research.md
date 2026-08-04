---
date: 2026-08-04
researcher: Claude (Opus 5)
git_commit: 5354dc8
branch: main
repository: free-key-drop.github.io
topic: "Why 13 of 14 game-key case pages never execute their scripts"
tags: [research, codebase, cloudflare, rocket-loader, html-patching]
status: complete
last_updated: 2026-08-04
last_updated_by: Claude (Opus 5)
---

# Research: Game-key cases do not open (S-02)

## Research Question

13 of the 14 game-key case pages are dead — no spinner, no reveal. What is missing on them that `brass.html` has?

## Summary

**Confirmed: the only missing patch is Cloudflare Rocket Loader de-mangling.** Every other patch is already correctly applied on all 13 pages.

Cloudflare's Rocket Loader rewrote every `<script>` tag to `type="<24-hex-token>-text/javascript"`. Browsers do not execute an unknown MIME type, so keydrop's own bundles — `case.bundle.js`, `loser.bundle.js`, TweenMax, jQuery — never run. The page renders as static HTML and the open button does nothing.

The earlier patch script hardcoded two tokens. **The token is per-scraped-page: at least 17 distinct values exist in `en/`.** `brass.html` was cleaned by an earlier proof-of-concept pass; the remaining 13 were processed with a token list that did not include their tokens.

This is a small, surgical change — one regex across 13 files.

## Detailed Findings

### Scope is exactly one transformation

Audit across all 13 affected pages confirms every other patch is present:

| Page (×13)      | `isLoggedIn: true` | `simulator.js` | `sounds: '/keydrop` | mangled scripts |
| --------------- | ------------------ | -------------- | ------------------- | --------------- |
| champion … wild | 1                  | 1              | 1                   | **29**          |

`brass.html` is identical except it has `0` mangled scripts. So the delta is fully characterised.

Also verified absent on these pages: no remaining `key-drop.com/web/KD/static/*.svg|jpg` CDN references — the icon/flag localisation already landed.

### The exact transformation

```diff
- <script src="../../web/KD/js/jquery-3.4.1.min.js" type="c4ce4406438b4840dc60fc53-text/javascript">
+ <script src="../../web/KD/js/jquery-3.4.1.min.js">
- <script type="c4ce4406438b4840dc60fc53-text/javascript">
+ <script>
```

### Tokens vary per page — never hardcode

Distinct tokens measured across `en/` (17 values, 27–30 occurrences each):

```
fac85324589c3f129bc75ae7  f7cef1e0f5153e1fc5788bfa  f15fe3206671d033de25cb57
eb687ae77f84d884cd7cee83  e80477067df11eaddcb72006  ca5c83b8064eca281199a67b
c4ce4406438b4840dc60fc53  8c4752293a01f5ad6e688e5a  7fae69343535554d1a28fb68
6c6b7403a4abe88012fa2c79  648c336cdd3aed7fb14f10e3  56423209702ce6791fe4b79a
0f29077129d89c56357962b3  0a70e88288a0a5830438262f  eb747e4485356680cef27f69
6f3b1891d9c81f26cf90ba2b  63ecf90b2d1ea7c16f8a6aab
```

The correct pattern is `type="[a-f0-9]+-text/javascript"` — the same generic form the prior change successfully used on the skins pages.

### One legitimate `type` attribute must survive

Each page contains exactly one genuine `<script type="text/javascript">`. The `[a-f0-9]+-` prefix requirement protects it; a looser pattern that strips any `type=` attribute would remove it too. Worth an explicit assertion.

### Two external scripts remain and will fail offline

- `<script src="https://ajax.cloudflare.com/cdn-cgi/scripts/.../rocket-loader.min.js" data-cf-settings="<token>-|49" defer>` — the loader itself, unmangled. Once tags are de-mangled it has nothing to do, but it still issues a failing external request.
- `<script defer src="../../beacon.min.js" data-cf-beacon='{...}'>` — local file, harmless.

Removing the rocket-loader tag is optional cleanup; it does not block execution either way.

## Code References

- `public/keydrop/en/category/hero.html` — representative broken page (29 mangled, token `c4ce4406…`)
- `public/keydrop/en/category/brass.html` — the clean reference; diff target
- `public/keydrop/en/category/{champion,clipper,gun,hero,patrol,rival,rustle,sakai,scrap,star,stock,swing,wild}.html` — the 13 files in scope
- `context/changes/simulator-skins-nav/plan.md` §"Critical Implementation Details" — where the generic regex was correctly specified for skins

## Architecture Insights

- **Hardcoding scrape artifacts is the recurring failure mode in this repo.** Twice now a patch has been written against tokens observed in a sample rather than against the pattern. The generic regex is not a nicety; it is the difference between a fix and a partial fix.
- **This failure is completely silent.** No console error, no network error — the scripts simply never run, so the page looks like a normal static render. Only interaction reveals it. Structural verification (F-02) catches this class trivially; human spot-checking does not, which is how it survived.
- **The change is idempotent and safe to re-run**, since the pattern only matches mangled attributes. Re-running against already-clean pages is a no-op.

## Historical Context (from prior changes)

- `context/changes/simulator-skins-nav/plan.md` — Phase 1 applied the generic regex to the 87 skins pages and explicitly noted *"Use a single regex `type="[a-f0-9]+-text/javascript"` to handle both without hardcoding tokens."* The insight was correct and was simply never applied back to the game-key pages patched in an earlier phase.
- `context/foundation/archive-recon.md` §D1 — measured token inventory and per-page counts.

## Open Questions

None. The scope, the transformation, and the affected file set are all fully determined.
