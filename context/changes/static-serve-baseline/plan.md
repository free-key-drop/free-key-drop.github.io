# Static Serve Baseline Implementation Plan

## Overview

Replace the unused React Router toolchain with direct static serving of `public/`, so the keydrop mirror runs standalone with one command. This is roadmap **F-01** — it exists to give `verification-harness` (F-02) a stable serve target and to stop the repo carrying a build system for a site that has nothing to build.

## Current State Analysis

The product is `public/keydrop/` — 3268 files of already-final HTML, CSS, and ES5 JavaScript scraped from keydrop.com. It is served today only as a side effect of sitting in Vite's public directory.

Above it sits a React Router scaffold that no product code touches:

- `app/routes.ts` declares one route (`routes/home.tsx`) rendering a stock welcome page.
- No file under `app/` references `keydrop`, `simulator`, or `__case`.
- `react-router.config.ts` sets `ssr: true`, which is meaningless — nothing server-renders.
- `Dockerfile` is a 4-stage build ending in `CMD ["npm","start"]` against `/app/build`, which will not exist once `app/` is removed.

Two structural facts constrain any replacement:

1. **107 patched pages hardcode `<script src="/keydrop/simulator.js">`** — a root-absolute path. The mirror must stay mounted at `/keydrop/`.
2. **All 17 directory indexes are named `index.htm`, not `index.html`**, and `public/keydrop/` itself has no index file at all.

## Desired End State

`npm run dev` serves the repo's static content with the mirror reachable at `/keydrop/`, `simulator.js` loading on every patched page, and `/` landing on the English home page. No React, no Vite, no build step. `docker build` produces an image that serves the same content with the same command.

Verified by: loading `/keydrop/en/category/brass.html` and successfully opening a case (the one page known to work end-to-end today).

### Key Discoveries:

- `app/routes.ts:3` — the entire app surface is a single index route; deleting `app/` removes nothing the product uses.
- `public/keydrop/simulator.js` is referenced root-absolutely by 107 pages — verified count. The `/keydrop/` mount point is non-negotiable.
- `public/keydrop/` has **no** `index.*` file, so the existing meta-refresh target `keydrop/` would 404; only the JS fallback currently rescues it (`index.html:6-9`).
- 17 `index.htm` files exist; static servers commonly auto-serve `index.html` only.
- `public/keydrop/en/index.htm` links cases relatively (`href="category/brass.html"`), so directory structure must be served verbatim.
- `Dockerfile:19-24` copies `/app/build` and runs `npm start` — both invalid after this change.
- Tailwind is a scaffold-only dependency; the mirror ships its own compiled CSS at `public/keydrop/css.css`.

## What We're NOT Doing

- Not modifying any file inside `public/keydrop/` except adding the relocated redirect at `public/index.html`.
- Not re-patching pages or changing the `/keydrop/` mount point.
- Not adding tests — that is `verification-harness` (F-02).
- Not resolving the open roadmap question about a shareable static host; the container here mirrors local dev and nothing more.
- Not touching the 13 non-English locale folders.

## Implementation Approach

Serve `public/` verbatim with a static file server and delete everything that existed to support React. Because the mirror needs no compilation, the correct end state has no build step: `dev` and `start` differ only by port.

The riskiest part is not the deletion — it is that a misconfigured static server fails *silently* in ways that look like a working site. Clean-URL rewriting and missing `index.htm` support both produce pages that render but have broken behaviour. Phase 1's success criteria therefore assert simulator loading and a real case opening, not merely HTTP 200.

## Critical Implementation Details

**Static server configuration is load-bearing.** Two defaults common to static servers will break this mirror and must be disabled or accounted for:

- *Clean-URL rewriting* (mapping `/foo.html` → `/foo`) touches all 101 case pages. Disable it; serve paths verbatim.
- *Directory-index resolution* typically covers `index.html` only, while every index here is `index.htm`. Rather than depend on server-specific config, point the root redirect directly at `keydrop/en/index.htm` so no directory-index resolution is required on the critical path.

