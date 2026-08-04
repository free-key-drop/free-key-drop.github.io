# Static Serve Baseline — Plan Brief

> Full plan: `context/changes/static-serve-baseline/plan.md`
> Research: `context/changes/static-serve-baseline/research.md`

## What & Why

The repo is scaffolded as a React Router app, but the actual product is a static keydrop mirror in `public/keydrop/` that no React code touches. This change removes the scaffold and serves the mirror directly, so the project's tooling matches what it actually is — and so the verification harness (F-02) has a stable URL to test against.

## Starting Point

`app/` is a stock one-route welcome page with zero references to the mirror. The mirror is served today only because `public/` happens to be Vite's public directory. The `Dockerfile` builds the React app and will stop working the moment `app/` is deleted. Nothing in the mirror requires compilation — it is already final HTML, CSS, and ES5.

## Desired End State

One command serves the whole site, with the mirror at `/keydrop/` and `/` landing on the English home page. No React, no Vite, no build step. The container serves the same content with the same command, so local and containerised behaviour cannot diverge.

## Key Decisions Made

| Decision                  | Choice                                       | Why (1 sentence)                                                                 | Source   |
| ------------------------- | -------------------------------------------- | -------------------------------------------------------------------------------- | -------- |
| Serving approach          | Plain static server, no build step            | The mirror is already final output, so a bundler adds ceremony and failure surface for zero gain. | Plan     |
| Root redirect location    | Moved into `public/index.html`                | Served as an ordinary file under any server, container, or host — no config to forget. | Plan     |
| Redirect target           | `keydrop/en/index.htm` directly               | `public/keydrop/` has no index file, so the old `keydrop/` target would 404.      | Research |
| Dockerfile                | Reworked to serve static, not deleted         | Keeps local and container behaviour identical instead of leaving a broken file in the tree. | Plan     |
| Mount point               | Serve `public/`, keep `/keydrop/` prefix      | 107 patched pages hardcode `/keydrop/simulator.js`; remounting breaks them silently. | Research |

## Scope

**In scope:**
- Static server dependency and rewritten `package.json` scripts
- Relocating the root redirect into `public/`
- Deleting `app/`, `vite.config.ts`, `react-router.config.ts`, `tsconfig.json`, root `index.html`, and scaffold-only dependencies
- Collapsing the Dockerfile to a single static-serving stage

**Out of scope:**
- Any change inside `public/keydrop/` beyond adding `public/index.html`
- Tests (that is F-02, `verification-harness`)
- Fixing the two known case-opening defects
- The open roadmap question about a shareable static host

## Architecture / Approach

`public/` is served verbatim by a static file server; the mirror keeps its `/keydrop/` prefix; `/` redirects straight to `keydrop/en/index.htm`. There is no build pipeline — `dev` and `start` differ only by port, and the container runs the same command.

## Phases at a Glance

| Phase                                   | What it delivers                                              | Key risk                                                                                     |
| --------------------------------------- | ------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| 1. Static serving + scaffold removal    | Site serves standalone; React/Vite gone                        | Static-server defaults (clean URLs, `index.html`-only directory indexes) break the mirror silently |
| 2. Container rework                     | Docker image serving the same content with the same command    | Container drifts from local behaviour if the command differs                                 |

**Prerequisites:** None — this is the roadmap's only `ready` item.
**Estimated effort:** Small; one session across both phases.

## Open Risks & Assumptions

- **Silent failure is the main risk.** A misconfigured static server returns 200 for pages whose scripts never load, so the success criteria assert a real case opening rather than HTTP status alone.
- Assumes the chosen static server can disable clean-URL rewriting; if it cannot, a different server is needed.
- The 17 `index.htm` directory indexes are sidestepped by pointing the redirect at an explicit file rather than relying on server behaviour.
- `docker build` requires a working Docker daemon; if unavailable, Phase 2's automated checks cannot run and should be reported as skipped rather than passed.

## Success Criteria (Summary)

- Loading `/` lands on the English home page without relying on JavaScript.
- `/keydrop/en/category/brass.html` opens a case end-to-end: spin plays, item is revealed, balance decreases.
- The container serves the same page with identical behaviour.
