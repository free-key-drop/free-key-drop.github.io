# Game-Key Cases Open — Plan Brief

> Full plan: `context/changes/gamekey-cases-open/plan.md`
> Research: `context/changes/gamekey-cases-open/research.md`

## What & Why

13 of the 14 game-key case pages are completely inert — the open button does nothing and the console is clean. Cloudflare's Rocket Loader rewrote every script tag to an unknown MIME type, so keydrop's own bundles never execute. Removing that attribute brings the pages back.

## Starting Point

Each affected page carries 29 mangled `<script type="<hex>-text/javascript">` tags. An audit confirms **every other patch already landed** on all 13 — session flags, sound and icon localisation, `simulator.js` injection are all correct. `brass.html` is identical but clean, and works today. The earlier patch hardcoded two Cloudflare tokens; the token is per-page and at least 17 distinct values exist.

## Desired End State

All 14 game-key pages execute their scripts and open cases with the real spin, sound, reveal, and balance deduction — behaving exactly like `brass.html`.

## Key Decisions Made

| Decision            | Choice                                        | Why (1 sentence)                                                                    | Source   |
| ------------------- | ---------------------------------------------- | -------------------------------------------------------------------------------------- | -------- |
| Match pattern       | Generic `[a-f0-9]+`, never a token list         | Hardcoding observed tokens is the exact mistake that produced this defect.            | Research |
| Verification scope  | Sweep all of `en/`, not just the 13 files       | A page with an unseen token must still fail the check.                                | Plan     |
| `type` stripping    | Only hex-prefixed attributes                    | Each page has one legitimate `type="text/javascript"` that must survive.               | Research |
| Scope               | HTML only; `simulator.js` untouched              | This defect is purely the mangling — everything else on these pages is already correct. | Research |

## Scope

**In scope:**
- Removing `type="[a-f0-9]+-text/javascript"` from 13 files in `public/keydrop/en/category/`

**Out of scope:**
- `brass.html` (already clean) and the 87 skins pages (already de-mangled)
- Any `simulator.js` change — the skins defect is `skins-cases-open`
- Re-applying other patches; non-English locales
- Missing artwork on these pages (96% of game-key covers are absent — that's `graceful-missing-art`)

## Architecture / Approach

One generic regex across 13 HTML files, removing only the injected `type` attribute and preserving `src`, `defer`, and `async`. The transformation is idempotent, so re-running against already-clean pages is a no-op.

## Phases at a Glance

| Phase                             | What it delivers                          | Key risk                                                       |
| --------------------------------- | ------------------------------------------ | ---------------------------------------------------------------- |
| 1. De-mangle the 13 pages          | All 14 game-key cases open end-to-end      | Repeating the original mistake by matching tokens instead of the pattern |

**Prerequisites:** `static-serve-baseline` (F-01) and `verification-harness` (F-02).
**Estimated effort:** Small — a single mechanical pass. This is the cheapest slice on the roadmap.

## Open Risks & Assumptions

- The research found **zero open questions**; scope, transformation, and file set are fully determined.
- These pages will still show placeholder artwork for nearly every item, because game-key covers are 96% missing and the CDN is dead. That is expected and belongs to `graceful-missing-art`, not a failure here.
- Two external scripts (the Rocket Loader itself, and a beacon) remain and will fail offline; neither blocks execution.

## Success Criteria (Summary)

- Zero mangled tokens anywhere in `en/`, and `npm run verify`'s token invariant goes green.
- A previously-dead page such as `hero.html` opens a case with spin, sound, reveal, and correct deduction.
- The diff touches only script-tag `type` attributes, and `brass.html` still works.
