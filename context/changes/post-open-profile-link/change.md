---
change_id: post-open-profile-link
title: Fix the dead "profile" link in the post-open reveal panel's tip text
status: implementing
created: 2026-08-08
updated: 2026-08-08
archived_at: null
---

## Notes

the "profile" link in the post-open reveal panel's tip text points at a dead /panel/profil?p=my_winner route and hard-errors; should redirect to kd-account.html instead, same pattern as the upgrader link fix

Found 2026-08-08 while testing the just-shipped post-open-upgrader-prompt fix. Confirmed live in-browser: every case page's post-spin reveal panel shows a "tip" line — "You can withdraw these items in your [profile](/panel/profil?p=my_winner)," — rendered as a real, styled, clickable `<a href="/panel/profil?p=my_winner">profile</a>`. Clicking it hard-errors (navigates to a genuinely nonexistent local path — the mirror has no `panel/` directory anywhere). Present on all 101 case pages (`grep -rl "panel/profil?p=my_winner" public/keydrop/en/category public/keydrop/en/skins/category` → 101), unlike the upgrader links which were skin-only.

This is the same dead route (`/panel/profil?p=my_winner`) that originally motivated the `my-account-page` investigation — it shows up in (at least) two places: the site nav "My account" link (already fixed by `my-account-page`) and this reveal-panel tip text (not yet fixed). `/keydrop/kd-account.html` already exists as the real local equivalent and is exactly where this should redirect to.

Same defect class and same fix shape as `post-open-upgrader-prompt`: a plain anchor navigation, invisible to `simulator.js`'s fetch/XHR/`$.ajaxPrefilter`-only interception, fixable via a delegated click handler (`wireLoserOpenButton()`/`wireUpgradeLinks()` precedent) rather than patching 101 individual pages.
