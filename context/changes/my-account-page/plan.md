# My Account Page Implementation Plan

## Overview

Build `public/keydrop/kd-account.html` — a new, keydrop-styled "My Account" page combining a profile card (nickname, points balance, gold balance) with the item grid (rarity-coloured skin cards, Sell / Sell All), matching the look of real key-drop.com's account page. It replaces `kd-inventory.html` as the destination of the site's "My account" nav link, which currently points at `Login_page.html?p=my_winner` — a page that always shows "You're not logged in" because the real account UI was never captured by the mirror (see `research.md`).

## Current State Analysis

- `Login_page.html?p=my_winner` is unconditional static "not logged in" markup (`Login_page.html:947-956`). The real account page is server-rendered via jQuery `.load()` calls to PHP fragment routes (`panel/Profil/*`) in `public/keydrop/web/KD/js/app.js` (lines 10, 63, 71, 75, 829) — routes that return HTML fragments never captured by the mirror, in any of the 14 locales.
- `kd-inventory.html` (211 lines) already solves the data/behaviour half of this problem: it reads `window.__simWallet.getInventory()` directly, renders a plain list, and sells via the same `fetch('/keydrop/skins/Control/sell/...')` / `sell_all` endpoints every case page's interceptor answers. It is deliberately plain — "a functional surface, not part of the simulated site" (`context/changes/inventory/plan.md:32`) — which is exactly what this change is upgrading.
- The wallet/data layer (`public/keydrop/simulator.js`) already has everything the new page's item grid and balances need: `getBalance()`, `getGold()`, `getInventory()`, and the rarity-coloured placeholder renderer `window.__simArt.placeholderSvg()` keyed off a closed six-value `color` field (`simulator.js:329-336`, `RARITY_COLORS`). There is no nickname concept yet.
- The admin panel (`kd-admin-7f3a91.html:547-561`) has a declarative `RESET_TARGETS` table — one entry per key/reset-function pair — that "Reset everything" iterates. Any new persistent key must be added here or it survives a reset silently stale.
- `Login_page.html` carries 27 occurrences of the Cloudflare Rocket Loader mangling (`type="[a-f0-9]+-text/javascript"`, D1-style) — the same defect `gamekey-cases-open` fixed on the 13 game-key pages by deleting the mangled `type` attribute entirely (commit `f75a321`). That fix was file-scoped and never touched `Login_page.html`. `scripts/audit.js`'s `rocket-loader-mangling` check is scoped only to `CASE_PAGES` (`en/category/*.html`, `en/skins/category/*.html`) — it does not see `Login_page.html`, and three other `en/` pages (`index.htm`, `policy.html`, `tos.html`) also still carry this mangling but are out of scope for this change.
- Nine files link to `Login_page.html?p=my_winner` as the "My account" nav item: `Gold.html`, `Game.html`, `index.htm`, `Daily_free.html` (×4 occurrences), `policy.html`, `Skins.html`, `Login_page.html` (its own nav), `skin-changer.html`, `tos.html`. No page currently links to `kd-inventory.html` — it has always been reachable only by direct URL.

## Desired End State

Visiting any page's "My account" nav link (or `/keydrop/kd-account.html` directly) shows a keydrop-styled account page: a profile card with an editable nickname, points balance, and gold balance, plus a grid of owned items styled with rarity-coloured accents (real art where available, the existing rarity-card fallback where not), each sellable individually or via "Sell all." `kd-inventory.html` redirects here. `Login_page.html`'s Rocket Loader mangling is fixed. `npm run verify` passes, including new coverage for the account page.

### Key Discoveries:

- `simulator.js:165-189` — `window.__simWallet` is the single source of truth for balance/gold/inventory reads and writes; the new page must consume it the same way `kd-inventory.html` does, not duplicate localStorage access.
- `simulator.js:329-336` — `RARITY_COLORS` (six hex values) is the palette to reuse for the item grid's rarity accents, matching the visual language already established by `placeholderSvg` (`simulator.js:382-401`).
- `kd-admin-7f3a91.html:547-561` — `RESET_TARGETS` is the one place a new persistent key must be registered.
- Rocket Loader fix precedent (commit `f75a321`, `context/changes/gamekey-cases-open/plan.md`): delete `type="[a-f0-9]+-text/javascript"` entirely, don't replace it with `type="text/javascript"` — the generic hex-pattern regex, never a token list.

## What We're NOT Doing