**Serving must preserve the `/keydrop/` prefix.** Mounting `public/keydrop/` as the web root would produce cleaner URLs and silently break `simulator.js` on all 107 patched pages — the script tag would 404 and the page would render normally with no console error from its own code. Serve `public/`, not `public/keydrop/`.

---

## Phase 1: Stand up static serving and remove the scaffold

### Overview

Replace the React Router toolchain with a static server, relocate the root redirect so it is served as a file, and delete the scaffold and its dependencies.

### Changes Required:

#### 1. Static server dependency and scripts

**File**: `package.json`

**Intent**: Replace all four React Router scripts with static serving of `public/`, and drop every dependency that existed only for the scaffold.

**Contract**: `dev` and `start` both serve the `public/` directory over HTTP on a fixed, documented port (they may differ only in port). `build` and `typecheck` are removed — there is nothing to build or type-check. Removed dependencies: `react`, `react-dom`, `react-router`, `@react-router/node`, `@react-router/serve`, `@react-router/dev`, `isbot`, `tailwindcss`, `@tailwindcss/vite`, `vite`, `typescript`, and the React `@types/*` entries. The chosen static server must serve paths verbatim — no clean-URL rewriting (see Critical Implementation Details).

#### 2. Relocated root redirect

**File**: `public/index.html` (new, content moved from `index.html`)

**Intent**: Move the redirect shim into the served directory so it is delivered as an ordinary file under any server, in Docker, and on any static host.

**Contract**: Requesting `/` lands the user on the English home page. The redirect target is `keydrop/en/index.htm` directly — **not** `keydrop/`, which has no index file. Both the `meta refresh` and the JS fallback must point at the same explicit path so the redirect does not depend on JavaScript.

#### 3. Scaffold and build-config removal

**Files**: `app/` (directory), `vite.config.ts`, `react-router.config.ts`, `tsconfig.json`, `index.html` (repo root), `.react-router/`

**Intent**: Delete the React application and its build configuration.

**Contract**: No file outside `public/` references React, Vite, or React Router after this change. `.gitignore`'s `/.react-router/` and `/build/` entries become inert but may remain.

### Success Criteria:

#### Automated Verification:

- Server starts: `npm run dev` exits non-zero on failure and binds its port
- Home redirect resolves: `curl -sL localhost:<port>/ | grep -q keydrop`
- Mirror mounted correctly: `curl -sf localhost:<port>/keydrop/simulator.js` returns 200
- A case page serves verbatim (no clean-URL redirect): `curl -sf -o /dev/null -w '%{http_code}' localhost:<port>/keydrop/en/category/brass.html` returns `200`, not `301`/`302`
- Simulator reachable from every patched page's declared path: `grep -rl 'src="/keydrop/simulator.js"' public/keydrop/en | wc -l` returns `107` and that path serves 200
- No React references remain outside `public/`: `grep -rE 'react-router|from "react"' --include='*.ts' --include='*.tsx' --include='*.json' . --exclude-dir=node_modules --exclude-dir=public` returns nothing
- `app/`, `vite.config.ts`, `react-router.config.ts` no longer exist

#### Manual Verification:

- `/keydrop/en/category/brass.html` loads with full styling and the spinner reel visible
- Opening a case on that page plays the spin, reveals an item, and decreases the balance
- Navigating from `/` through the home page into a case page works via in-page links
- Browser console shows no 404 for `simulator.js` on a skins page and a game-key page

**Implementation Note**: After completing this phase and all automated verification passes, pause here for manual confirmation from the human before proceeding.

---

## Phase 2: Rework the container

### Overview

Collapse the 4-stage Node build into a single image that serves `public/` with the same command as local dev.

### Changes Required:

#### 1. Container definition

**File**: `Dockerfile`

**Intent**: Replace the React build pipeline with a minimal image that serves the static mirror, so container behaviour cannot diverge from local behaviour.

**Contract**: The image contains `public/` and a static server, and its `CMD` serves that directory on a documented port using the same server and flags as the `start` script. The `development-dependencies-env`, `production-dependencies-env`, and `build-env` stages are removed. No reference to `/app/build` or `npm run build` remains.

