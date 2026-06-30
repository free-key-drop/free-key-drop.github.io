# Simulator: CS:GO Skins + Nav Repair — Plan Brief

> Full plan: `context/changes/simulator-skins-nav/plan.md`

## What & Why

Extend the keydrop simulator to CS:GO skin cases (87 pages), patch all hub pages so the balance header and navigation work site-wide, and fix the nav section background images. The game key cases are fully working — this makes skins parity happen and removes the remaining broken-page experience.

## Starting Point

14 game key case pages and Game.html are fully patched. The 87 CS:GO skin case pages share the same bundle architecture but use a different Cloudflare type token. Skins.html already has 77 of 87 local case links but its scripts are disabled. Gold.html, Daily_free.html, skin-changer.html, and skins/Upgrader.html are unpatched.

## Desired End State

Every case page on the site (101 total) opens the spin/result flow with the shared 100 PLN balance. All hub pages show the balance header. Skins.html lists all 87 cases. Nav section buttons (GAMES, CS:GO SKINS, GOLD AREA) display their background images from local files.

## Key Decisions Made

| Decision | Choice | Why |
|---|---|---|
| Balance scope | Single shared 100 PLN wallet | Balance persists across game + skins seamlessly |
| Skins token handling | Generic regex `[a-f0-9]+-text/javascript` | Strips both token variants without hardcoding |
| Hub pages to patch | All 5 (Skins, Gold, Daily Free, skin-changer, Upgrader) | Every nav destination should render correctly |
| Missing skins | Add all 10 to Skins.html | Complete index matters for discoverability |
| Nav images | Download + localize | Nav buttons currently show no background on CDN miss |
| Priority | Skins cases first, hub pages second | Case opening is the core value |

## Scope

**In scope:**
- Patch 87 `skins/category/*.html` (strip tokens, inject simulator.js, fix SVGs/sounds/icons, set LOGIN=1)
- Patch 5 hub pages (Skins.html, Gold.html, Daily_free.html, skin-changer.html, skins/Upgrader.html)
- Add 10 missing skins case entries to Skins.html
- Download nav-games.jpg, nav-skins.jpg, nav-gold-area.jpg and localize URLs

**Out of scope:**
- Non-English locale folders (/pl/, /de/, etc.)
- Upgrader / Skin Changer interactive logic
- CS:GO item image downloading (already handled by simulator.js interceptor)
- Balance top-up UI

## Architecture / Approach

Same Perl patch pipeline used for game key pages, adapted for the skins Cloudflare token. Simulator.js uses absolute paths (`/keydrop/simulator.js`) so it works at any directory depth. Single shared `kd_balance` localStorage key across all 101 cases.

## Phases at a Glance

| Phase | What it delivers | Key risk |
|---|---|---|
| 1. Patch 87 skins cases | All CS:GO case pages playable with balance | Skins have higher prices (up to PLN 3887) — 100 PLN starting balance may drain fast |
| 2. Patch hub pages | Balance header + working nav on all 6 hub pages | Daily_free / skin-changer pages may still look broken (interactive features out of scope) |
| 3. Skins index + nav images | All 87 cases listed, nav backgrounds visible | Nav images may be CDN-blocked (same issue as game covers) |

**Prerequisites:** Dev server running at localhost:5173  
**Estimated effort:** ~1 session, 3 mechanical phases

## Open Risks & Assumptions

- Nav images (`nav-games.jpg` etc.) may be CDN-blocked (same 522 issue as game cover images) — fallback is they just don't show
- 100 PLN starting balance is low for expensive skin cases — user accepted this; an admin panel could address it later
- Daily_free and skin-changer pages may still appear broken after patching (their interactive features are out of scope)

## Success Criteria (Summary)

- Open any of 87 CS:GO skins case pages → spin works, balance deducts
- Navigate Game.html → Skins.html → any case → balance persists throughout
- Skins.html shows all 87 case cards, all clickable
