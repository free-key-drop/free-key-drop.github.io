# Simulator: CS:GO Skins + Nav Repair Implementation Plan

## Overview

Extend the proven simulator patch pipeline to all 87 CS:GO skin case pages, fix the 6 remaining hub pages (Skins.html, Gold.html, Daily_free.html, skin-changer.html, skins/Upgrader.html), add 10 missing skins to the Skins.html index, and localize the 3 nav background images that currently point to the CDN.

## Current State Analysis

- `public/keydrop/en/category/*.html` — 14 game key cases, all patched ✅
- `public/keydrop/en/Game.html` — patched, 14 local links ✅
- `public/keydrop/en/skins/category/*.html` — 87 CS:GO skin cases, **0 patched**
- `public/keydrop/en/Skins.html` — 77 of 87 local links present but scripts disabled, no simulator.js, no balance display
- `public/keydrop/en/Gold.html`, `Daily_free.html`, `skin-changer.html`, `skins/Upgrader.html` — unpatched
- Nav background images (`nav-games.jpg`, `nav-skins.jpg`, `nav-gold-area.jpg`) point to `https://key-drop.com/web/KD/static/images/` CDN

**Key technical difference:** skins/category pages use Cloudflare token `ef308da3a5b423b4b1eb6a00` (vs `962879a18fac2d7436897fad` used by game key pages). The pattern is otherwise identical: same bundles, same `isLoggedIn: false`, same sounds/icons CDN paths.

**10 skins missing from Skins.html index:** amethyst-light, atum-2, diamond-sky, emerald-cut, gold-digger, rubin-rain, ruby, samurai, shark, wrap-2. All have local HTML files and case box images under `../uploads/skins/`.

## Desired End State

Every CS:GO skin case page opens the spin/result flow with shared balance. All hub pages show the balance header and functional navigation. Skins.html lists all 87 cases with local links. Nav section buttons display their background images locally.

## What We're NOT Doing

- Patching non-English locale folders (`/pl/`, `/de/`, etc.)
- Adding simulator logic for the Upgrader or Skin Changer interactive features
- Downloading CS:GO item images (they are served by `csgo_icons` local files already intercepted by simulator.js)
- Adding a balance top-up UI (user accepted 100 PLN shared balance)

## Implementation Approach

Apply the same Perl patch script pattern used for game key pages, adapted for the skins token and directory depth. All changes are mechanical HTML patches — no new JavaScript logic required (the existing simulator.js handles any price range). Nav images are a 3-file curl download + regex replace.

## Critical Implementation Details

**Token difference:** The `type` attribute to strip in skins pages is `ef308da3a5b423b4b1eb6a00-text/javascript`, not `962879a18fac2d7436897fad-text/javascript`. Use a single regex `type="[a-f0-9]+-text/javascript"` to handle both without hardcoding tokens.

**Directory depth:** `skins/category/*.html` are 3 levels deep. `sounds` and `icons` inline config already use absolute CDN URLs, so replacement is identical to game key pages. The simulator.js injection uses `/keydrop/simulator.js` (absolute), which works at any depth.

**case.bundle-1.js absent:** Skins pages do NOT have a `case.bundle-1.js` script — only `case.bundle.js`. Skip the defer patch for bundle-1 in the skins patch script.

---

## Phase 1: Patch All 87 CS:GO Skins Case Pages

### Overview

Apply the five proven patches to all 87 `skins/category/*.html` files: strip script type mangling, set isLoggedIn true, localize sounds/icons URLs, add SVG cross-origin fixes, inject simulator.js.

### Changes Required:

#### 1. Perl patch script for skins pages

**File**: scratch script (run once, not stored)

**Intent**: Create and run a Perl script that applies all patches to the 87 skins case pages in a single pass.

