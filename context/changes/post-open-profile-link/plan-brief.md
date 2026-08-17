# Post-Open Profile Link — Plan Brief

> Full plan: `context/changes/post-open-profile-link/plan.md`

## What & Why

Every case page's post-open reveal panel shows "You can withdraw these items in your profile," with "profile" as a real, clickable link. Clicking it hard-errors — it points at `/panel/profil?p=my_winner`, a route that never existed in this static mirror.

## Starting Point

Same defect class and same fix shape as the just-shipped `post-open-upgrader-prompt`: a plain anchor navigation invisible to `simulator.js`'s interception. `/keydrop/kd-account.html` already exists as the real local destination.

## Desired End State

Clicking "profile" on any case page lands on the real local My Account page instead of hard-erroring.

## Key Decisions Made

| Decision | Choice | Why (1 sentence) | Source |
| --- | --- | --- | --- |
| Mechanism | New small function, same click-handler pattern | Matches this codebase's one-function-per-defect-class convention | Plan |
| Tip wording | Leave "withdraw" copy as-is | Only fix the destination, matching how similarly-imprecise real-site copy was left alone elsewhere | Plan |
| Scope | Both skins and game-key pages (101 total) | The dead route appears on all of them, via two different sources that resolve to the same href | Plan |

## Scope

**In scope:** One new click-handler function, full end-to-end test coverage on both page types.

**Out of scope:** Rewording the tip text, merging with the upgrade-link handler.

## Architecture / Approach

`wireProfileLink()`, structurally identical to the just-added `wireUpgradeLinks()` — matches by resolved `.href` pathname, redirects to `/keydrop/kd-account.html`.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Fix the dead profile link | Click handler + tests on both page types | None significant — small, well-precedented fix |

**Prerequisites:** Builds on `my-account-page` (the redirect target) and the `wireUpgradeLinks()` precedent from `post-open-upgrader-prompt`.
**Estimated effort:** ~1 session, single phase.

## Open Risks & Assumptions

None outstanding.

## Success Criteria (Summary)

- The "profile" link works on every case page instead of hard-erroring.
