---
date: 2026-08-04
researcher: Claude (Opus 5)
git_commit: 5354dc8
branch: main
repository: free-key-drop.github.io
topic: "What must change to serve the keydrop mirror standalone and remove the unused React scaffold"
tags: [research, codebase, build, serving, react-router, docker]
status: complete
last_updated: 2026-08-04
last_updated_by: Claude (Opus 5)
---

# Research: Serving the mirror standalone (F-01)

## Research Question

The project is a static keydrop mirror, but the repo is scaffolded as a React Router app. What exactly has to change so the mirror serves on its own, and what breaks if the React scaffold is removed?

## Summary

The React scaffold is **entirely unused by the product**. The mirror is served only because it sits in `public/`, which Vite serves verbatim. Nothing in `app/` references the mirror and nothing in the mirror references `app/`. The coupling is one-directional and shallow: the *build tooling* is React Router's, so removing `app/` requires replacing the toolchain, not rewiring the product.

Three files assume the React build and must change together or `npm start` breaks: `package.json` scripts, `vite.config.ts`, and `Dockerfile`.

## Detailed Findings

### The React app is a stock welcome page

`app/routes.ts` declares exactly one route:

```ts
export default [index("routes/home.tsx")] satisfies RouteConfig;
```

`app/root.tsx` is the unmodified template, including two `preconnect` hints and a stylesheet link to `fonts.googleapis.com`. `app/welcome/` holds the default React Router logo assets. No file under `app/` mentions `keydrop`, `simulator`, or `__case`.

### The mirror is served purely by Vite's public-dir convention

`public/keydrop/` (3268 files) is served at `/keydrop/*` with no route definitions. The root `index.html` is a redirect shim:

```html
<meta http-equiv="refresh" content="0; url=keydrop/">
<script>window.location.replace("keydrop/en/index.htm");</script>
```

Note this file sits at repo root, **not** in `public/`, so it is currently consumed by Vite as the SPA entry template rather than served as-is. Any replacement static server must reproduce the redirect behaviour — either by moving this file into the served root or by configuring an index redirect.

Absolute paths matter: patched pages inject `<script src="/keydrop/simulator.js">` (root-absolute). Any new serving setup **must keep the mirror mounted at `/keydrop/`**, or every patched page loses its simulator.

### Build config is React-Router-specific

`vite.config.ts` loads `reactRouter()` and `tailwindcss()`; `react-router.config.ts` sets `ssr: true`. SSR is meaningless here — nothing server-renders. `package.json` scripts are all React Router:

```
dev       react-router dev
build     react-router build
start     react-router-serve ./build/server/index.js
typecheck react-router typegen && tsc
```

### The Dockerfile builds the app being deleted

`Dockerfile` is a 4-stage Node 24 build ending in `CMD ["npm", "start"]` against `/app/build`. Once `app/` is gone there is no server bundle, so the final two stages and the `start` command are invalid. A static mirror needs only a web server plus `public/`, so the container simplifies substantially.

### Dependency surface that becomes dead

`react`, `react-dom`, `react-router`, `@react-router/*`, `isbot`, `@tailwindcss/vite`, `tailwindcss`, and the React `@types/*` all exist solely for the scaffold. Tailwind is **not** used by the mirror — the mirror ships its own compiled CSS at `public/keydrop/css.css` and inline Tailwind-looking utility classes that were already compiled by keydrop.

## Code References

- `app/routes.ts:3` — the single index route; the whole app surface
- `app/root.tsx:13-25` — stock template `links()` with external font preconnects
- `index.html:6-9` — root redirect shim into `keydrop/en/index.htm`
- `vite.config.ts:6` — `plugins: [tailwindcss(), reactRouter()]`
- `react-router.config.ts:5` — `ssr: true`, unnecessary for a static mirror
- `package.json:5-10` — all four scripts assume React Router
- `Dockerfile:19-24` — final stage copies `/app/build` and runs `npm start`
- `public/keydrop/simulator.js` — injected into pages via the root-absolute `/keydrop/simulator.js`

## Architecture Insights

- **The product is the `public/` directory.** The toolchain above it is incidental and was chosen (per `tech-stack.md`) before it was clear the work would be static-mirror patching. `prd.md` §Architecture & Verification Decisions supersedes that choice.
- **Root-absolute asset paths are the binding constraint on serving.** `/keydrop/simulator.js` is hardcoded in 107 patched pages. Serving the mirror at any other mount point silently disables the simulator on every page — it would fail as a 404 with no console error from the page's own code.
- **`ssr: true` is a tell** that the scaffold was never adapted to the actual product.

## Historical Context (from prior changes)

- `context/changes/bootstrap-verification/verification.md` — records the original scaffold run.
- `context/changes/simulator-skins-nav/plan.md` — all prior product work is HTML patching under `public/keydrop/`; no change has ever touched `app/`. This confirms the scaffold has been dead weight since bootstrap.
- `context/foundation/archive-recon.md` — measured baseline; the mirror moved from `keydrop/` to `public/keydrop/` during bootstrap.

## Open Questions

1. **Should the deploy target remain local-only, or produce a shareable static build?** Recorded in `roadmap.md` §Open Roadmap Questions. It does not block the removal work — only the Dockerfile's final stage differs. Owner: builder.
2. **Where should the root redirect live** once Vite is no longer consuming `index.html` as an entry template — moved into the served root, or replaced by server config? A plan decision, not a user decision.