- Not building any of the five real-site tabs (Deposit, Free Gold, Affiliate System, Support, Settings) — confirmed with the user. Deposit is real payment infrastructure; the rest have no archived markup and no local behaviour to back them.
- Not showing a trade URL or avatar tied to a real Steam identity — there is no real login. Only a locally-editable nickname represents "identity."
- Not fixing the Rocket Loader mangling on `index.htm`, `policy.html`, or `tos.html` — confirmed present but out of scope for this change; only `Login_page.html` is touched.
- Not reusing `Login_page.html` as the account page's host file — the new page is a dedicated file (`kd-account.html`), following the existing `kd-inventory.html`/`kd-admin-*.html` pattern, reachable from the same nav link the real site uses.
- Not deleting `kd-inventory.html` outright — it becomes a redirect so no existing bookmark or reference breaks.

## Implementation Approach

Extend `simulator.js`'s wallet layer with nickname support and expose the rarity palette, following the exact pattern already used for balance/gold (centralised key + getter/setter, registered in the admin panel's reset table). Build `kd-account.html` as a hand-authored page in the same spirit as `kd-inventory.html` — plain HTML/CSS/vanilla JS reading `window.__simWallet` directly, no framework — but with card/grid styling that matches the real site's rarity-coloured item cards. Redirect the old inventory page. Repoint the nav site-wide in one pass. Fix the unrelated-but-adjacent Rocket Loader defect on `Login_page.html` as a small, separately-scoped audit check.

## Phase 1: Wallet layer additions and Rocket Loader fix

### Overview

Add nickname persistence to `simulator.js`, expose the rarity colour palette for reuse, register the new key with the admin panel's reset table, and fix `Login_page.html`'s Rocket Loader mangling with a narrowly-scoped audit check.

### Changes Required:

#### 1. Nickname support in the wallet layer

**File**: `public/keydrop/simulator.js`

**Intent**: Add a `kd_nickname` localStorage key with get/set helpers, following the exact structure already used for `GOLD_KEY`/`getGold`/`setGold` (`simulator.js:13-14,28-42`) — a plain string, not subject to the numeric rounding rule. Default when absent: `"Simulator Player"`. `setNickname` should trim whitespace and refuse to store an empty string (fall back to the default instead of persisting `""`).

**Contract**: `window.__simWallet` gains `NICKNAME_KEY`, `DEFAULT_NICKNAME`, `getNickname()`, `setNickname(val)` — placed alongside the existing key constants and getters (`simulator.js:2-14` for constants, `165-189` for the exposed object), same style as `GOLD_KEY`/`getGold`/`setGold`.

#### 2. Expose the rarity palette

**File**: `public/keydrop/simulator.js`

**Intent**: `RARITY_COLORS` (`simulator.js:329-336`) currently lives as a private variable only `placeholderSvg` reads. `kd-account.html`'s item grid needs the same six hex values for its card accents, and duplicating the table would create the exact "drifted second copy" this codebase's own comments warn against elsewhere (e.g. the balance-rounding rule).

**Contract**: Add `RARITY_COLORS` (a copy of the object, not a live reference the caller could mutate) to the existing `window.__simArt` export (`simulator.js:408-410`), alongside `placeholderSvg`.

#### 3. Register nickname with the admin panel's reset table

**File**: `public/keydrop/kd-admin-7f3a91.html`

**Intent**: "Reset everything" must also reset the nickname to its default, or a stale nickname silently survives a reset — the same failure mode the code's own comments flag for gold (`kd-admin-7f3a91.html:554-557`, "a missing key must never be mistaken for reset already ran").

**Contract**: Add one entry to `RESET_TARGETS` (`kd-admin-7f3a91.html:547-557`): `{ key: wallet().NICKNAME_KEY, reset: function () { wallet().setNickname(wallet().DEFAULT_NICKNAME); } }`.

#### 4. Fix Rocket Loader mangling on Login_page.html

**File**: `public/keydrop/en/Login_page.html`

