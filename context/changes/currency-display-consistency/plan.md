# Currency Display Consistency Implementation Plan

## Overview

The inventory/account page (`public/keydrop/kd-account.html`) hardcodes a `$` symbol in front of prices that are already denominated in PLN everywhere else in the simulator (case-opening reveal, drop tables, mocked API responses). This makes the page read as USD while the rest of the site is PLN. Separately, the wallet balance shown in the corner of every page uses a generic star/dollar-sign SVG icon instead of the game's own gold-coin artwork, and the account page's gold balance uses a plain CSS circle instead of a real icon.

This plan fixes both: relabels every price on the account page from `$` to the existing `PLN` convention already used by the (untouched) case-opening bundle, and swaps the placeholder icons for the game's real gold/cash artwork.

## Current State Analysis

- **Prices are already correct PLN values.** `simulator.js` tags every mocked response `currency: 'PLN'` (`simulator.js:1178,1551,1589`), and the post-open reveal panel (rendered by the untouched case bundle) already displays the same numeric values correctly as PLN. There is no unit-conversion bug — only a mislabeled symbol on one page.
- **`public/keydrop/kd-account.html` hardcodes `$`** in four places: the "Total held value" hint (line 498), the per-item price renderer in its inline `<script>` (line 629), the "SOLD — $X" tag (line 672), and implicitly the "YOUR BALANCE" pill (line 474) which shows a bare number with no unit at all.
- **The existing PLN convention**, recovered from the case-opening bundle (`public/keydrop/web/KD/jsm/case.889fc8cb8525e49ba5f7.bundle.js`), is `<number> PLN` — a `.replace("zł", "PLN")` call turns the browser's locale-formatted zloty string into the literal suffix text `"PLN"`. This plan reuses that exact convention rather than inventing a new one.
- **The header wallet widget** is built entirely at runtime by `swapHeaderToLoggedIn()` in `simulator.js:2111-2138` (no static markup exists anywhere in `en/`, since the archive was scraped logged out). It renders a `#dollars` SVG icon for cash and a `#star` SVG icon for gold — `simulator.js:2122-2128` explicitly comments that `#star` is a stand-in "since the archive's icon sprite has no literal coin symbol." This single function runs on 107 of 111 `en/` pages, so editing it fixes every page at once.
- **Real gold/cash artwork already exists on disk** and just isn't being used for the wallet display: `public/keydrop/web/KD/static/images/gold-coin.png` (the exact icon shown in the daily-free-case gold-win popup) and `public/keydrop/web/KD/static/images/freemoney.png` (a matching cash-stack asset, same dimensions/style as the gold counterpart `freegold.png`).
- **`kd-account.html`'s gold balance pill** (`.balance-pill.gold .coin`, line 476-478) renders a plain solid-color CSS circle (`kd-account.html:187`), not an icon — a second, independent spot that should get the same `gold-coin.png` treatment for consistency with the corner widget.
- Confirmed via targeted grep across `public/keydrop/en/**`: no other page has a stray `$`/`USD` price literal — `kd-account.html` is the sole offender.

### Key Discoveries:

- `public/keydrop/simulator.js:184-204` `refreshBalanceUI()` writes bare `.toFixed(2)` numbers into every `[data-sim-bal]` / `[data-sim-gold]` element — it does not add any currency symbol itself, so the fix is entirely at the markup/template level, not in this function.
- `public/keydrop/kd-account.html:629,672` build price strings in inline JS (`price.textContent = '$' + ...`, `soldTag.textContent = 'SOLD — $' + ...`) — both are simple string-concatenation edits.
- `public/keydrop/kd-account.html:495` has a decorative `$$$` glyph on the "Sell All" button — confirmed out of scope (see below), since it's a button icon, not a displayed value.

## Desired End State

