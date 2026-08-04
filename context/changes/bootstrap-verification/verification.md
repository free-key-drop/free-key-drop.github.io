---
bootstrapped_at: 2026-06-29T20:12:00Z
starter_id: react-router
starter_name: React Router (formerly Remix)
project_name: keydrop-simulator
language_family: js
package_manager: npm
cwd_strategy: subdir-then-move
bootstrapper_confidence: verified
phase_3_status: ok
audit_command: "npm audit --json"
---

## Hand-off

```yaml
starter_id: react-router
package_manager: npm
project_name: keydrop-simulator
hints:
  language_family: js
  team_size: solo
  deployment_target: self-host
  ci_provider: github-actions
  ci_default_flow: auto-deploy-on-merge
  bootstrapper_confidence: verified
  path_taken: custom
  quality_override: false
  self_check_answers:
    typed: false
    from_official_starter: false
    conventions: false
    docs_current: false
    can_judge_agent: false
  has_auth: false
  has_payments: false
  has_realtime: false
  has_ai: false
  has_background_jobs: false
```

**Why this stack**

Solo builder working after hours on a 3-week MVP with no auth, no database, and
no backend requirements. The Keydrop Simulator is a pure frontend SPA — weighted
case draws, animations, sounds, a virtual balance in localStorage, and a hidden
admin URL — so full-stack starters (10x-astro-starter, T3, Next.js) were filtered
out as overkill. React Router v7 (`react-router`) emerged as the lead on the
custom path: it passes all four agent-friendly quality gates (typed,
convention-based, popular in training data, well-documented), ships file-based
routing conventions, and runs comfortably as a client-side-only SPA. Bootstrapper
confidence is `verified`. The original preference was `vite-react`, but that card
fails the `convention_based` gate — no baked-in folder or routing conventions; the
Socratic challenge redirected to `react-router` as the strongest React + TypeScript
alternative that passes all gates. CI is deferred; deployment is local-first with
`self-host` as the recorded target.

## Pre-scaffold verification

| Signal      | Value                                          | Severity | Notes                          |
| ----------- | ---------------------------------------------- | -------- | ------------------------------ |
| npm package | create-react-router v8.0.1 published 2026-06-22 | fresh    | resolved from cmd_template     |
| GitHub repo | not run                                        | n/a      | docs_url is https://reactrouter.com (not a GitHub URL) |

## Scaffold log

**Resolved invocation**: `npx create-react-router@latest .bootstrap-scaffold --yes --package-manager npm`
**Strategy**: scaffold into a temp directory then move files up
**Exit code**: 0
**Files moved**: 11 (`.dockerignore`, `Dockerfile`, `README.md`, `app`, `node_modules`, `package-lock.json`, `package.json`, `public`, `react-router.config.ts`, `tsconfig.json`, `vite.config.ts`)
**Conflicts (.scaffold siblings)**: none
**.gitignore handling**: append-merged — cwd had `.DS_Store`; scaffold added `.env`, `/node_modules/`, `# React Router`, `/.react-router/`, `/build/` under a `# from react-router` separator
**.bootstrap-scaffold cleanup**: deleted

## Post-scaffold audit

**Tool**: `npm audit --json`
**Summary**: 0 CRITICAL, 0 HIGH, 0 MODERATE, 0 LOW
**Direct vs transitive**: 0/0/0/0 direct of total 0/0/0/0
**Dependencies audited**: 234 total (95 prod, 140 dev, 45 optional)

Audit: 0 findings across CRITICAL, HIGH, MODERATE, and LOW. Clean tree.

## Hints recorded but not acted on

| Hint                    | Value                  |
| ----------------------- | ---------------------- |
| bootstrapper_confidence | verified               |
| quality_override        | false                  |
| path_taken              | custom                 |
| self_check_answers      | typed: false, from_official_starter: false, conventions: false, docs_current: false, can_judge_agent: false |
| team_size               | solo                   |
| deployment_target       | self-host              |
| ci_provider             | github-actions         |
| ci_default_flow         | auto-deploy-on-merge   |
| has_auth                | false                  |
| has_payments            | false                  |
| has_realtime            | false                  |
| has_ai                  | false                  |
| has_background_jobs     | false                  |

## Next steps

Next: a future skill will set up agent context (CLAUDE.md, AGENTS.md). For now, your project is scaffolded and verified — happy hacking.

Useful manual steps in the meantime:
- Review `README.md` for development and deploy instructions (run `npm run dev` to start the dev server).
- Run `git add .` and make your first commit to capture the scaffold state.
- Address audit findings per your project's risk tolerance — the full breakdown is in this log (clean tree, nothing to action).
