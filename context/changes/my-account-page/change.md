---
change_id: my-account-page
title: Wire up the real My Account page (profile + inventory) at Login_page.html?p=my_winner
status: implementing
created: 2026-08-07
updated: 2026-08-07
archived_at: null
---

## Notes

Discovered 2026-08-07: the site's own nav has a "My account" link to `Login_page.html?p=my_winner` — a real, unbuilt page that combines profile info (avatar, nickname, trade URL, balance) with the item grid (Sell All / Upgrade All, Steam-styled skin cards, tabs for Deposit/Free Gold/Affiliate System/Support/Settings). User has live-site screenshots of what it should look like.

It currently always renders "You're not logged in" because, unlike every case page, it was never touched by any roadmap slice: no `simulator.js` injected, `var LOGIN = 0` never patched to 1, and it still carries the same Cloudflare Rocket Loader script-tag mangling (D1-style: `type="<hex>-text/javascript"`) that game-key pages had before `gamekey-cases-open`.

The existing `kd-inventory.html` (S-07) is a plain custom-built stand-in for this — built because nobody had wired up the real page at the time. This change is about making the authentic page work instead, so the product looks like keydrop here too, per the project's fidelity requirement.

Not on the current roadmap (`context/foundation/roadmap.md`) — this is new scope raised directly by the user after comparing the running mirror against real key-drop.com screenshots.

**Research finding (2026-08-07, see `research.md`):** no markup for this page exists anywhere in the archive, in any of the 14 locales — the real account page is server-rendered via jQuery `.load()` against PHP fragment routes (`panel/Profil/*`) that were never crawled. This is not a "fix the interceptor" job like S-01/S-02/S-12; it requires hand-authoring new UI over data that already exists locally (`kd_balance`, `kd_gold`, `kd_inventory` via `window.__simWallet`).

**Scope decisions (confirmed with user 2026-08-07):**
- Build only the account view: profile card (avatar/nickname/balance — trade URL and real Steam auth are meaningless offline, drop or stub inertly) + the item grid (Sell / Sell All), styled to match the real site's skin-card look from the user's screenshots.
- Do NOT build the 5 tabs (Deposit, Free Gold, Affiliate System, Support, Settings) — no real local behavior would back any of them; Deposit is real payment, the rest are dead ends on the live site too. Out of scope, not even placeholders.
- Replace `kd-inventory.html` outright — one inventory view. Old links/URL should redirect or the file should point to the new page so nothing breaks.
