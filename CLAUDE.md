# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project overview

A test results dashboard for viewing/analyzing JUnit XML results, with CI/CD upload endpoints (Jenkins, GitHub Actions). Two independently deployed pieces in one repo:

- `backend/` — Node.js + Express + MongoDB (Mongoose) API, plain JS (CommonJS).
- `client/` — Vue 3 + TypeScript SPA (Vite, Pinia, Vue Router, ECharts), builds to `client/dist/` and is copied into `public/` for Nginx to serve.

There is no root-level app code — the top-level `index.html`, `main.js`, `api.js`, etc. directories are empty leftovers from a pre-Vue3 vanilla-JS frontend that was removed (see commit `1b42929`); ignore them.

## Commands

### Backend (`cd backend`)

```bash
npm run dev        # nodemon, auto-reload
npm start           # production
npm run lint         # eslint .
npm run lint:fix
```

Backend has no real test suite (`npm test` is a no-op placeholder).

### Frontend (`cd client`)

```bash
npm run dev              # Vite dev server on :5173, proxies /api -> http://localhost:5000
npm run build             # vue-tsc -b && vite build -> outputs to ../public (not client/dist)
npm run type-check         # vue-tsc -b --noEmit
npm run test               # vitest
npm run test -- path/to/Foo.test.ts   # run a single test file
npm run test:coverage
npm run lint / lint:fix
npm run format             # prettier on src/**
```

Component tests live next to their component in `__tests__/` directories (Vitest + `@vue/test-utils`, `happy-dom` environment, globals enabled — no need to import `describe`/`it`/`expect`).

### Repo root

```bash
npm run format / format:check   # prettier on *.{css,md} only
```

A husky `pre-commit` hook runs `lint-staged` (type-check + eslint --fix + prettier on staged `client/src/**/*.{ts,tsx,vue}`, prettier on `*.{css,md}`), then `npm audit --audit-level=moderate` in both `client/` and `backend/`. All must pass for a commit to succeed.

### Full stack locally

`docker-compose.yml` wires up `mongodb` (7.0), `backend` (port 5000, internal-only Mongo access), and `nginx` (port 80, serves `public/` and reverse-proxies). For local dev without Docker: run MongoDB, `cd backend && npm run dev`, `cd client && npm run dev`, and let Vite's `/api` proxy hit the backend on `:5000`.

## Architecture

### Backend — layout and conventions

- `src/server.js` — Express app wiring: helmet, compression, morgan, CORS (`ALLOWED_ORIGINS` env, comma-separated), then routes mounted under `/api/v1/<resource>`.
- `src/routes/*.js` — one router per resource (`upload`, `runs`, `cases`, `stats`, `analysis`, `analytics`, `logs`, plus "Tier 2" resources `releases`, `comparison`, `performance`). Routes are the largest files in the codebase (`cases.js`, `runs.js`, `performance.js`, `comparison.js` are 10-15KB each) — most query/filter/aggregation logic lives inline in the route handlers rather than in `services/`.
- `src/models/` — Mongoose schemas: `TestRun` → `TestSuite`/`TestCase` (via `run_id`) → `TestResult`, plus `FileUpload`. `TestRun` documents carry `ci_metadata` (job_name/build_number/build_time — used as a compound unique key so re-uploads of the same CI build merge instead of duplicating) and Tier-2 release fields (`release_tag`, `release_version`, `baseline`, `comparison_tags`).
- `src/services/` — `junitParser.js` (XML → run/suite/case/result documents, largest service file), `hashGenerator.js` (sha256 content hash for de-duplicating uploads), `flakyDetector.js` (marks a `TestCase` flaky when its last-10-runs history contains both a pass and a fail/error), `stack-trace-analyzer.js` (failure pattern grouping used by the analytics/insights endpoints).
- Uploads and PM2/Winston logs are gitignored (`backend/uploads/`, `backend/logs/`).

### Frontend — layout and conventions

- SPA with 7 routes (`client/src/router/index.ts`): `/` Dashboard, `/runs` TestRuns, `/cases` TestCases, `/upload` Upload, and Tier-2 `/releases`, `/compare`, `/performance`.
- `src/api/client.ts` — single typed API client wrapping all backend calls; the frontend always goes through this rather than calling `fetch` ad hoc.
- `src/stores/testData.ts` — the one Pinia store (`useTestDataStore`): holds `runs`/`cases`/`stats`/`projects`, a `globalProjectFilter` used to scope views to one CI job, and thin async actions that call `apiClient` and set `loading`/`error`.
- `src/components/{charts,shared,widgets,analytics,modals,layout}/` — components grouped by role, not by view. `TestDetailsModal.vue` (modals/) is the drill-down surface used from both TestRuns and TestCases. `shared/DataTable.vue` is the reusable sortable/filterable table used by every list view.
- `src/composables/useTheme.ts` — dark-mode persistence.
- Build-time git info (`__GIT_BRANCH__`, `__GIT_COMMIT__`) and `__APP_VERSION__` are injected via `vite.config.ts` `define` — read them as ambient globals, not env vars, in app code.
- PWA support is configured via `vite-plugin-pwa` in `vite.config.ts` (manifest + Workbox `NetworkFirst` caching for `/api/*`).
- `client/TIER1_ARCHITECTURE.md` and `client/TIER2_ARCHITECTURE.md` describe the intended component/feature breakdown for the analytics (flaky tests, failure patterns) and release-comparison/performance-trend features respectively — check them before adding to those areas.

### Data flow

CI systems (or manual upload) POST JUnit XML to `/api/v1/upload` (or `/upload/batch`) → `junitParser` parses it into `TestRun`/`TestSuite`/`TestCase`/`TestResult` documents, de-duped by content hash and by the `(job_name, build_number, build_time)` compound key → the SPA reads it back through `/api/v1/{runs,cases,stats,analytics,releases,comparison,performance}`.

## Style

- Backend: CommonJS (`require`/`module.exports`), 4-space indent, single quotes, no semicolons-optional (see `.prettierrc`: `printWidth: 100`, `tabWidth: 4`, `singleQuote: true`, `trailingComma: none`, `arrowParens: avoid`).
- Frontend: TypeScript + Composition API (`<script setup>` style stores/composables), ESLint flat config (`client/eslint.config.js`) with `eslint-plugin-vue` + `eslint-plugin-prettier`; `client/.prettierrc` may override root formatting for `client/src`.