**Intent**: Apply the same fix `gamekey-cases-open` used on the 13 game-key pages (commit `f75a321`): delete the mangled `type="[a-f0-9]+-text/javascript"` attribute from every script tag, generically (regex on the hex pattern, not a hardcoded token list — this file uses one consistent hex token, but the fix must still match generically per the project's own D1 guardrail). No other content in this 1423-line file changes.

**Contract**: Every `<script ... type="[a-f0-9]+-text/javascript">` in this file becomes `<script ...>` (attribute removed, not replaced) — identical transformation shape to the already-fixed `en/category/*.html` pages.

#### 5. Scoped audit check for the fix

**File**: `scripts/audit.js`

**Intent**: `npm run verify` must catch a regression here, but the existing `rocket-loader-mangling` check is deliberately scoped to `CASE_PAGES` and owned by `gamekey-cases-open` (D1) — widening it to all of `ALL_EN_PAGES` would immediately fail on `index.htm`, `policy.html`, and `tos.html`, which are out of scope for this change and unowned by any other change either.

**Contract**: Add a new, separate check (e.g. `login-page-rocket-loader-mangling`) scoped to just `public/keydrop/en/Login_page.html`, reusing the same `MANGLE_RE` pattern as the existing check.

### Success Criteria:

#### Automated Verification:

- `npm run verify:audit` passes, including the new `login-page-rocket-loader-mangling` check
- A new/updated unit-style browser check confirms `window.__simWallet.getNickname()` returns the default when `kd_nickname` is absent, and `setNickname()` persists and round-trips correctly, including the empty-string-refused case
- Admin panel reset test coverage extended to assert nickname resets to default alongside balance/gold/inventory/history

#### Manual Verification:

- None required for this phase — fully covered by automated checks

---

## Phase 2: Build the account page

### Overview

Create `kd-account.html`: profile card (editable nickname, points balance, gold balance) plus the item grid (rarity-coloured cards, Sell / Sell all), replacing `kd-inventory.html`'s role. Turn `kd-inventory.html` into a redirect.

### Changes Required:

#### 1. New account page

**File**: `public/keydrop/kd-account.html`

**Intent**: A hand-authored page in the same style as `kd-inventory.html` (plain HTML/CSS/vanilla JS, `<script src="/keydrop/simulator.js">`, no framework) but visually upgraded to match the real site's card language — rarity-coloured accent bar/border per item (using the newly-exposed `window.__simArt.RARITY_COLORS`), a profile card showing nickname (click-to-edit, persisted via `window.__simWallet.setNickname`), points balance, and gold balance (both read live via `getBalance()`/`getGold()`), and the item grid below it. Sell / Sell all reuse the exact same `fetch('/keydrop/skins/Control/sell/...')` / `sell_all` calls `kd-inventory.html` already uses — same interception path, not a new one. Missing item art falls back to `window.__simArt.placeholderSvg()`, exactly as `kd-inventory.html` does.

**Contract**: Preserve the existing data attributes `kd-inventory.html` uses for its grid (`[data-inv-item]`, `[data-loser-id]`, `[data-inv="sell-btn"]`, `[data-inv="sell-all-btn"]`, `[data-inv="total"]`, `[data-inv="empty"]`) so existing sell/inventory assumptions carry over unchanged; add new data attributes for the profile card (`[data-account="nickname"]`, `[data-account="nickname-input"]`, `[data-account="balance"]`, `[data-account="gold"]`) for the new tests in Phase 3 to target.

#### 2. Redirect the old inventory page

**File**: `public/keydrop/kd-inventory.html`

**Intent**: Preserve the URL for anything that still links to it, but send visitors straight to the new page.

**Contract**: Replace the file's body with a same-origin redirect to `/keydrop/kd-account.html` (a meta-refresh or a tiny inline `location.replace` script — implementer's choice, either satisfies "no dead link").

### Success Criteria:

#### Automated Verification:

- `npm run verify:audit` passes (no broken internal links introduced)
- A ported version of `inventory-page.spec.js`'s full suite (item listing, total value, sell, sell-all, empty state, non-sellable game-key entries, missing-artwork fallback, zero external requests) passes against `kd-account.html`
- A test confirms navigating to `kd-inventory.html` redirects to `kd-account.html`

#### Manual Verification:

- The account page visually resembles the real site's screenshots closely enough to feel authentic — profile card and item grid both present, rarity colours visible on cards, layout not broken at common viewport widths
- Editing the nickname and reloading the page shows the edited value persisted
- Selling an item and Sell all both work and visibly update the grid and balance

---

## Phase 3: Site-wide nav repoint and full test coverage

### Overview

Replace every "My account" nav link across `en/` to point at the new page, and add the remaining new automated coverage (profile card / nickname) beyond what Phase 2 already ported.

### Changes Required:

#### 1. Repoint the "My account" nav link

**Files**: `public/keydrop/en/Gold.html`, `Game.html`, `index.htm`, `Daily_free.html` (4 occurrences), `policy.html`, `Skins.html`, `Login_page.html`, `skin-changer.html`, `tos.html`

