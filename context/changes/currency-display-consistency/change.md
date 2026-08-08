---
change_id: currency-display-consistency
title: Unify currency display to PLN across inventory, balance, and post-open results
status: implementing
created: 2026-08-08
updated: 2026-08-08
archived_at: null
---

## Notes

Title: Unify currency display to PLN across inventory, balance header, and post-open results; fix balance/gold icons

Context from user's notes (raw, Polish):
- "waluta powinna być taka sama. W inventory i przy skrzynce. Bo w inventory są usd a po otwarciu item jest w PLN. Wiec dajmy wszystko w pln" — inventory shows USD, post-open item reveal shows PLN, should all be PLN.
- "your banalce w ekwipunku powinien być PLN" — "Your balance" in inventory page should show PLN, not USD.
- "gołd w prawym górnym rogu powinien mieć emotkę tego golda co jest jak się otwiera daily free i tak samo z kasą" — the gold icon in the top-right balance area should match the gold icon used in the daily-free-case popup; same for the cash/points icon.

This is part of a larger backlog of 12 grouped follow-up changes triaged against the already-implemented roadmap (all S-01..S-13 slices are status: implemented). This is change #1 of that sequence, prioritized first because currency inconsistency is visible on every page.

Related already-implemented changes to check for existing currency-formatting helpers before inventing new ones: `inventory`, `wallet-session-integrity`, `daily-free-case`, `gold-area`.
