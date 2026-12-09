# Audit & Upgrade State

- **Current Phase**: Phase 0 complete -> entering Phase 1 (Security Audit & Fixes)
- **Git Branch**: `chore/full-audit` (initialized in `sehatsetu/`)
- **Completed**:
  - Phase 0.1: Ran `npm ci` (recorded Windows EPERM lock on active `next-swc`, restored packages via `npm install`), `type-check`, `lint`, `ai:verify`, `test` (31/31), `NEXT_DIST_DIR=.next-e2e npm run build` (65/65), `test:e2e` (3/3) -> `docs/BASELINE.md`
  - Phase 0.2: Inventoried tree, stack, 30 page routes, 49 API routes, components, and env var names -> `docs/PROJECT_MAP.md`
  - Phase 0.3: Tightened `.gitignore` (`.env*` + `!.env.example`, `.next/`, `.next-e2e/`, `test-results/`, `playwright-report/`, `*.tsbuildinfo`, `coverage/`, `supabase/.temp/`)
- **Next**:
  - Phase 1: Full security audit (`docs/SECURITY_AUDIT.md`), fix Critical/High issues (proxy.ts route guard + nonce CSP with dev `'unsafe-eval'`, eliminate `dangerouslySetInnerHTML`, rate limiting fail-closed in prod, CSRF/origin checks, registration/IDOR/service-role audit, upload validation, AI safety, `npm audit` + `eslint-config-next` v16 alignment), add tests, commit Phase 1.
- **Blockers / Notes**:
  - Do not run `npm ci` or overwrite `.next/` while user's `next dev` process is active on port 3000; use `NEXT_DIST_DIR=.next-e2e` for `next build` verification.
  - Never print `.env.local` values or edit migrations `0001`-`0008`.
