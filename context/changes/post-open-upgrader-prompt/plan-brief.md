# Post-Open Upgrader Prompt — Plan Brief

> Full plan: `context/changes/post-open-upgrader-prompt/plan.md`
> Research: `context/changes/post-open-upgrader-prompt/research.md`

## What & Why

After opening a case, two "upgrade this item" links are shown — both broken. A generic "Upgrade all" button targets a malformed URL that only worked on the live site's server routing. A per-item link on the win popup targets the real, dead `key-drop.com` — an actual attempted live-site navigation. Neither is visible to the simulator's existing interception, since both are plain link clicks, not the network calls it patches.

## Starting Point

Both links exist and render correctly — they're just wired to the wrong destination. Separately, the real upgrader page already has a fully working "arrive with an item pre-selected" mechanism (`?item=<id>`) — it's shipped in the real bundle, not something to invent. It's just never been pointed at correctly, and one type mismatch (`loser_id` stored as a number, compared as a string) would silently defeat it even once the link is fixed.

## Desired End State

Clicking either upgrade link after winning a case takes you to the real local upgrader page. Clicking a specific item's own link lands you there with that item already checked and staked, ready to go — not just a working link, but the actual promised behavior.

## Key Decisions Made

| Decision | Choice | Why (1 sentence) | Source |
| --- | --- | --- | --- |
| "Upgrade all" scope | Match real behavior exactly (no pre-stake, it never had an item id) | Don't fabricate a capability the real site never had | Research/Plan |
| Pre-stake fix | Included (the one-line type fix) | The mechanism is real and shipped; skipping it would leave the fix cosmetic | Research |
| Both buttons fixed | Yes, one shared mechanism | Both broken the same way, for related reasons | Research |
| Fix mechanism | Delegated click handler in simulator.js | Exact precedent already exists (`wireLoserOpenButton`) for this exact class of dead-link problem | Plan |
| Test depth | Full real end-to-end | Proves the whole chain works, matches how this project already tests case-opening flows | Plan |
| Static audit check | Not added | The click-handler fixes the symptom regardless of the raw href; the browser test is the real proof | Plan |

## Scope

**In scope:**
- One delegated click handler in `simulator.js` catching both broken link shapes
- The `String(loser_id)` fix so pre-staking actually works
- Full end-to-end browser test coverage

**Out of scope:**
- Making "Upgrade all" pre-stake multiple items (not real behavior)
- Touching the header's already-working "UPGRADER" nav link
- A static audit.js check (redundant given the fix's nature)

## Architecture / Approach

One new function, `wireUpgradeLinks()`, matches the exact shape of the existing `wireLoserOpenButton()` — a document-level delegated click listener that intercepts before native navigation, inspects the clicked anchor's *resolved* href (which cleanly distinguishes the two broken shapes from the header's already-correct link), and redirects to the real local upgrader URL, carrying the item id through when present.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Fix both broken upgrade links | Click handler + type fix + full test coverage | Making sure the matcher doesn't accidentally catch the header's working nav link |

**Prerequisites:** None — builds entirely on existing `simulator.js` infrastructure and the already-shipped upgrader bundle mechanism.
**Estimated effort:** ~1 session, single phase.

## Open Risks & Assumptions

- None outstanding — research fully recovered the real bundle's pre-selection mechanism and confirmed the exact type-mismatch bug via direct code reading, not inference.

## Success Criteria (Summary)

- Both post-open upgrade links work — real navigation to the real local page.
- The per-item link actually pre-stakes the won item, matching what it visually promises.
- The header's existing upgrader link is completely unaffected.
