# My Account Page — Plan Brief

> Full plan: `context/changes/my-account-page/plan.md`
> Research: `context/changes/my-account-page/research.md`

## What & Why

Build a real, keydrop-styled "My Account" page — profile card (nickname, points, gold) plus a rarity-coloured item grid with Sell / Sell all — matching what the user saw on the live site's screenshots. The current "My account" nav link goes to `Login_page.html?p=my_winner`, which always shows "You're not logged in" because the real account UI was never captured by the mirror.

## Starting Point

There is no archived markup for the real account page anywhere in the mirror, in any of the 14 locales — it's server-rendered on the live site via jQuery fragment-loading against PHP routes that were never crawled. What does already exist locally: `kd-inventory.html`, a plain, deliberately unstyled page that already reads/sells items correctly via `window.__simWallet`, and a wallet layer in `simulator.js` that already tracks balance, gold, and inventory correctly.

## Desired End State

Clicking "My account" from any page lands on `kd-account.html`: a profile card with an editable nickname and live balance/gold, and an item grid styled with the same rarity colours used elsewhere in the simulator, each item sellable. `kd-inventory.html` redirects here. The unrelated Rocket Loader defect on `Login_page.html` is fixed as a bundled cleanup.

## Key Decisions Made

| Decision | Choice | Why (1 sentence) | Source |
| --- | --- | --- | --- |
| Where the page lives | New dedicated file (`kd-account.html`) | Skips 1423 lines of unrelated boilerplate and existing script mangling in `Login_page.html` | Plan |
| Old `kd-inventory.html` | Redirects to the new page | Zero broken links, safe cutover | Plan |
| Profile identity | Editable local nickname, no avatar/trade URL | There's no real Steam login — nickname is the one honest bit of "identity" to offer | Plan |
| Login_page.html mangling | Fixed as a bundled, separately-scoped cleanup | It's a real known defect (D1-style) on a page still linked from elsewhere, even though it won't host the new UI | Plan |
| Visual approach | Close match to screenshots, built from the site's existing rarity colours/CSS language | Keeps it authentically "keydrop" rather than inventing a new visual style | Plan |
| Test coverage | Port all of `inventory-page.spec.js` + add new profile-card/nickname tests | No regression versus today, full coverage of the new surface | Plan |
| Tabs (Deposit/Free Gold/Affiliate/Support/Settings) | Out of scope entirely | No real local behaviour could back any of them; Deposit is real payment | Plan |

## Scope

**In scope:**
- New `kd-account.html`: profile card (nickname + balances) + item grid (Sell / Sell all)
- Nickname persistence in `simulator.js`, wired into admin panel reset
- Rarity colour palette exposed for reuse in the new page
- `kd-inventory.html` → redirect
- Site-wide nav repoint (9 files) to the new page
- `Login_page.html` Rocket Loader fix + narrowly-scoped audit check

**Out of scope:**
- The five real-site tabs (Deposit, Free Gold, Affiliate System, Support, Settings)
- Avatar or trade URL (no real Steam identity)
- Rocket Loader mangling on `index.htm`, `policy.html`, `tos.html` (present, but unrelated to this change)

## Architecture / Approach

Same pattern `kd-inventory.html` already established — a hand-authored page reading `window.__simWallet` directly, no framework, selling through the exact same `fetch()` interception every case page uses. The only genuinely new pieces are nickname persistence (a fourth `kd_*` key, following the existing get/set-with-default pattern) and the visual layer (rarity-coloured cards using the palette already defined in `simulator.js`, just newly exposed for reuse).

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Wallet layer + defect fix | Nickname support, exposed rarity palette, admin reset wiring, `Login_page.html` de-mangled | Forgetting to register the new key in `RESET_TARGETS` leaves nickname stale after reset |
| 2. Build the account page | `kd-account.html` live, `kd-inventory.html` redirecting | Visual fidelity is manual-only — needs a real look-and-feel pass, not just passing tests |
| 3. Nav repoint + full tests | Every "My account" link across the site works; full test coverage | Missing one of the 9 link occurrences leaves a dead end somewhere in the site |

**Prerequisites:** None — builds entirely on existing `simulator.js`/`kd-inventory.html` infrastructure.
**Estimated effort:** ~3 sessions, one per phase.

## Open Risks & Assumptions

- Visual fidelity to the screenshots is judged manually — automated tests confirm behavior and data correctness but can't confirm "looks right."
- The three other `en/` pages with the same script mangling (`index.htm`, `policy.html`, `tos.html`) stay unfixed; a future change should pick those up if visited.

## Success Criteria (Summary)

- "My account" works from every page it's linked from, and looks like keydrop's real account page.
- Items won in cases show up correctly, with rarity colours, and can be sold individually or all at once.
- `npm run verify` passes end to end with no regressions.