**Intent**: Every occurrence of `href="Login_page.html?p=my_winner"` (or the equivalent relative path from each file's location) becomes a link to `/keydrop/kd-account.html`, so the real nav item now leads somewhere that works.

**Contract**: A single consistent replacement across all 9 files/occurrences — same target path, no per-file variation.

#### 2. Profile card automated tests

**File**: `tests/browser/account-page.spec.js` (new)

**Intent**: Cover what Phase 2's ported inventory tests don't: nickname default/edit/persist/reset-to-default-on-empty, and that balance/gold displayed on the page match `window.__simWallet.getBalance()`/`getGold()` for a seeded wallet state.

**Contract**: Follows the same structure as `tests/browser/inventory-page.spec.js` (`test.describe`, seeding via `addInitScript`, targeting the `[data-account="*"]` attributes from Phase 2).

### Success Criteria:

#### Automated Verification:

- `npm run verify` (audit + full browser suite) passes end to end
- `tests/browser/account-page.spec.js` passes, covering nickname default/edit/persist and balance/gold display
- A structural check (grep or audit addition) confirms no remaining `en/` page links to `Login_page.html?p=my_winner`

#### Manual Verification:

- Clicking "My account" from at least two different pages (e.g. the homepage and a case page) lands on the new account page
- The overall flow — open a case, win an item, go to My Account, see it in the grid, sell it, see the balance update — feels like a coherent single experience, tested end to end in the browser

---

## Testing Strategy

### Unit Tests:

- Wallet layer: nickname get/set/default/round-trip (Phase 1)

### Integration Tests:

- Full ported inventory behaviour suite against `kd-account.html` (Phase 2)
- Profile card / nickname behaviour (Phase 3)
- Redirect from `kd-inventory.html` (Phase 2)

### Manual Testing Steps:

1. Open a case, win a few items, navigate to My Account via the nav link, confirm they appear with correct prices and rarity colours.
2. Edit the nickname, reload, confirm it persisted.
3. Sell one item and then Sell all; confirm balance updates match, grid empties correctly.
4. Visit `kd-inventory.html` directly; confirm it redirects to `kd-account.html`.
5. From the admin panel, "Reset everything"; confirm nickname reverts to the default alongside balance/gold/inventory.

## Performance Considerations

None beyond what `kd-inventory.html` already does — same direct-read pattern, no new network calls, no framework overhead.

## Migration Notes

No data migration needed — `kd_nickname` is a new key that's simply absent (and defaults) for existing sessions. Existing inventory/balance/gold data is read as-is by the new page.

## References

- Related research: `context/changes/my-account-page/research.md`
- Precedent for hand-authored functional pages: `context/changes/inventory/plan.md`
- Precedent for "honest ceiling" scope-cutting on unrecoverable endpoints: `context/changes/gold-area/plan.md`
- Rocket Loader fix precedent: `context/changes/gamekey-cases-open/plan.md`, commit `f75a321`
- Existing page to extend from: `public/keydrop/kd-inventory.html`
- Wallet layer: `public/keydrop/simulator.js:1-189`
- Admin reset table: `public/keydrop/kd-admin-7f3a91.html:547-561`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Wallet layer additions and Rocket Loader fix

#### Automated

- [x] 1.1 `npm run verify:audit` passes, including the new `login-page-rocket-loader-mangling` check — 22784c2
- [x] 1.2 Nickname get/set/default/round-trip (including empty-string-refused) covered and passing — 22784c2
- [x] 1.3 Admin panel reset test coverage extended to assert nickname resets to default — 22784c2

### Phase 2: Build the account page

#### Automated

- [x] 2.1 `npm run verify:audit` passes (no broken internal links) — e6ebecf
- [x] 2.2 Ported `inventory-page.spec.js` suite passes against `kd-account.html` — e6ebecf
- [x] 2.3 Redirect from `kd-inventory.html` to `kd-account.html` confirmed by test — e6ebecf

#### Manual

- [x] 2.4 Account page visually resembles the real site's screenshots (profile card + rarity-coloured item grid, no layout breakage) — e6ebecf
- [x] 2.5 Nickname edit persists across reload — e6ebecf
- [x] 2.6 Sell and Sell all both work and visibly update grid/balance — e6ebecf

### Phase 3: Site-wide nav repoint and full test coverage

#### Automated

- [x] 3.1 `npm run verify` (full suite) passes end to end — 8d66fa9
- [x] 3.2 `tests/browser/account-page.spec.js` passes — 8d66fa9
- [x] 3.3 No remaining `en/` page links to `Login_page.html?p=my_winner` — 8d66fa9

#### Manual

- [x] 3.4 "My account" nav link works from at least two different pages — 8d66fa9
- [x] 3.5 End-to-end flow (open case → win item → My Account → see it → sell it → balance updates) feels coherent — 8d66fa9
