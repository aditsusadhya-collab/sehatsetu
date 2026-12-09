# Audit & Upgrade State

- **Current Phase**: Phase 1 committed -> entering Phase 2 (Deployment Audit & Fixes)
- **Git Branch**: `chore/full-audit` (in `sehatsetu/`)
- **Completed**:
  - Phase 0: Baseline (`docs/BASELINE.md`), Project Map (`docs/PROJECT_MAP.md`), `.gitignore` repo hygiene.
  - Phase 1: Security Audit (`docs/SECURITY_AUDIT.md`):
    - `src/proxy.ts` + `src/lib/csp.ts`: Next.js 16 server proxy enforcing per-request nonce CSP (dev-only `'unsafe-eval'`, strict prod `'nonce-...' 'strict-dynamic'`, zero external Google Fonts origins) + server-side portal route guard (`/patient`, `/health-worker`, `/doctor`, `/pharmacy`, `/admin`).
    - Removed `dangerouslySetInnerHTML` in `MfaGate.tsx` (`<img>` data URI) and `layout.tsx` (`<ServiceWorkerRegister />`).
    - Fail-closed Upstash rate limiting in production for sensitive buckets (`src/lib/rate-limit.ts`) + rate-limit coverage across login/register/logout/upload/confirm/checkin/prescriptions/dispense/forecasts/qr/villages/jobs/process.
    - Hardened `villages` (anon RLS client, max 25), `forecasts` (Zod query), `contracts.ts` (password complexity + upload extension matching), `auth/register` (anti-enumeration), `.env.example`, and `eslint-config-next@16.5.1` (with `react-hooks/set-state-in-effect` temporarily set to `warn` until Phase 4 data-fetching refactor).
    - Verified Phase 1: `type-check` passed, `lint` (0 errors, 26 deferred warnings), `npm test` (35/35 passed), `npm run test:e2e` (3/3 passed).
- **Next**:
  - Phase 2: Deployment audit & fixes (`docs/DEPLOYMENT_AUDIT.md`, `docs/DEPLOY.md`, `vercel.json`, `jobs/process` GET+POST, production env validation, `/api/v1/health/ready`, Next error/not-found/loading boundaries, `robots.ts`, `manifest.ts`, SVG app icon, hardened `public/sw.js`, `supabase/config.toml` verification, `seed.ts` production guard, `engines`, IST timezone handling, observability/Sentry stub, commit Phase 2).
- **Blockers / Notes**:
  - Manual user action required before production: rotate keys in `.env.local` and configure real Upstash credentials.
