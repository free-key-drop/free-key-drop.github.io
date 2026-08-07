---
change_id: daily-free-case
title: Open the daily free case and add gold currency
status: implementing
created: 2026-08-04
updated: 2026-08-07
archived_at: null
---

## Notes

Roadmap S-10. Daily_free.html carries its own 22-item table under window.__loser (gold awards 5-500, endpoint Free_money/odbierz, price 0) — it does NOT use __case, which is why an earlier check missed it. Items carry no pfPercent, so the distribution must be chosen. Introduces gold as a second currency the wallet does not model. Its images (/web/assets/daily-case/) are missing entirely.
