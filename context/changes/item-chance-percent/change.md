---
change_id: item-chance-percent
title: Fix "Chance NaN%" on the spin reveal card and win results panel
status: implemented
created: 2026-08-08
updated: 2026-08-08
archived_at: null
---

## Notes

User-reported: after a case finishes spinning, the winner spotlight card and the multi-roll
results panel show "Chance NaN%" for every item, on every case (game-key and skins alike).

Root cause traced directly in the compiled bundle
(`web/KD/jsm/case.889fc8cb8525e49ba5f7.bundle.js`): the winner-spotlight component (`vt`)
destructures `data.winPercent`, and the win-results-panel component reads `f[t].winPercent`
(`f` = the awarded items array from the `/open` response). Neither the archived page data nor
`simulator.js` ever sets a `winPercent` field — every item only ever carries `pfPercent`.

The static "Cases Contents" listing further down each case page is unaffected — that component
reads `pfPercent` directly and already renders real percentages correctly. This is why the bug
is easy to miss: the page *looks* right until you actually open a case.

`window.__case.items` items already carry a correct, item-specific `pfPercent` (confirmed on
`en/skins/category/ak-47.html`: 32/32 items had a valid `pfPercent`, and each item's single
`pf[]` variant's `odds` already equals the item's own `pfPercent` — no aggregation needed).
`simulator.js`'s `handleOpen` draws winners from `window.__case.items` and does
`Object.assign({}, won, {...})`, so patching the `__case` property setter (where `cover`/`icon`/
`photo` are already localized per item, `simulator.js` ~line 630) to also copy
`winPercent: item.pfPercent` should fix both the spotlight card and the results panel in one
place, without touching the compiled bundle.

Out of scope: `window.__loser` (Daily free case) items have no `pfPercent` either, but
`Daily_free.html` never renders a "Chance" label anywhere in its bundle — confirmed by grep. No
user-visible NaN there, so left untouched.
