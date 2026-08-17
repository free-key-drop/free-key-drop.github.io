# Upgrader Target Validation Message — Plan Brief

> Full plan: `context/changes/upgrader-target-validation-bug/plan.md`

## What & Why

Staking a cheap item against an expensive upgrader target shows "You can't upgrade to a cheaper skin" — backwards and confusing, since that's exactly what an upgrade is. Research found the real cause: the bundle shows this one message for two different, unrelated failure reasons, and it's only accurate for one of them.

## Starting Point

The upgrade chance formula, `minMultiplier`, and `minChance` are all already correct (recovered verbatim from the archive). The bug is purely a wording problem in a locally-editable lang table, not a logic bug — confirmed by walking through the exact failing case (stake 5 vs. target 5000: chance 0.0009, below the 1% floor, wrongly reported as "cheaper").

## Desired End State

Both failure cases — a genuinely too-cheap target, and a target so expensive the chance drops below the minimum — show an accurate message: "This upgrade isn't available for this target."

## Key Decisions Made

| Decision | Choice | Why (1 sentence) | Source |
| --- | --- | --- | --- |
| Message wording | "This upgrade isn't available for this target" | Confirmed with the user — true for both failure reasons without needing to distinguish them | Plan (user-confirmed) |
| Distinguish the two failure reasons? | No — one shared, accurate message | The bundle's internal check that would need patching to tell them apart is unexposed, minified, closure-internal code this project's established pattern avoids touching | Plan |

## Scope

**In scope:** One string change in `Upgrader.html`'s local lang table.

**Out of scope:** The chance formula, `minMultiplier`/`minChance` values, `handleUpgrade`'s server-side logic (already correct) — none of these change.

## Architecture / Approach

One file, one line: `Upgrader.html`'s `notifications.invalidSelection.defaultMessage`.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Reword the message | Accurate error text for both failure cases | Very low — single string, no logic touched |

**Prerequisites:** None.
**Estimated effort:** Trivial — one short session.

## Open Risks & Assumptions

- None of note — this is a self-contained text fix with no dependency on anything else in the backlog.

## Success Criteria (Summary)

- The upgrader never claims a target is "cheaper" when it isn't
- Both real failure cases (too-cheap target, chance-floor case) show the same accurate message
