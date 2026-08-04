---
date: 2026-08-04
researcher: Claude (Opus 5)
git_commit: 5354dc8
branch: main
repository: free-key-drop.github.io
topic: "Whether the daily free case is simulatable, and what gold currency requires"
tags: [research, codebase, daily-free, gold, loser, second-currency]
status: complete
last_updated: 2026-08-04
last_updated_by: Claude (Opus 5)
---

# Research: Daily free case (S-10)

## Research Question

Does the daily free case have usable data in the archive, and what does awarding gold require that the wallet does not already do?

## Summary

**Correction to an earlier read.** A first pass concluded this page had no drop table, because it searched for `__case` and `pfPercent` — the pattern every other case page uses. The daily free case uses a *different* global with a different shape, and it does carry a complete item list. No data needs inventing.

What it does introduce is a **second currency**. Every award is denominated in GOLD, which the wallet does not model at all.

## Detailed Findings

### The data is present, under `window.__loser`

```js
__loser = {
  type: 'free',
  endpoint: 'Free_money/odbierz',
  maxRowCount: 1,
  id_cat: 0,
  price: 0,
  price_from: "pkt",
  itemImgSize: 'cover',
  bgImg: '/web/KD/static/images/loser-item-bg.jpg',
  items: [
    {"id":50,"title":"5","subtitle":"GOLD","itemImg":"/web/assets/daily-case/3a.jpg","color":"gold"},
    {"id":51,"title":"10","subtitle":"GOLD", … },
    … 22 items total …
  ]
}
```

Award values observed: 5, 10, 15, 20, 25, 50, 100, 150, 200, 250, 300, 500 GOLD (22 entries in total).

`price: 0` confirms it costs nothing; `maxRowCount: 1` means a single reel, no multi-roll.

### No weights — the one thing that must be chosen

The items carry **no `pfPercent`**. Unlike the 101 paid cases, whose weights are embedded and sum to ~100%, the daily case's distribution lived server-side and was never captured. A distribution must therefore be selected rather than replicated.

This is the only place in the project where invented data is unavoidable, and it should be recorded as such.

### Gold is a currency the wallet does not have

`simulator.js` models one balance (`kd_balance`, points/PLN). Gold appears nowhere in it. Supporting evidence that keydrop treats gold as a real parallel currency:

- the jQuery balance hook already returns a `coin: 0` field (`simulator.js:196`),
- archived pages reference a `fetchAndUpdateCoinBalance()` alongside `updateBalanceNumbers()`,
- `Gold.html` exists as a dedicated area for it.

### Page mechanics to work around

`window.__loserImplementation` supplies:

- `onEnter()` — opens a `captchafree-modal` and returns `false`, i.e. the flow is gated behind a captcha modal by default;
- `onError(response)` — re-opens that modal when `response.recaptcha` is set, otherwise scrolls to an explainer section;
- `renderSingleWinModal()` — renders the win, branching on `loserService.state.context.case.type`.

`__promoCode` on the same page sets `useRecaptcha: false`, so the captcha gate is configuration, not a hard requirement.

The page loads the `loser` bundle — the same spinner used by paid cases — so the animation path is already proven by S-01 and S-02.

### Artwork is entirely absent

Every item points at `/web/assets/daily-case/3a.jpg`, and **`web/assets/daily-case/` does not exist** in the archive. All 22 items will fall back to placeholders, making this slice dependent on `graceful-missing-art` (S-05) for a decent appearance. Note the fallback will need to render an *amount* ("500 GOLD"), not a skin name.

## Code References

- `public/keydrop/en/Daily_free.html` — `__loser`, `__loserImplementation`, `__promoCode`
- `public/keydrop/web/KD/jsm/loser.88010ece7520f3c53375.bundle.js` — the shared spinner bundle
- `public/keydrop/simulator.js:196` — the existing `coin: 0` field in the balance payload
- `context/changes/graceful-missing-art/plan.md` — the placeholder path all 22 items depend on
- `context/changes/wallet-session-integrity/plan.md` — the balance-display pattern gold extends

## Architecture Insights

- **The earlier miss is instructive**: "no drop table" was concluded from the absence of one specific global. Secondary pages in this archive use different globals for the same concept, so per-page inspection beats pattern-matching.
- **Gold should be modelled as a sibling of points, not a variant.** Both are balances, but only points can buy cases and stake upgrades; conflating them would let gold be spent where the real site does not allow it.
- **This is the project's only unavoidable invented data.** Everything else replicates captured values; the gold distribution cannot.

## Open Questions

1. **What distribution should the 22 gold awards use?** Owner: builder. Block: no — a value-weighted curve (small awards common, large awards rare) is the plausible default and matches how the real page presents rarity.
2. **Should the daily case enforce a real once-per-day cooldown?** Owner: builder. Block: no.
