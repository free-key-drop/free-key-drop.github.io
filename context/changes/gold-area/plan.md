# Gold Area Implementation Plan

## Overview

Make `Gold.html` render correctly, show the player's gold balance, and respond to its promo-code form locally instead of calling dead endpoints. This is roadmap **S-11**, covering FR-023.

It is deliberately the smallest slice in the roadmap. The page's real purpose was selling gold for money, which is permanently out of scope, so the honest ceiling is a page that works and does not error.

## Current State Analysis

`Gold.html` carries no case data, no drop table, and no spinner — it does not load the `loser` bundle at all (`grep -c '__loser'` returns 0). Its only interactive surface is a promo-code form:

```js
__promoCode = {
  useRecaptcha: false,
  endpoints: { submit: '.../en/Api/activation_code',
               history: '.../en/Api/promocode_history' },
  callbacks: { updateBalance() { balance() } }, …
}
```

Both endpoints were account-bound server APIs, and the archive contains no code list, so any local behaviour here is invented by definition.

The page also carries the same dead `key-drop.io:3001` socket as every other page.

## Desired End State

The page renders with correct styling and a visible gold balance, the promo-code form gives an immediate local response instead of hanging on a dead endpoint, and nothing on the page attempts a network call that fails.

### Key Discoveries:

- No `__loser`, no `__case`, no spinner bundle — there is genuinely no game mechanic on this page.
- `useRecaptcha: false`, so no captcha obstacle.
- **The same `__promoCode` block appears on `Daily_free.html` and `skin-changer.html`**, so handling it once covers three pages.
- The gold balance this page exists to display is introduced by `daily-free-case` (S-10).
- The dead socket is addressed separately by `livedrop-ticker` (S-09).

## What We're NOT Doing

- Not implementing gold purchase, payment, or any real-money funnel — permanently out of scope.
- Not making gold spendable.
- Not building a promo-code economy; codes grant nothing of consequence.
- Not fixing the shared dead socket here — that is S-09.

## Implementation Approach

Route the two promo-code endpoints through the existing interception layer so they answer immediately and locally, and surface the gold balance using the display path established by S-10. Because the promo-code block is shared, the interception is written once and benefits three pages.

## Critical Implementation Details

**Promo-code behaviour is invented, like the daily-case distribution.** The archive holds no codes. Whatever is chosen — a fixed small list, or a blanket "invalid code" response — should be defined in one place and commented as local invention, not presented as replicated behaviour.

**Do not let a promo code mint points.** The admin panel is the sanctioned way to change balances. A code that credits the wallet creates a second, undocumented balance-granting path and undermines the point of the admin panel.

---

## Phase 1: Local promo-code handling and gold display

### Overview

Answer the promo-code endpoints locally and show the gold balance.

### Changes Required:

#### 1. Promo-code endpoint interception

**File**: `public/keydrop/simulator.js`

**Intent**: Make the promo-code form respond instantly and locally on all three pages that carry it.

**Contract**: `Api/activation_code` and `Api/promocode_history` are routed through the existing interception layer. `activation_code` returns a well-formed rejection for unrecognised codes, and `promocode_history` returns an empty history rather than failing. Responses match the shapes the promo-code chunk expects so the form renders its own states rather than erroring. No promo code grants points or gold.

#### 2. Gold balance on the page

**File**: `public/keydrop/simulator.js`

**Intent**: Give the gold area something true to show.

**Contract**: The gold balance introduced by `daily-free-case` (S-10) is displayed on this page through the same refresh path used elsewhere, so it stays consistent with the header display.

### Success Criteria:

#### Automated Verification:

- Loading `Gold.html` issues no request to `key-drop.com`
- Submitting a promo code returns a local response without a network call
- The promo-code form renders a rejection state rather than an error state
- Promo-code history renders an empty state rather than failing
- No promo code changes the points or gold balance
- The displayed gold matches the stored gold value
- The same promo-code behaviour holds on `Daily_free.html` and `skin-changer.html`

#### Manual Verification:

- The page renders with correct styling and no visible broken regions
- Submitting a code gives immediate, sensible feedback
- The gold figure matches the header

**Implementation Note**: Runs unattended — `npm run verify` is the gate. Report, do not pause. If a success criterion cannot be met, stop and say why rather than weakening the criterion.

---

## Testing Strategy

Verified through `verification-harness` (F-02). The assertions are mostly negative — no network calls, no balance changes, no error states — which suits a page whose success condition is "behaves correctly and does nothing surprising".

### Manual Testing Steps:

1. Load `Gold.html`; confirm styling and no broken regions.
2. Submit any promo code; confirm an immediate local rejection.
3. Confirm balances are unchanged.
4. Repeat on `Daily_free.html` to confirm the shared handling works.

## Performance Considerations

None.

## Migration Notes

No migration; no persisted state is added.

## References

- Related research: `context/changes/gold-area/research.md`
- Prerequisite: `context/changes/daily-free-case/plan.md` — supplies the gold balance
- Interception routing: `context/changes/skins-cases-open/plan.md`
- Shared dead socket handled by: `context/changes/livedrop-ticker/plan.md`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles.

### Phase 1: Local promo-code handling and gold display

#### Automated

- [x] 1.1 `Gold.html` issues no request to `key-drop.com` — 7b6d46b
- [x] 1.2 Promo-code submission returns a local response — 7b6d46b
- [x] 1.3 Form renders a rejection state, not an error state — 7b6d46b
- [x] 1.4 Promo-code history renders an empty state — 7b6d46b
- [x] 1.5 No promo code changes points or gold — 7b6d46b
- [x] 1.6 Displayed gold matches the stored value — 7b6d46b
- [x] 1.7 Same behaviour holds on `Daily_free.html` and `skin-changer.html` — 7b6d46b

#### Manual

- [x] 1.8 Page renders correctly with no broken regions — 7b6d46b
- [x] 1.9 Code submission gives immediate sensible feedback — 7b6d46b
- [x] 1.10 Gold figure matches the header — 7b6d46b
