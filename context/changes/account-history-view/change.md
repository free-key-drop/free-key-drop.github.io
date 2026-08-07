---
change_id: account-history-view
title: Permanent item history on My Account, with real triangle-pattern background chrome
status: implementing
created: 2026-08-07
updated: 2026-08-07
archived_at: null
---

## Notes

Follow-up to `my-account-page`. User feedback after seeing the rebuilt kd-account.html: the "Your Items" grid should never lose an item just because it was sold or staked into an upgrade — it should show the full permanent history, matching the real site's "RECEIVED"/"UPGRADE" badges per card. Also asked for the decorative triangle background effect visible on the real site.

Investigated 2026-08-07:
- The real site's triangle decoration is a genuine local asset: `class="triangles"` SVG (`public/keydrop/en/Login_page.html:1180-1229`), CSS rule at `public/keydrop/web/KD/scss/index-d8649c668b.css` (`.triangles{...fill:hsla(0,0%,100%,.05)}`). Real, local, zero network — reusable verbatim.
- `kd_history` (simulator.js) currently only gets entries from case-opens (points) and the daily free case (gold). The upgrader (`handleUpgrade`, simulator.js:1560+) never calls `appendHistoryRecord` at all — a won upgrade target item is added to `kd_inventory` but has no permanent history record, and consumed stake items just vanish from inventory with no trace. Selling (`handleSell`/`handleSellAll`) also only mutates `kd_inventory`; the corresponding history entry (if any) is never marked as sold.
- To show accurate per-item status (held / sold / staked-into-upgrade) permanently, history entries need a one-time-settable `disposition` field (not removing the append-only guarantee — the original award facts never change, this only ever gets set once per entry) plus: the upgrader must start writing a history entry for won target items, and both sell and upgrade-stake-consumption must mark the matching pre-existing history entry's disposition.

Not yet planned — `/10x-plan account-history-view` is next.
