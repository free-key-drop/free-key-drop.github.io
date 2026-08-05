---
change_id: gamekey-cases-open
title: Fix case opening on the 14 game-key pages
status: implementing
created: 2026-08-04
updated: 2026-08-05
archived_at: null
---

## Notes

Roadmap S-02. Root cause is known: 13 of 14 pages still carry Cloudflare Rocket Loader type="<token>-text/javascript" mangling so keydrop's own bundles never execute. Tokens differ per page (17+ distinct). Fix must use a generic [a-f0-9]+ pattern — any token list will miss pages again.
