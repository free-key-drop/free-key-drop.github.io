---
change_id: item-inspect-view
title: Add an item-inspect popup for case contents and inventory items
status: implementing
created: 2026-08-09
updated: 2026-08-09
archived_at: null
---

## Notes

Title: New "inspect" popup showing an item's value/details, matching keydrop's own visual style

Context from user's notes (raw, Polish):
- "każdy item powinien mieć podstronę taki 'inspect' jak sie kliknie ile jest wart itd itd taki sam styl tej strony jak strona z skrzynia keydropa. Może to być w sumie popup jakiś albo podstrona" — every item should have an "inspect" view when clicked, showing its value etc., in the same visual style as keydrop's own case page. Could be a popup or a subpage.

This is change #12, the last of the 12-item backlog and the only genuinely new feature rather than a bug fix — deliberately sequenced last.

**Scope confirmed with the user**: a popup (not a separate page), covering two surfaces: the case-contents grid (the list of possible drops shown before opening a case) and the inventory page (items already owned). Not the post-open reveal panel — that's rendered by the untouched third-party case bundle and would need riskier interception work; explicitly deferred.

**Research findings (2026-08-09):**
- No item-detail modal exists anywhere in the archive to adapt — confirmed by an exhaustive search of every `en/` page and every bundle. This is genuinely new UI.
- The case-contents grid's item cards are already real `<a href="/skins/product/{slug}">` links (skins) or `<a href="#">` no-ops (game keys) — clicking one today either 404s offline or does nothing. This is an actually-broken interaction, not just a missing feature, matching this project's established "dead link → intercept the click" pattern (`post-open-profile-link`, `post-open-upgrader-prompt`).
- The inventory page's item cards (`kd-account.html`, project-owned code) have no click handler at all today — only the Sell button is wired.
- Every item object already carries everything a detail view needs — full title, price, rarity color, wear/condition, drop chance (`pfPercent`) — no new data capture required, purely a UI addition.
- The site already loads MicroModal (`web/KD/static/vendor/micromodal.min.js`) on every page and has several real modal examples to copy the exact dark-theme chrome from (`.modal > .modal__overlay > .modal__container`, background `#1f1e27`, `border-radius:.75rem`) — the new popup reuses this real, already-styled skeleton rather than inventing new CSS. Rarity colors are also already defined in `simulator.js` (`RARITY_COLORS`, matching the site's own six-color palette) and can be reused directly.

Related already-implemented changes: `inventory` (S-07, owns `kd-account.html`'s item cards), `graceful-missing-art` (S-05, the existing `RARITY_COLORS` palette this reuses).
