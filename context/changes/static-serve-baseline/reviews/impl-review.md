<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Static Serve Baseline (F-01)

- **Plan**: context/changes/static-serve-baseline/plan.md
- **Scope**: Full plan (Phase 1 of 2, Phase 2 of 2)
- **Date**: 2026-08-05
- **Verdict**: APPROVED (2 minor warnings)
- **Findings**: 0 critical, 2 warnings, 2 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | PASS |
| Scope Discipline | PASS |
| Safety & Quality | WARNING |
| Architecture | PASS |
| Pattern Consistency | WARNING |
| Success Criteria | PASS |

## Plan drift summary

None. Every Phase 1 and Phase 2 "Changes Required" item matches its stated Contract exactly, verified against actual diffs (`git diff 058f3da^..1293e44`) and current working-tree state:

1. `package.json` — `dev`/`start` both run `http-server public -p <port> -c-1`, differ only by port, no clean-URL rewriting flag used. All named React/Vite/TypeScript deps removed. MATCH.
2. `public/index.html` — meta refresh and JS fallback both target `keydrop/en/index.htm` literally. MATCH.
3. Scaffold removal — `app/`, `vite.config.ts`, `react-router.config.ts`, `tsconfig.json`, root `index.html`, `.react-router/` all absent on disk; zero React/Vite/router references outside `public/`. MATCH.
4. `Dockerfile` — single stage, `CMD ["npm","run","start"]` runs the identical `http-server` invocation as the host `start` script; old 3-stage React build fully removed. MATCH.
5. `.dockerignore` — excludes `node_modules`, `context`, `README.md`; `public/` included; stale `.react-router`/`build` entries correctly dropped. MATCH.
6. Scope guardrails — nothing under `public/keydrop/` touched, no non-English locale touched, no unplanned (EXTRA) files changed beyond expected `package-lock.json` regeneration.

## Success criteria

All automated checks for both phases re-verified live this session and pass: dev server binds and serves, root redirect resolves, `simulator.js` 200, case page 200 (not a redirect), 107/107 patched pages' simulator path resolves, zero React/Vite references outside `public/`, scaffold directories gone, `docker build` succeeds, containerized `simulator.js`/case page both 200, no stale `build`/`react` strings in `Dockerfile`. All manual checks have observable evidence: a live browser session against the container showed a case opening (spin, item reveal, balance 100 → 84.20 PLN) with no console errors.

## Findings

### F1 — Container runs as root

- **Severity**: WARNING
- **Impact**: LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: Dockerfile:1-6
- **Detail**: No `USER` directive — confirmed via `docker exec keydrop-sim-test whoami` returning `root`. http-server binds a non-privileged port (8080) and needs no elevated permissions. Not exploitable today (single static server, no injection surface), but it's a standard Docker hardening step.
- **Fix**: Add a non-root user before CMD: `RUN addgroup -S app && adduser -S app -G app` then `USER app`.
- **Decision**: FIXED

### F2 — No EXPOSE directive

- **Severity**: WARNING
- **Impact**: LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Pattern Consistency
- **Location**: Dockerfile
- **Detail**: `docker inspect` shows `ExposedPorts: map[]`. Functionally harmless (`docker run -p` works regardless), but the plan's stated goal is "container behaviour cannot diverge from local behaviour," and the Dockerfile doesn't document the port its own CMD serves on (8080, matching `package.json`'s `start` script).
- **Fix**: Add `EXPOSE 8080` to the Dockerfile, matching the `start` script's port.
- **Decision**: FIXED

### F3 — .dockerignore doesn't exclude .git

- **Severity**: OBSERVATION
- **Impact**: LOW
- **Dimension**: Safety & Quality
- **Location**: .dockerignore
- **Detail**: `.git` (184MB) is sent as part of the build context on every build. Not a leak — `COPY` calls are scoped to `package.json`, `package-lock.json`, and `public/` — but it slows builds unnecessarily.
- **Fix**: Add `.git` to `.dockerignore`.
- **Decision**: FIXED

### F4 — Directory listing on, binds 0.0.0.0

- **Severity**: OBSERVATION
- **Impact**: LOW
- **Dimension**: Safety & Quality
- **Location**: package.json (dev/start scripts)
- **Detail**: http-server's unmodified defaults bind `0.0.0.0` (required for Docker `-p` port mapping to work) and serve directory listings. Content is a static mirror of public site content, and CLAUDE.md states this project is "local-only, never deployed or published," so real-world exposure is effectively nil.
- **Fix**: None required given current scope.
- **Decision**: ACCEPTED — matches the fix recommendation; no action taken given the project's local-only, never-deployed scope.
