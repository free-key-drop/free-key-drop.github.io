---
title: Keydrop Archive Recon
created: 2026-08-04
status: verified
method: filesystem audit + live browser run (Chrome, localhost:5173)
---

# What we actually have

Ground-truth audit of `public/keydrop/` performed 2026-08-04. Every number below was
measured, not estimated. This file answers the PRD's blocking open question and
records the defects found by running the simulator in a real browser.

## Repo shape

- The mirror lives at `public/keydrop/` (moved there during bootstrap; the 3261
  "deleted" paths in `git status` are that rename, nothing was lost).
- 3268 files: 1533 html, 1597 png, 79 jpg, 29 js, 3 mp3, 4 css.
- 15 locale folders. Only `en/` is patched; the other 13 are untouched duplicates
  and are **kept on disk but excluded from all audits** (decision 2026-08-04).

## Drop tables — PRD open question #1: ANSWERED

Probability weights **are present in the archive**. No sourcing or approximation needed.

Each case page carries an inline `var __case = {...}` object literal (JS, not strict
JSON — unquoted keys, trailing commas) containing:

```
id, title, price, priceFrom, iconSize, iconFilter, maxRollsLength,
isLoggedIn, requireCaptcha, type, endpoints{balance,open,sell,sellAll},
items: [ { id, url, fullTitle, title, cover, color, platform, price, pfPercent } ]
```

- `pfPercent` is the official keydrop drop chance.
- `color` is the rarity band (gold / violet / ...), usable for placeholder styling.
- **101 unique case pages in `en/`**: 14 game-key (`en/category/`) + 87 CS:GO
  (`en/skins/category/`).
- **2635 total drop-table items**; 10–159 items per case.
- **All 101 drop tables sum to ~100% `pfPercent`** — zero anomalies, zero missing
  prices. The probability data is complete and trustworthy.

## Verified defects — only 1 of 101 cases actually works

Confirmed by driving Chrome against `npm run dev`.

### D1 — Rocket Loader mangling not stripped (13 pages)

Cloudflare Rocket Loader rewrote every `<script>` to
`type="<24-hex-token>-text/javascript"`, which browsers do **not** execute. The
earlier patch hardcoded 2 tokens, but **the token differs per scraped page — 17+
distinct tokens exist**. Result: 13 of 14 `en/category/*.html` still carry 29
mangled scripts each, so keydrop's own bundles (`case.bundle.js`, `loser.bundle.js`,
TweenMax) never run. No spinner, no reveal.

Clean: `en/category/brass.html` only. All 87 skins pages and all hub pages are clean
(the last change used a generic `[a-f0-9]+` regex).

Fix must use the generic regex, never a token list.

### D2 — skins `open` endpoint not intercepted (87 pages)

`simulator.js:144` matches only `/game/cases/open`. But skins pages declare
`endpoints.open = 'https://key-drop.com/en/skins/open'`. That URL falls through the
interceptor to `_origFetch` → real network → fails → the UI shows
**"Something went wrong."**

This is why every CS:GO case — the bulk of the archive — cannot be opened.

### Evidence

| Group | Pages | Result |
|---|---|---|
| `en/category/brass.html` | 1 | works — weighted draw returns, balance 21.00 → 5.20 |
| `en/category/*.html` (rest) | 13 | D1 — scripts never execute |
| `en/skins/category/*.html` | 87 | D2 — "Something went wrong" |

## Interception surface

`simulator.js` currently patches `window.fetch` and `$.ajaxPrefilter`, and traps
`window.__case` via `Object.defineProperty` to localise image URLs.

**`XMLHttpRequest` is NOT patched.** Verified in-page: `xhrPatched: false`. Any
bundle path using raw XHR is currently unprotected and would hit the real network.
Treat XHR coverage as required, not optional.

Endpoints to intercept (union across both page types):

- `/balance`
- `/game/cases/open` — game-key pages
- `/en/skins/open` — CS:GO skins pages
- `/skins/Control/sell/{id}`
- `/skins/Control/sell_all`

## Assets — the CDN is dead

Checked live 2026-08-04:

- `cdn.key-drop.com` → **403**
- `image.key-drop.com` → **connection failed**

Missing art **cannot be re-downloaded from the origin.** Decision: polish the
fallback instead (real item title + rarity colour from `color`).

| Asset class | Unique referenced | Present | Missing | Coverage |
|---|---|---|---|---|
| `csgo_icons/` (CS:GO skins) | 785 | 589 | 196 | 75% |
| `images/games/` (game keys) | 158 | 6 | 152 | **4%** |

Local audio is complete: `web/KD/static/sounds/loser-{tick,start,end}.mp3`.
`uploads/skins/` holds 87 case-box images (one per CS:GO case).

## Locked decisions (2026-08-04)

1. **Architecture: static mirror only.** Gameplay stays as patched keydrop HTML +
   `simulator.js`. The React Router scaffold in `app/` is dead weight and is removed.
   Admin panel ships as a plain HTML page inside the mirror.
2. **Verification: Playwright E2E + a grep/structural audit script**, scoped to `en/`.
3. **Missing art: styled placeholders**, no CDN recovery attempt.
4. **Locales: keep on disk, exclude from audits.**
