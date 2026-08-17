---
date: 2026-08-07T00:00:00Z
researcher: Claude
git_commit: 11b7c66e8150e3170ab0dd895a8ad73b7efde1af
branch: chore/mirror-move-and-context
repository: free-key-drop.github.io
topic: "Wiring up the real My Account page (Login_page.html?p=my_winner)"
tags: [research, codebase, login-page, account-page, simulator-js, inventory]
status: complete
last_updated: 2026-08-07
last_updated_by: Claude
---

# Research: Wiring up the real My Account page (`Login_page.html?p=my_winner`)

**Date**: 2026-08-07
**Researcher**: Claude
**Git Commit**: 11b7c66e8150e3170ab0dd895a8ad73b7efde1af
**Branch**: chore/mirror-move-and-context
**Repository**: free-key-drop.github.io

## Research Question

The site's own nav links to `Login_page.html?p=my_winner` as "My account" — a page that on live key-drop.com shows profile info (avatar, nickname, trade URL, balance) plus an item grid (Sell All / Upgrade All, Steam-styled skin cards) and tabs for Deposit / Free Gold / Affiliate System / Support / Settings. Locally it always renders "You're not logged in." Can this be wired up the same way `skins-cases-open` (S-01), `gamekey-cases-open` (S-02), and `skin-changer` (S-12) fixed other broken pages — i.e. is there a real, dormant contract or markup in the archive that just needs interception/patching?

## Summary

**No.** This is structurally different from every prior fix in this project. S-01, S-02, and S-12 all patched a page that already had the real contract present — a JSON drop table, a bundle with declared endpoints, an inline config object — and the fix was interception or a mechanical rewrite. Here, there is nothing to intercept:

