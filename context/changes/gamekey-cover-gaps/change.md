---
change_id: gamekey-cover-gaps
title: "Investigated: missing game covers already render gracefully, no fix needed"
status: implemented
created: 2026-08-09
updated: 2026-08-09
archived_at: null
---

## Notes

Title: Verify missing game covers (FIFA 19, GTA V, Mass Effect, etc.) show a graceful fallback, not a broken image — closed without a code change

Context from user's notes (raw, Polish):
- "dalej są niektóre gry bez miniatur np. Fifa 19, grand theft auto v, mass effect itd. To jest w skrzyniach z grami" — some games still have no thumbnails, e.g. FIFA 19, GTA V, Mass Effect etc. — in the game-key cases.

This is change #11 of the 12-item backlog. CLAUDE.md flags this exact gap as measured and **permanent**: 152/158 game covers and 198/1743 skin icons are absent because the origin CDN is dead, `image-recovery` (S-13) already tried to recover what public sources still had, and `graceful-missing-art` (S-05) is the deliberate, permanent fallback for the residue — CLAUDE.md explicitly forbids adding any remote image URL as a runtime fallback for this.

**Investigated 2026-08-09, no code change needed — closing without a plan.** Verified live in-browser on `rival.html` (which carries all three of the user's named titles) and `champion.html`:

- Every missing cover — including FIFA 19, GRAND THEFT AUTO V, MASS EFFECT 2, PLAYERUNKNOWN'S BATTLEGROUNDS, and RANDOM KEY, checked directly — renders as a styled, rarity-coloured card with the real title visible, both in the case reel and in the "Case contents" grid. Screenshotted and confirmed visually, not just asserted from code.
- A full sweep of every `<img>` element on `rival.html` (280 elements) found **zero** images with a real (non-empty) `src` that failed to load (`naturalWidth === 0`) — no broken-image icons anywhere on the page. The apparent "broken" candidates were all lazy-loaded carousel images with an intentionally empty `src` pending scroll, not failures.

Conclusion: the exact titles the user named already render exactly as `graceful-missing-art` (S-05) was designed to make them look — a real title on a rarity-coloured card, not a blank or broken image. There is no missing fallback treatment to fix here; the only way to make these specific covers show a real photo would be sourcing new remote artwork, which CLAUDE.md rules out (`image-recovery`/S-13 already exhausted the available public sources; "missing assets are permanent"). Closed with no code diff.
