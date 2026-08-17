# Upgrader Skins-Only Catalogue — Plan Brief

> Full plan: `context/changes/upgrader-skins-only/plan.md`

## What & Why

The upgrader's target list (what you can upgrade into) mixes in 158 game titles alongside real CS:GO skins — the user's complaint that "there shouldn't be games" is correct. Root cause: the one-time script that generated this list pulled from both game-key and skin case tables, with no filter.

## Starting Point

The *stake* side (your own items) is already correctly skins-only — that part isn't broken. Only the target catalogue, a small committed static file, needs regenerating from a corrected source-directory list.

## Desired End State

The upgrader's target catalogue contains only CS:GO skins. Everything else about the upgrader (staking, chance formula, settlement) is unaffected.

## Key Decisions Made

| Decision | Choice | Why (1 sentence) | Source |
| --- | --- | --- | --- |
| Fix location | The generator script + regenerated static file, not a runtime filter | The data shouldn't have been generated this way in the first place; fixing the source is cleaner than filtering wrong data at request time | Plan |

## Scope

**In scope:** Trim the catalogue generator's source directories to skins only, regenerate and commit the output file.

**Out of scope:** The stake side (already correct), the chance formula, settlement logic — all untouched.

## Architecture / Approach

One script edit (`scripts/build-upgrade-catalogue.js`), one regenerated committed file (`upgrade-catalogue.js`).

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Trim + regenerate | Skins-only target catalogue | Low — mechanical regeneration from an already-working script |

**Prerequisites:** None.
**Estimated effort:** Trivial — one short session.

## Open Risks & Assumptions

- None of note.

## Success Criteria (Summary)

- Zero game titles appear anywhere in the upgrader's target catalogue
- Staking and completing upgrades still work exactly as before