- The "You're not logged in" block (`Login_page.html:947-956`) is static, unconditional markup with no JS branch — not a client-side gate simulator.js's `LOGIN=1` trick can flip. `var LOGIN = 0` (line 135) only gates a chat-polling call (`app.js` `new_message()`), unrelated to this wall.
- The real account page is server-rendered: `public/keydrop/web/KD/js/app.js` calls jQuery `.load(SITE_URL + 'panel/Profil/my_winner/...')` and expects an **HTML fragment** back from a PHP route, not JSON. `SITE_URL` is hardcoded to `https://key-drop.com/en/` on this page and never localized (unlike case pages' `window.__url`).
- No `panel/` directory, no account-page fragment, no `id="my_account"` or `id="load-views"` markup, no "YOUR ITEMS" / "Sell All" / "Upgrade All" string exists anywhere in the 391 MB mirror, across **all 14 locales** — confirmed independently by two research agents via full-mirror grep.
- The page also still carries the D1-style Rocket Loader script-tag mangling (27 occurrences, one hex token), never touched by `gamekey-cases-open` because that change's `CASE_PAGES` scope was deliberately limited to `en/category/` and `en/skins/category/`.

Building this page therefore means **authoring new UI from scratch** — a profile panel, item grid, and up to five tabs — using the user's live-site screenshots as a visual reference, not restoring or patching anything that exists in the archive. That's a different kind of work than every other roadmap slice, and it runs against this project's stated premise: "The archive already contains everything needed. The work is not to build a case opener — it is to make the one that's already there actually run" (`CLAUDE.md`). The only local precedent for hand-authored, non-archival UI is `kd-inventory.html` and the admin panel — both explicitly scoped as "functional, non-keydrop-styled" surfaces, the opposite of what the screenshots show.

## Detailed Findings

### The login wall is unconditional static markup

`public/keydrop/en/Login_page.html:947-956` — a generic `<main class="e404-grid ...">` block, the same template family as a 404 page, containing the literal string "You're not logged in" (line 953) and a "Log in" CTA. No `v-if`, `data-show-if`, or `hidden`-class branch surrounds it. The crawler was unauthenticated when this page was captured, so the server decided at request time to serve this fallback instead of the real template — a decision that happened server-side, once, and was never re-triggered.

### `LOGIN` and `isLoggedIn` don't control this content

- `Login_page.html:135` — `var LOGIN = 0;`, only read at `Login_page.html:1347` (`if (LOGIN == 1) new_message();`) — chat polling, irrelevant here.
- `simulator.js:2131-2141` forces `window.LOGIN = 1` on `DOMContentLoaded` and swaps the header to a logged-in balance chip (`swapHeaderToLoggedIn()`, `simulator.js:2005`) — this is the mechanism that makes case pages look logged-in. It has no effect on the "You're not logged in" wall because nothing in `app.js` branches display of that wall on `window.LOGIN`.
- `Login_page.html` does not include `<script src="/keydrop/simulator.js">` at all (confirmed absent by grep) — unlike `en/skin-changer.html:233` and every patched case page.

### The real account page is server-fragment-driven, not JSON/fetch-driven

From `public/keydrop/web/KD/js/app.js`:
- `app.js:71` — `if (view == 'my_winner') { $('#my_account').show(); $('#load-views').html('') }`
- `app.js:75` — `$('#load-views').load(SITE_URL + 'panel/Profil/' + view, ...)` (tab content)
- `app.js:829` — `$('#load-views').load(SITE_URL + '/panel/Profil/my_winner/' + $page, ...)` (paginated item grid)
- `app.js:63` — `$('#widok-payment').load(SITE_URL + 'panel/Profil/payment/?widok=' + view)` (Deposit sub-view)
- `app.js:10` — `fetch(SITE_URL + 'Event/Event/balance/')` (coin balance)

Every one of these expects a server-rendered **HTML fragment**, injected via jQuery `.load()` into `#my_account` / `#load-views` — DOM nodes that don't exist anywhere in `Login_page.html`. This is a completely different integration shape from case pages (`window.__case` inline JSON + `fetch`/`$.ajaxPrefilter` interception) and from skin-changer (`window.__skinChanger` config + bundle-declared REST endpoints). There is no JSON contract to answer here — the content itself, as markup, was never captured.

`find` across the whole `public/keydrop/` mirror for `panel`, `profil`, `my_account`, `load-views`, `profile-page-content` turns up nothing but an unrelated `profile-bg.svg` placeholder image.

### Confirmed via two independent full-mirror greps, all 14 locales

Searches for `YOUR ITEMS`, `Sell All`, `Upgrade All`, `Affiliate System`, `id="my_account"`, `load-views` across every locale folder (`en`, `pl`, `de`, `ru`, `fr`, `cs`, `hu`, `tr`, `it`, `es`, `pt`, `ro`, `fi`, `sv`, `cn`, `en_US`) returned zero hits outside of the JS loader code in `app.js` itself (which references the target DOM IDs but doesn't define them). Every locale's `Login_page.html` is byte-identical in structure — the same logged-out wall everywhere.

### What each tab would require, if built from scratch

- **Deposit** — real payment infrastructure (`panel/Profil/payment`). Not fakeable without inventing a fictional payment flow; per `gold-area`'s precedent (see below), this should be explicitly excluded, not simulated.
- **Free Gold, Affiliate System, Support, Settings** — all server-fragment `.load()` calls with no captured template. No real-money dependency, so theoretically fakeable, but every pixel of markup would need to be authored from imagination/screenshots, not recovered.
- **Profile panel** (avatar, nickname, trade URL, balance) and **item grid** (the part the user most wants) — same situation: no captured markup, but has real local data to back it (`kd_balance`, `kd_gold`, `kd_inventory` already exist and are fully populated via `window.__simWallet`).

### The existing local data model already covers what the item grid needs

`simulator.js` (read in full by a research agent):
- `kd_balance` (points), `kd_gold` (gold — separate, no cross-conversion) — `simulator.js:1-14`.
- `kd_inventory` — JSON array, one entry per unsold item: `{loser_id, id, title, image, color, price, caseTitle, wonAt, sellable}` (`buildInventoryRecord`, `simulator.js:1086`). Sell/Sell-all already implemented and exposed via `window.__simWallet` (`handleSell`/`handleSellAll`, `simulator.js:1191-1223`).
- `kd_history` — append-only, currency-tagged per entry (`currency: 'points'|'gold'`, `buildHistoryRecord`, `simulator.js:124-138`) — already used by the opening-history-stats admin view.
- `kd-inventory.html` (211 lines, S-07's page) already renders this data directly via `window.__simWallet.getInventory()` (line 185) — no fetch round-trip needed for reads. This is the one existing local precedent for a hand-authored page over this exact data.

So a rebuilt "My Account" page would **not** need new persistence or new interception for its item grid or balance — only new presentation, restyled to match the real site's grid/card look instead of `kd-inventory.html`'s plain list.

### Rocket Loader mangling (D1) is present and unfixed here

27 occurrences of `type="eb747e4485356680cef27f69-text/javascript"` in `Login_page.html` (single consistent hex token this time, unlike the 17+ tokens across the 13 game-key pages). The fix applied in `gamekey-cases-open` (commit `f75a321`) was a one-time, ad-hoc static edit — delete the mangled `type="..."` attribute entirely, not replace it — with **no reusable script committed**; it would need to be redone by hand for this file. `scripts/audit.js`'s `rocket-loader-mangling` check only scans `CASE_PAGES` (`en/category/*.html`, `en/skins/category/*.html`) — `Login_page.html` is outside that scope by design (`scripts/audit.js:41-48`), so neither the defect nor its fix here is currently caught by `npm run verify`.

## Code References

- `public/keydrop/en/Login_page.html:135` — `var LOGIN = 0;`, unpatched.
- `public/keydrop/en/Login_page.html:947-956` — static "You're not logged in" wall, unconditional.
- `public/keydrop/en/Login_page.html:24,56-80,...` (27 occurrences) — Rocket Loader mangled script tags.
- `public/keydrop/web/KD/js/app.js:10,63,71,75,829` — jQuery `.load()` fragment-injection calls targeting `panel/Profil/*` PHP routes; none of the target fragments exist in the mirror.
- `public/keydrop/simulator.js:1-14` — wallet/gold/inventory/history localStorage keys and defaults.
- `public/keydrop/simulator.js:1086` — `buildInventoryRecord` shape.
- `public/keydrop/simulator.js:1191-1223` — `handleSell`/`handleSellAll`.
- `public/keydrop/simulator.js:2005,2131-2141` — `swapHeaderToLoggedIn()` and the `DOMContentLoaded` `LOGIN=1` stomp used on case pages; confirmed to have no effect on this page's wall.
- `public/keydrop/en/skin-changer.html:233` — example of the `<script src="/keydrop/simulator.js">` tag `Login_page.html` lacks.
- `public/keydrop/kd-inventory.html:111,185` — existing hand-authored page reading `window.__simWallet.getInventory()` directly; the closest local precedent for a from-scratch account-style page.
- `scripts/audit.js:41-48,64-83` — `CASE_PAGES` scope and the `rocket-loader-mangling` check, both excluding `Login_page.html`.

## Architecture Insights

- Two integration shapes exist in this codebase so far: (1) **contract-driven interception** — a page already ships a real JSON/REST contract (case pages, skin-changer), and simulator.js answers it; (2) **hand-authored functional pages** — no real contract exists at all (admin panel, `kd-inventory.html`), and the team built a plain, explicitly-not-keydrop-styled surface over `window.__simWallet` directly. `Login_page.html?p=my_winner` falls into category (2), but the user's expectation (matching real screenshots) implies wanting it to look like category (1)'s output — a new combination not yet attempted in this project.
- Every prior "wire up a broken page" slice (S-01, S-02, S-12) was gated on a mismatch between what the page *declares* and what the interceptor *matches* — always fixable because the declaration already existed. This page declares nothing locally resolvable; the declaration lives in server-rendered PHP fragments that were never crawled.

## Historical Context (from prior changes)

- `context/changes/inventory/research.md:22`, `plan.md:11` — when S-07 was scoped, "there is no inventory anywhere — not in the simulator, not in the archive" was the explicit finding that led to building `kd-inventory.html` from scratch rather than restoring anything. Same conclusion now applies to the account page's item grid, for the same reason.
- `context/changes/inventory/plan.md:32` — "Not building a keydrop-styled inventory page — like the admin panel, this is a functional surface, not part of the simulated site." This was a deliberate scope decision, not an oversight — worth revisiting explicitly if this change proposes going further than that precedent.
- `context/changes/gold-area/plan.md:7,22,40,51,53` — the "honest ceiling" pattern for pages whose real endpoints are account-bound and unrecoverable: render correctly, show true local state, respond without erroring, explicitly comment any invented behavior, never mint real economy value through a faked endpoint, and permanently exclude the real-money funnel (payment/deposit) from scope. Directly applicable to this page's Deposit tab.
- `context/changes/skin-changer/research.md:56-60,111` — S-12's reverse-engineering process ("never scraped ≠ unknowable... reading the caller recovered the contract without ever seeing the server") does not transfer here, because that process recovers a *data* contract from a bundle; there is no equivalent bundle-embedded template to recover for this page's *markup*.
- `context/changes/wallet-session-integrity/plan.md:20` — "Flipping a flag does not conjure markup that the scraper never saw," said about the header balance widget, where only a small widget was missing. The same sentence applies here at a much larger scale — the entire account page body is missing, not just a widget.

## Related Research

- `context/changes/inventory/research.md`, `context/changes/inventory/plan.md`
- `context/changes/gold-area/plan.md`
- `context/changes/skin-changer/research.md`, `context/changes/skin-changer/plan.md`
- `context/changes/wallet-session-integrity/plan.md`
- `context/changes/gamekey-cases-open/plan.md` (Rocket Loader fix precedent)

## Open Questions

- Given no archived markup exists, does the user still want a hand-built page styled to match the real screenshots (profile panel + skin-card grid), understanding it would be original UI work over existing local data rather than a restoration? This is the framing question to resolve before writing a plan.
- If yes: should it replace `kd-inventory.html` outright, or sit alongside it as a richer, opt-in view while `kd-inventory.html` remains the plain functional fallback?
- Which of the five tabs (Deposit, Free Gold, Affiliate System, Support, Settings) are in scope at all? Per the `gold-area` precedent, Deposit should likely be excluded outright (real payment). Free Gold/Affiliate/Support/Settings have no real local behavior to back them either — do they get a "coming soon"/disabled treatment, or full placeholder content?
- Should the Rocket Loader de-mangling and the `scripts/audit.js` scope extension (to catch non-case `en/` pages) be pulled into this change, or split into a small separate fix since they're unrelated to the UI-building work?
