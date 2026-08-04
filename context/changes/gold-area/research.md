---
date: 2026-08-04
researcher: Claude (Opus 5)
git_commit: 5354dc8
branch: main
repository: free-key-drop.github.io
topic: "What the gold area page actually contains and how much of it can be simulated"
tags: [research, codebase, gold-area, promocode, secondary-page]
status: complete
last_updated: 2026-08-04
last_updated_by: Claude (Opus 5)
---

# Research: Gold area (S-11)

## Research Question

What is on `Gold.html`, and how much of it is authentic behaviour worth replicating?

## Summary

Very little. This is the thinnest slice in the roadmap, and the research exists mainly to establish that honestly rather than to discover richness.

`Gold.html` carries **no case data, no drop table, and no spinner** — it does not even load the `loser` bundle. Its only interactive surface is a promo-code form whose endpoints were account-bound server APIs. There is no captured behaviour to replicate, only a page to make render correctly and stop calling dead hosts.

## Detailed Findings

### What the page has

`window` globals present: `__promoCode`, `__livedrop`, `__livedropService`, `__livedropSocket`, `__socket`, `__url`, `__userInitialData`, `__recaptchaApiKey`, plus asset-cache versions.

Notably **absent**: `__loser`, `__case`, and the `loser` bundle. Confirmed: `grep -c '__loser' en/Gold.html` returns `0`.

### The promo-code surface

```js
__promoCode = {
  prepaidLink: '.../en/panel/profil?p=payment',
  useRecaptcha: false,
  showCounter: true,
  endpoints: {
    submit:  '.../en/Api/activation_code',
    history: '.../en/Api/promocode_history'
  },
  callbacks: { updateBalance() { balance() } },
  lang: { … 'PROMOCODE!', 'Use the code to get the bonus!' … }
}
```

Both endpoints were account-bound: a real promo code was validated against a real account server-side. There is no code list in the archive, so any local behaviour is necessarily invented — a code either always works, never works, or matches a locally-defined list.

`useRecaptcha: false` means no captcha obstacle.

### Shared infrastructure

The page carries the same dead `key-drop.io:3001` socket as everything else, addressed by `livedrop-ticker` (S-09), and the same promo-code block appears on `Daily_free.html` and `skin-changer.html` — so whatever is done here applies to three pages at once.

### What "gold area" means

The page is the destination for the gold currency introduced by `daily-free-case` (S-10). Its practical value in the simulator is showing a gold balance and not erroring, rather than replicating a purchase funnel that only ever existed to take real money.

## Code References

- `public/keydrop/en/Gold.html` — `__promoCode`, no `__loser`, no case data
- `public/keydrop/en/Daily_free.html`, `public/keydrop/en/skin-changer.html` — the same `__promoCode` block
- `public/keydrop/web/KD/jsm/promoCode.db9208f352f8f95c638e.chunk.js` — the promo-code chunk (19KB)
- `context/changes/daily-free-case/plan.md` — introduces the gold balance this page displays

## Architecture Insights

- **Not every page in the archive is worth full fidelity.** This one's real function was selling gold for money — explicitly and permanently out of scope. Making it render cleanly and show a balance is the honest ceiling.
- **The promo-code block is shared across three pages**, so treating it once here covers `Daily_free.html` and `skin-changer.html` too.

## Open Questions

1. **Should promo codes do anything, or just respond cleanly?** Owner: builder. Block: no — a small locally-defined code list is a reasonable flourish, but responding "invalid code" without a network call satisfies the requirement.
