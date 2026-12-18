# Sehat Safe (`sehatsetu` package) — Phase 0 Baseline Report

Recorded: 2026-12-09 (branch `chore/full-audit`)

## Command Results

| Command | Outcome | Notes |
| --- | --- | --- |
| `npm ci` | **FAIL (EPERM lock)** | Blocked trying to unlink `node_modules/@next/swc-win32-x64-msvc/next-swc.win32-x64-msvc.node` held by active `next dev` process; restored `node_modules` cleanly via `npm install` (`448` packages audited). |
| `npm run type-check` | **PASS** | `tsc --noEmit` exited with code `0`. |
| `npm run lint` | **PASS** | `eslint .` exited with code `0`, zero warnings/errors. *(Note: `eslint-config-next` is still `^15.3.0` vs `next` `^16.5.1`; aligned in Phase 1.)* |
| `npm run ai:verify` | **PASS** | Verified 5 conditions, 2 few-shot examples, Jan Aushadhi pricing calculation, and sample 30-day forecast. |
| `npm test` | **PASS** | `vitest run` (`Vitest 5.1.2`): **7 passed (7)** files, **31 passed (31)** tests including live Postgres RLS (`tests/rls-database.test.ts` via `DATABASE_URL`). |
| `NEXT_DIST_DIR=.next-e2e npm run build` | **PASS** | `Next.js 16.5.1 (Turbopack)`: compiled and generated **65/65** routes cleanly into `.next-e2e/` without disturbing the active `.next/` dev build. |
| `npm run test:e2e` | **PASS** | `playwright test`: **3 passed (3)** in `mobile-360` (`360x740`) covering `/`, `/register`, `/login`, `/emergency`, and `/patient` unauthenticated redirect. |

## Initial Observations Feeding Phase 1–3
- Browser DevTools screenshot confirms React 19 dev mode logs CSP `eval()` block error because current `next.config.ts` CSP lacks `'unsafe-eval'` in development and uses static `'unsafe-inline'` instead of per-request nonces via `proxy.ts`.
- `src/proxy.ts` does not exist yet (Next.js 16 convention replacing `middleware.ts`).
- `dangerouslySetInnerHTML` and inline `<script>` / SVG injection vectors exist in `src/components/MfaGate.tsx` and `src/app/layout.tsx` (to be verified in Phase 1).
- `.gitignore` updated to exclude `.env*` (preserving `!.env.example`), `.next/`, `.next-e2e/`, `test-results/`, `playwright-report/`, `*.tsbuildinfo`, `coverage/`, and `supabase/.temp/`.
