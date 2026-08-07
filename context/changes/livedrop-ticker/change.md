---
change_id: livedrop-ticker
title: Drive the live-drop ticker from local data and stub the dead socket
status: implementing
created: 2026-08-04
updated: 2026-08-07
archived_at: null
---

## Notes

Roadmap S-09. window.__livedrop carries seed rows and __livedropSocket connects to key-drop.io:3001 (222 references across en/), which is dead — so the ticker shows frozen rows on every page. Purely cosmetic but the most conspicuous remaining break in the 1:1 illusion. Needs only F-01, so highly parallel.
