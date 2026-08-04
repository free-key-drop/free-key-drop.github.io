# Verification Harness — Plan Brief

> Full plan: `context/changes/verification-harness/plan.md`
> Research: `context/changes/verification-harness/research.md`

## What & Why

Add `npm run verify` so an unattended `/10x-implement` run can prove its own work. The previous change was marked `implemented` while 100 of 101 case pages were broken, because its success criteria were `grep -c` against one representative file. This change makes that failure mode impossible.

## Starting Point

Zero test tooling — no runner, no browser automation, no assertions. Two defects sit in the tree and they differ instructively: D1 (13 pages with Cloudflare script mangling) is greppable, while D2 (87 skins pages whose open endpoint isn't intercepted) is structurally invisible and fails only at runtime. One tier cannot catch both.

## Desired End State

One command runs a structural audit over `en/` plus a browser test that opens a real case, and fails loudly if either breaks. On today's tree it correctly reports D1 and D2; once the two fix changes land, it goes green.

## Key Decisions Made

| Decision              | Choice                                                   | Why (1 sentence)                                                                                  | Source   |
| --------------------- | -------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | -------- |
| Structural tier depth | Cross-file invariants, not defect snapshots               | The endpoint invariant turns D2's runtime-only class into a greppable one and survives new pages.  | Plan     |
| Browser coverage      | Sample two page types deeply; structure guarantees the rest | Game-key and skins are the only real variants — within a type, pages differ only in data — and it stays fast enough to run every time. | Plan     |
| Determinism           | Assert invariants; do not stub `Math.random`               | Balance-delta and reveal assertions catch both defects while testing the real runtime.            | Plan     |
| Audit scope           | `en/` only                                                 | The 13 other locale folders are unpatched by decision and would produce ~1300 false failures.      | Research |
| Expected state        | Harness is **red on arrival**                              | Its acceptance criterion is reporting the known defects accurately, not passing.                  | Plan     |

## Scope

**In scope:**
- Structural audit asserting six invariants across `en/`
- Playwright tests opening a case on one game-key and one skins page
- Exact balance-delta assertions and a known-red affordability test
- `npm run verify` composing both tiers

**Out of scope:**
- Fixing D1 or D2 — this change only proves they exist
- Browser-testing all 101 pages, stubbing randomness, distribution statistics
- Auditing non-English locales; CI wiring

## Architecture / Approach

Two tiers behind one command. The audit runs first (filesystem-only, sub-second) and asserts invariants including the load-bearing one: every endpoint declared anywhere in `en/` must be matched by an interception pattern in `simulator.js`. The browser tier then drives two fixture pages, seeding `localStorage` before load and asserting an item was revealed and the balance fell by exactly `price × count`.

## Phases at a Glance

| Phase                | What it delivers                                    | Key risk                                                                 |
| -------------------- | --------------------------------------------------- | -------------------------------------------------------------------------- |
| 1. Structural audit  | Invariant checks + `npm run verify` entry point       | An implementer tunes the checks until they pass, destroying the change's value |
| 2. Browser tier      | Real case-opening assertions on both page types        | Page network noise (socket.io, analytics) misread as test failure          |

**Prerequisites:** `static-serve-baseline` (F-01) — supplies the serve command and port the browser tier targets.
**Estimated effort:** Medium; roughly one session per phase.

## Open Risks & Assumptions

- **The harness must be red when it lands.** Success is "reports exactly the known defects with accurate counts", never "is green". This is the single most likely thing to be got wrong.
- The affordability test will fail until `wallet-session-integrity` (S-03) implements FR-005; it is recorded as known-red with its owning change named, not as a harness bug.
- Assumes page-level network failures can be ignored without suppressing real errors.
- `loser_id` persists in `localStorage`, so tests must clear it or assertions drift across runs.

## Success Criteria (Summary)

- `npm run verify` fails on today's tree, naming D1 (13 pages) and D2 (`/en/skins/open` unmatched).
- The `brass.html` browser test passes; the `ak-47.html` test fails with the D2 symptom rather than a harness error.
- Runtime stays short enough that running it on every implement is not a burden.
