---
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
---

## Why this stack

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