#### 2. Build context exclusions

**File**: `.dockerignore`

**Intent**: Keep the image small now that only `public/` matters.

**Contract**: `node_modules`, `context/`, and any remaining build artifacts are excluded; `public/` is included.

### Success Criteria:

#### Automated Verification:

- Image builds: `docker build -t keydrop-sim .` succeeds
- Container serves the mirror: running it and curling `/keydrop/simulator.js` returns 200
- Container serves a case page verbatim: curling `/keydrop/en/category/brass.html` returns `200`
- No stale references: `grep -E 'build|react' Dockerfile` returns nothing meaningful

#### Manual Verification:

- A case page loaded from the container behaves identically to local dev, including opening a case

**Implementation Note**: **Pause here.** This change deletes the React scaffold and reworks the container, and it runs *before* the harness exists — nothing can verify it but you. This is the only unguarded change in the project.

---

## Testing Strategy

Formal tests arrive in `verification-harness` (F-02). This change is verified by the criteria above, which deliberately assert *behaviour* (simulator loads, a case opens) rather than only HTTP status, because the failure modes here are silent — a misconfigured server returns 200 for pages whose scripts never load.

### Manual Testing Steps:

1. `npm run dev`, open `/` — should land on the English home page without relying on JavaScript.
2. Navigate to a game-key case (`/keydrop/en/category/brass.html`) and open a case; confirm spin, reveal, and balance change.
3. Open a skins case (`/keydrop/en/skins/category/ak-47.html`); confirm the page renders and `simulator.js` loads (it will still fail to open — that is D2, fixed in `skins-cases-open`).
4. Repeat step 2 against the container.

## Performance Considerations

Removing the bundler eliminates dev-server startup and transform cost entirely; the server now does file I/O only. No performance budget applies — the mirror is served from local disk.

## Migration Notes

`node_modules/` will contain removed packages until reinstalled; run a clean install after the dependency change. Anyone with a running `react-router dev` process must restart. No data or content migration is involved — `public/keydrop/` is untouched apart from the added `public/index.html`.

## References

- Related research: `context/changes/static-serve-baseline/research.md`
- Roadmap item F-01: `context/foundation/roadmap.md`
- Measured baseline: `context/foundation/archive-recon.md`
- Architecture decision: `context/foundation/prd.md` §Architecture & Verification Decisions
- Known-good page: `public/keydrop/en/category/brass.html`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles.

### Phase 1: Stand up static serving and remove the scaffold

#### Automated

- [x] 1.1 Server starts and binds its port via `npm run dev` — 058f3da
- [x] 1.2 Home redirect resolves to the mirror — 058f3da
- [x] 1.3 `/keydrop/simulator.js` returns 200 — 058f3da
- [x] 1.4 Case page serves verbatim with status 200, not a redirect — 058f3da
- [x] 1.5 All 107 patched pages' simulator path resolves — 058f3da
- [x] 1.6 No React/Vite references remain outside `public/` — 058f3da
- [x] 1.7 `app/`, `vite.config.ts`, `react-router.config.ts` removed — 058f3da

#### Manual

- [x] 1.8 `brass.html` loads with full styling and spinner reel — 058f3da
- [x] 1.9 Opening a case plays the spin, reveals an item, decreases balance — 058f3da
- [x] 1.10 Navigation from `/` into a case page works — 058f3da
- [x] 1.11 No `simulator.js` 404 on a skins page or a game-key page — 058f3da

### Phase 2: Rework the container

#### Automated

- [x] 2.1 `docker build` succeeds — 2160abd
- [x] 2.2 Container serves `/keydrop/simulator.js` with 200 — 2160abd
- [x] 2.3 Container serves a case page verbatim with 200 — 2160abd
- [x] 2.4 No stale build/React references in `Dockerfile` — 2160abd

#### Manual

- [x] 2.5 Case page from the container behaves identically to local dev — 2160abd
