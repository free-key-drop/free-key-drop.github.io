---
change_id: static-serve-baseline
title: Serve the keydrop mirror standalone and drop the unused React scaffold
status: impl_reviewed
created: 2026-08-04
updated: 2026-08-05
archived_at: null
---

## Notes

Roadmap F-01. Removes the unused React Router scaffold in app/, gives the mirror a plain static serve command, and reworks the Dockerfile which currently builds the React app being deleted. Unlocks F-02 (Playwright needs a stable serve target).