Every price and balance shown on `kd-account.html` reads in PLN (via the literal `PLN` suffix, matching the case-opening bundle's own convention) with no `$` symbol attached to any value anywhere in the mirror. The wallet balance in the corner of every page shows the daily-free-case gold coin icon next to the gold amount and the matching cash-stack icon next to the points amount, instead of the generic star/dollar SVGs. The account page's own gold balance pill shows the same coin icon instead of a plain colored circle.

Verification: grep confirms zero remaining `$` price literals in `kd-account.html`; a browser check across the account page and at least one case page confirms the new icons render and the PLN suffix appears correctly formatted.

**Deviation confirmed during Phase 2 manual verification:** the corner wallet's cash icon keeps the original `#dollars` SVG rather than switching to `freemoney.png`. Viewed at the actual ~20px rendered size, `freemoney.png` is a large dark reveal-card image (same family as `freegold.png`, built for the GOLD-item win art) with thin neon line-art — it renders as an illegible washed-out blob at icon size, not a usable small icon. No other small cash/coin/money icon exists anywhere in the archive (confirmed by listing every symbol id in `icons.svg` and every image filename under `static/images/`). The gold icon swap (`#star` → `gold-coin.png`) had no such problem — `gold-coin.png` is itself a small, tightly-cropped, high-contrast icon and renders cleanly at 20px — so it proceeded as planned.

## What We're NOT Doing

- **Not changing the gold→PLN exchange rate or any numeric value.** This is a separate, already-scoped change (`gold-to-pln-rate`) about the conversion math. This plan only changes labels and icons around numbers that are already correct.
- **Not touching the `$$$` icon on the "Sell All" button** (`kd-account.html:495`) — confirmed with the user this is a decorative button glyph, not a displayed price, and is left as-is.
- **Not adding a "PLN" text label to the header corner widget** — confirmed with the user the header stays icon + number only (no added text), since it's the tightest, most space-constrained instance of the balance display. The account page's own balance pills (which have more room and are literally labeled "YOUR BALANCE") do get the explicit PLN suffix.
- **Not touching the case-opening reveal panel** — it already renders PLN correctly via the untouched site bundle; nothing there is broken.

## Implementation Approach

Two small, independently verifiable phases against two files (`public/keydrop/kd-account.html`, `public/keydrop/simulator.js`). No data model, API contract, or numeric change — purely markup/label/icon edits, each following an existing on-disk convention rather than inventing new visual or currency-formatting logic.

## Phase 1: Currency labels on the account page

### Overview

Replace every `$` price literal on `kd-account.html` with the `PLN` suffix convention already used by the case-opening bundle, and give the "YOUR BALANCE" pill an explicit unit for the first time.

### Changes Required:

#### 1. Account page balance pills

**File**: `public/keydrop/kd-account.html`

**Intent**: The "YOUR BALANCE" pill (line 472-474) currently shows a bare number with no currency unit at all, which reads ambiguously next to the page's other (currently-`$`) values. Give it the same explicit `PLN` suffix the rest of this fix introduces, so the pill the user is looking at directly answers "what currency is this."

**Contract**: Add a static `PLN` suffix immediately after the `[data-sim-bal]` span inside the `.balance-pill` (not `.balance-pill.gold`) block, so it renders as `<number> PLN`. Do not add a suffix to the gold pill — gold is a separate currency and is out of scope for this relabeling (its icon is handled in Phase 2, its own value format is unchanged).

#### 2. Total held value hint

**File**: `public/keydrop/kd-account.html`

**Intent**: Line 498 hardcodes `$` before the total. Swap the leading `$` for a trailing ` PLN` to match the bundle's suffix convention.

**Contract**: `Total held value <strong><span data-inv="total">0.00</span> PLN</strong>` — symbol moves from prefix to suffix; the `data-inv="total"` span and its JS-driven `.toFixed(2)` population are untouched.

#### 3. Per-item price rendering

**File**: `public/keydrop/kd-account.html` (inline `<script>`, ~line 629)

**Intent**: The inventory list's per-item price string is built as `'$' + value`. Change to the suffix form.

**Contract**: `price.textContent = (parseFloat(displayItem.price) || 0).toFixed(2) + ' PLN'` — same numeric source, symbol moved to a trailing `' PLN'`.

#### 4. Sold-item tag

**File**: `public/keydrop/kd-account.html` (inline `<script>`, ~line 672)

**Intent**: Same fix pattern for the "SOLD — $X" tag shown after a sale.

**Contract**: `soldTag.textContent = 'SOLD — ' + (parseFloat(status.credited) || 0).toFixed(2) + ' PLN'`.

### Success Criteria:

#### Automated Verification:

- [ ] Structural sweep confirms no `$` price literal remains: `grep -n '\$' public/keydrop/kd-account.html` returns only the untouched `.sell-all-btn` `$$$` glyph (line 495) and no other match
- [ ] `npm run verify` passes (no regression in existing structural/browser/settlement tiers)

#### Manual Verification:

- [ ] Open `kd-account.html` in-browser with items in inventory: "YOUR BALANCE" pill shows `<amount> PLN`, "Total held value" shows `<amount> PLN`, each item's price shows `<amount> PLN`
- [ ] Sell an item and confirm the "SOLD — <amount> PLN" tag renders correctly
- [ ] Confirm the "Sell All" button's `$$$` icon is untouched (expected — out of scope)

---

## Phase 2: Wallet and gold icons

### Overview

Replace the generic star/dollar SVG icons in the corner wallet widget (every page) and the plain CSS-circle gold icon on the account page with the game's real gold-coin and cash artwork.

### Changes Required:

#### 1. Header wallet widget

**File**: `public/keydrop/simulator.js` (`swapHeaderToLoggedIn()`, ~line 2111-2138)

**Intent**: Replace the `#star` icon used for the gold amount with the real gold-coin artwork already used in the daily-free-case win popup. Keep the numeric display (bare `.toFixed(2)`, no unit text) unchanged — this widget stays icon + number only.

**Contract**: Swap the `<svg><use xlink:href="...icons.svg#star">` element for an `<img src="/keydrop/web/KD/static/images/gold-coin.png">` sized to fit the existing icon slot. The `#dollars` SVG for the cash amount is kept as-is (see the deviation note under "Desired End State" — the only candidate replacement asset is illegible at icon size). `refreshBalanceUI()` (`simulator.js:184-204`) is untouched — it only ever wrote to the number spans, not the icons.

#### 2. Account page gold pill icon

**File**: `public/keydrop/kd-account.html`

**Intent**: The `.balance-pill.gold .coin` element (line 476-478) is a plain solid-color circle defined entirely in CSS (`kd-account.html:187`), not a real icon. Replace it with the same gold-coin artwork used in Phase 2.1, for consistency between the two places a gold balance is shown.

**Contract**: Replace the empty `<span class="coin"></span>` with an `<img class="coin" src="/keydrop/web/KD/static/images/gold-coin.png">` and update the `.balance-pill.gold .coin` CSS rule (currently a fixed-size colored circle) to size the image appropriately instead of drawing a background circle.

### Success Criteria:

#### Automated Verification:

- [ ] `npm run verify` passes (no regression; sound/asset/network tiers stay green — these are local static images already on disk, no new network calls introduced)
- [ ] Structural check: `grep -c "gold-coin.png" public/keydrop/simulator.js public/keydrop/kd-account.html` each returns ≥1

#### Manual Verification:

- [ ] Load a case page (e.g. any `en/category/*.html`) in-browser: corner wallet shows the gold-coin icon next to the gold amount and the cash icon next to the points amount, both rendering (no broken image icon)
- [ ] Load `kd-account.html`: same corner widget check, plus the gold balance pill on the page itself shows the coin icon instead of a plain circle
- [ ] Spot-check one more page type (e.g. `Daily_free.html`) to confirm the header fix applies site-wide via the shared function, not just on the pages directly edited

---

## Testing Strategy

### Manual Testing Steps:

1. Open the account page with a non-empty inventory (win a couple of items first via a case page) and visually confirm every price reads `<amount> PLN`.
2. Sell one item and confirm the sold tag and updated total both read in PLN.
3. Load 2-3 different page types (a skins case page, a game-key case page, `kd-account.html`) and confirm the corner wallet icons are the real gold-coin/cash artwork on all of them, not just one.
4. Confirm no `$` sign is visible anywhere except the intentionally-untouched "Sell All" button icon.

## References

- Related prior work: `context/changes/inventory/plan.md`, `context/changes/my-account-page/plan.md` (account page precedent), `context/changes/daily-free-case/plan.md` (gold-coin.png origin)
- Currency convention source: `public/keydrop/web/KD/jsm/case.889fc8cb8525e49ba5f7.bundle.js` (`.replace("zł","PLN")`)

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands.

### Phase 1: Currency labels on the account page

#### Automated

- [x] 1.1 Structural sweep confirms no stray `$` price literal remains — f6c6286
- [x] 1.2 `npm run verify` passes — all 135 browser specs + structural audit green. The 2 stale assertions in `tests/browser/account-page.spec.js` (lines 90, 183) were updated from the literal old `$12.40`/`$9.99` format to `12.40 PLN`/`9.99 PLN` — same numeric values, format corrected to match this phase's deliberate, plan-specified display change (not "changing an asserted number" under CLAUDE.md's rule). — 43df373

#### Manual

- [x] 1.3 Account page prices/balance/total all show `<amount> PLN` — f6c6286
- [x] 1.4 Sold-item tag shows PLN correctly — f6c6286
- [x] 1.5 "Sell All" `$$$` icon confirmed untouched (out of scope) — f6c6286

### Phase 2: Wallet and gold icons

#### Automated

- [x] 2.1 `npm run verify` passes — 135/135 browser specs + structural audit, clean after the cash-icon deviation — 4891405
- [x] 2.2 `gold-coin.png` reference count check passes — 5 refs in simulator.js, 1 in kd-account.html — 4891405

#### Manual

- [x] 2.3 Corner wallet icons render correctly on a case page — confirmed on `en/skins/category/ak-47.html`: gold-coin icon renders crisply next to gold amount; cash keeps the original crisp `$` SVG (see deviation note) — 4891405
- [x] 2.4 Account page corner widget + own gold pill both show the coin icon — confirmed on `kd-account.html`: header widget and the page's own gold balance pill both show `gold-coin.png` — 4891405
- [x] 2.5 Header fix confirmed site-wide on a third page type — confirmed on `en/Daily_free.html`, same shared-function fix applies with no per-page edit — 4891405