**Contract**: The script must handle:
- Strip `type="[a-f0-9]+-text/javascript"` (generic regex covers both tokens)
- `isLoggedIn: false` → `isLoggedIn: true`
- `sounds: 'https://key-drop.com/web/KD/static/sounds'` → `sounds: '/keydrop/web/KD/static/sounds'`
- `icons: 'https://key-drop.com/web/KD/static/icons.svg?33'` → `icons: '/keydrop/web/KD/static/icons.svg'`
- All `https://key-drop.com/web/KD/static/icons.svg(?:\?\d+)?` inline references → `/keydrop/web/KD/static/icons.svg`
- All `https://key-drop.com/web/KD/static/flags.svg(?:\?\d+)?` inline references → `/keydrop/web/KD/static/flags.svg`
- `var LOGIN = 0;` → `var LOGIN = 1;`
- Inject `<script src="/keydrop/simulator.js"></script>` before `</head>`
- Do NOT add `defer` to case.bundle-1.js (skins pages don't have it)

Run against all 87 files: `for f in public/keydrop/en/skins/category/*.html; do perl script < "$f" > "$f.tmp" && mv "$f.tmp" "$f"; done`

### Success Criteria:

#### Automated Verification:

- `grep -c 'ef308da3a5b423b4b1eb6a00\|962879a18fac2d7436897fad' public/keydrop/en/skins/category/ak-47.html` returns `0`
- `grep -c 'simulator.js' public/keydrop/en/skins/category/ak-47.html` returns `1`
- `grep -c 'isLoggedIn: true' public/keydrop/en/skins/category/ak-47.html` returns `1`
- `grep -c 'key-drop.com/web/KD/static/icons\|key-drop.com/web/KD/static/flags' public/keydrop/en/skins/category/ak-47.html` returns `0`

#### Manual Verification:

- Open `http://localhost:5173/keydrop/en/skins/category/ak-47.html` in browser
- Balance shows in header (100.00 PLN or current value)
- Case reel renders with CS:GO skin items
- "OPEN FOR PLN X.XX" button is visible and enabled (not a login prompt)
- Clicking open triggers spin animation and balance deducts

---

## Phase 2: Patch Hub Pages

### Overview

Apply the same simulator treatment to all 6 remaining hub pages so navigation, balance display, and scripts work correctly across the whole site.

### Changes Required:

#### 1. Skins.html

**File**: `public/keydrop/en/Skins.html`

**Intent**: Fix scripts, add simulator.js, set LOGIN=1, fix SVG paths. This is the CS:GO skins index — it already has 77 local case links so no grid surgery needed here (that's Phase 3).

**Contract**: Same patches as Phase 1, applied to a single file.

#### 2. Gold.html

**File**: `public/keydrop/en/Gold.html`

**Intent**: Fix scripts and inject simulator.js so the balance header renders. Gold area is static content — no interactive simulator logic needed.

**Contract**: Strip type mangling, set LOGIN=1, inject simulator.js, fix SVG paths.

#### 3. Daily_free.html

**File**: `public/keydrop/en/Daily_free.html`

**Intent**: Same patch set. The daily free case page shows a case grid — scripts must be enabled for it to render correctly.

**Contract**: Strip type mangling, set LOGIN=1, inject simulator.js, fix SVG paths.

#### 4. skin-changer.html

**File**: `public/keydrop/en/skin-changer.html`

**Intent**: Fix scripts and inject simulator.js. The skin changer interactive feature won't work (out of scope) but the page should render without JS errors.

**Contract**: Strip type mangling, set LOGIN=1, inject simulator.js, fix SVG paths.

#### 5. skins/Upgrader.html

**File**: `public/keydrop/en/skins/Upgrader.html`

**Intent**: Fix scripts and inject simulator.js. Upgrader interactive feature is out of scope; page should render without JS errors.

**Contract**: Strip type mangling, set LOGIN=1, inject simulator.js, fix SVG paths.

### Success Criteria:

#### Automated Verification:

- `grep -c 'simulator.js' public/keydrop/en/Skins.html` returns `1`
- `grep -c 'simulator.js' public/keydrop/en/Gold.html` returns `1`
- `grep -c 'simulator.js' public/keydrop/en/Daily_free.html` returns `1`
- `grep -c '962879a18fac2d7436897fad\|ef308da3a5b423b4b1eb6a00' public/keydrop/en/Skins.html` returns `0`

#### Manual Verification:

- Navigate to `http://localhost:5173/keydrop/en/Skins.html` — balance header visible
- Navigate to `http://localhost:5173/keydrop/en/Gold.html` — no JS errors in console
- Balance persists when navigating between Game.html → a case → back to Game.html

---

## Phase 3: Complete Skins Index + Localize Nav Images

### Overview

Add 10 missing skins to the Skins.html grid (matching the pattern used for the 77 already present), download 3 nav background images, and patch the CDN URL in all hub pages and case pages.

### Changes Required:

#### 1. Download 3 nav background images

**File**: `public/keydrop/web/KD/static/images/nav-games.jpg`, `nav-skins.jpg`, `nav-gold-area.jpg`

**Intent**: Download these from `https://key-drop.com/web/KD/static/images/` so nav section buttons display their background images locally.

**Contract**: `curl` each URL to the correct local path; verify file size > 0.

#### 2. Add 10 missing skins to Skins.html

**File**: `public/keydrop/en/Skins.html`

**Intent**: Append 10 `<li class="case-grid__item case">` entries matching the existing 77 in structure, linking to local `skins/category/CASENAME.html` with the correct `../uploads/skins/NN.xxx` image.

**Contract**: Missing cases and their images:
- amethyst-light → `../uploads/skins/31.jpg`
- atum-2 → `../uploads/skins/336.png`
- diamond-sky → `../uploads/skins/41.jpg`
- emerald-cut → `../uploads/skins/51.jpg`
- gold-digger → `../uploads/skins/11.jpg`
- rubin-rain → `../uploads/skins/23.jpg`
- ruby → `../uploads/skins/433.png`
- samurai → `../uploads/skins/147.png`
- shark → `../uploads/skins/532.png`
- wrap-2 → `../uploads/skins/235.png`

Use IDs 200–209 to avoid collision with existing game key IDs (18–22, 100–109).

#### 3. Replace CDN nav image URLs in all patched pages

**File**: All files under `public/keydrop/en/` (hub pages + category pages)

**Intent**: Replace `https://key-drop.com/web/KD/static/images/nav-games.jpg` (and nav-skins.jpg, nav-gold-area.jpg) with `/keydrop/web/KD/static/images/nav-games.jpg` etc. across all pages.

**Contract**: Single Perl one-liner run against all `.html` files in `public/keydrop/en/` and `public/keydrop/en/skins/` and `public/keydrop/en/category/`.

### Success Criteria:

#### Automated Verification:

- `grep -c 'href="skins/category/' public/keydrop/en/Skins.html` returns `87`
- `curl -s -o /dev/null -w "%{http_code}" http://localhost:5173/keydrop/web/KD/static/images/nav-games.jpg` returns `200`
- `grep -c 'key-drop.com/web/KD/static/images/nav' public/keydrop/en/Game.html` returns `0`

#### Manual Verification:

- `http://localhost:5173/keydrop/en/Skins.html` — all 87 skins cases visible in grid, all 10 new ones clickable
- GAMES / CS:GO SKINS / GOLD AREA nav section buttons show their background images
- Background images visible in nav across Game.html, Skins.html, and a category page

---

## Testing Strategy

### Manual Testing Steps:

1. Open `http://localhost:5173/keydrop/en/Game.html` — confirm balance header, nav backgrounds visible
2. Click "CS:GO SKINS" → lands on Skins.html with 87 case cards
3. Click any skins case (e.g. AK-47) → case page opens, balance shows, reel renders
4. Click "OPEN FOR PLN X.XX" → spin animation plays, balance deducts
5. Navigate back to Skins.html → balance persists from previous open
6. Click a skins case that was previously missing (e.g. amethyst-light) → opens correctly
7. Open `http://localhost:5173/keydrop/en/Gold.html` — no JS console errors

## References

- Existing patch script: `scratchpad/patch_case.pl` (used for game key pages)
- simulator.js: `public/keydrop/simulator.js`
- Game.html patch (reference for adding missing cases): applied manually in session

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands.

### Phase 1: Patch 87 CS:GO skins case pages

#### Automated

- [x] 1.1 Type tokens stripped from ak-47.html — 10ad323
- [x] 1.2 simulator.js injected in ak-47.html — 10ad323
- [x] 1.3 isLoggedIn: true in ak-47.html — 10ad323
- [x] 1.4 No CDN icon/flag SVG refs in ak-47.html — 10ad323

#### Manual

- [x] 1.5 AK-47 case page opens with balance header — 10ad323
- [x] 1.6 OPEN button triggers spin and balance deducts — 10ad323

### Phase 2: Patch hub pages

#### Automated

- [x] 2.1 simulator.js injected in Skins.html — 8ef2604
- [x] 2.2 simulator.js injected in Gold.html — 8ef2604
- [x] 2.3 simulator.js injected in Daily_free.html — 8ef2604
- [x] 2.4 Type tokens stripped from Skins.html — 8ef2604

#### Manual

- [x] 2.5 Balance header visible on Skins.html — 8ef2604
- [x] 2.6 No JS errors on Gold.html — 8ef2604
- [x] 2.7 Balance persists across page navigation — 8ef2604

### Phase 3: Complete skins index + nav images

#### Automated

- [x] 3.1 Skins.html has 87 local skins/category/ links — aa8a89a
- [ ] 3.2 nav-games.jpg reachable at /keydrop/web/KD/static/images/
- [x] 3.3 No CDN nav image URLs in Game.html — aa8a89a

#### Manual

- [x] 3.4 All 87 skins cases visible in Skins.html grid — aa8a89a
- [ ] 3.5 Nav section buttons show background images
- [x] 3.6 10 previously-missing skins cases open correctly — aa8a89a
