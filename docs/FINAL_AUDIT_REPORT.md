# Sehat Safe (`sehatsetu`) — Final Audit & Upgrade Report

Date: 2026-12-10 | Branch: `chore/full-audit`

## 1. Executive Summary
Completed a 7-phase security, deployment, WCAG 2.1 AA UI, purposeful motion, and rebranding upgrade on the `sehatsetu` package (rebranded to **Sehat Safe** / **सेहत सेफ़** with a custom `<BrandLogo />` emblem across UI, `icon.svg`, `public/logo.svg`, and PWA manifest, paired with humanized typography `Hind`, `Lora`, `Tiro Devanagari Hindi`, and `DM Mono`). At that milestone (`chore/full-audit`), 39 Vitest tests and 7 Playwright checks passed; on the current `fix/finals-audit` branch, the suite spans 10 Vitest files (67 tests total: 63 unit/integration + 4 DB RLS checks) and 3 Playwright spec files (9 tests). Zero critical/high code security issues remain open; DB-backed `qr_expires_at` TTL remains open/deferred pending Phase 13 or a migration.

## 2. Audit Findings, Fixes & Verification Evidence

| Area / ID | Finding | Severity | Status | Evidence |
| --- | --- | --- | --- | --- |
| **CSP `eval()` dev block & static `'unsafe-inline'`** | Static CSP in `next.config.ts` blocked Next 16/React 19 Turbopack `eval()` in dev, used `script-src 'self' 'unsafe-inline'`, and listed external Google Font origins | **High** | **Fixed** | `src/proxy.ts`, `src/lib/csp.ts`, `src/app/layout.tsx`; `tests/contracts-and-security.test.ts` (`builds strict nonce CSP...`), Playwright E2E |
| **Missing server-side route guard** | Portals relied only on client `PortalShell` redirects | **High** | **Fixed** | `src/proxy.ts` enforces Supabase session, active/verified status, and role prefix redirects; E2E `/patient -> /login?next=%2Fpatient` |
| **`dangerouslySetInnerHTML` (XSS)** | SVG QR injection in `MfaGate.tsx`; inline SW `<script>` in `layout.tsx` | **High** | **Fixed** | `MfaGate.tsx` renders isolated `<img src={toSafeQrDataUri(...)}>`; `ServiceWorkerRegister.tsx` handles `/sw.js` |
| **Production rate limiting fallback & coverage** | Upstash missing silently fell back to memory; missing on 10 auth/AI/public/cron routes | **High** | **Fixed** | `src/lib/rate-limit.ts` fails closed (`503`) in prod on sensitive buckets; wired to login/register/logout/upload/confirm/checkin/prescriptions/dispense/forecasts/qr/villages/cron; Vitest fail-closed test |
| **Registration / IDOR / Enumeration** | Register leaked existing-email status; upload skipped extension check; weak password policy | **Medium** | **Fixed** | `src/lib/contracts.ts`, `src/app/api/v1/auth/register/route.ts`, `tests/contracts-and-security.test.ts`; all 50 API routes audited |
| **Supply chain & ESLint Next 16 alignment** | `eslint-config-next` v15 vs Next 16.5.1; 26 React 19 `set-state-in-effect` warnings | **Medium** | **Fixed** | Upgraded `eslint-config-next@16.5.1`, fixed all 26 hooks (`eslint .` -> `0` errors, `0` warnings); `npm audit` = `0` vulnerabilities |
| **QR expiry TTL DB column** | `core.patients.qr_token_hash` supports hash rotation revocation, lacks DB `qr_expires_at` column | **Medium** | **Open (deferred)** | Requires migration `0009+` (kept migrations `0001`–`0008` immutable per rules) |
| **Cron & Vercel GET/POST + Health split** | Missing `vercel.json`; `jobs/process` exported only `POST`; missing readiness check & boot env guard | **High** | **Fixed** | `vercel.json`, `jobs/process` GET+POST, `/api/v1/health/ready`, `validateProductionEnv()` + `src/instrumentation.ts`, `tests/phase2-deployment.test.ts` |
| **Plumbing, SW & IST Timezone** | Missing Next error/not-found/loading/robots/manifest/icon; UTC dates drifted 00:00–05:29 IST; unguarded `seed.ts` | **Medium** | **Fixed** | `error.tsx`, `global-error.tsx`, `not-found.tsx`, portal `loading.tsx` skeletons, `robots.ts`, `manifest.ts`, `icon.svg`, `public/sw.js`, `src/lib/date.ts` (`getTodayIstIso`), `supabase/seed.ts` prod guard |
| **Warm Civic Design System (WCAG 2.1 AA)** | Cool blue/slate theme; `status-warn #9A6700` measured `4.41:1` on `#FDF3DC`; zero icons | **High** | **Fixed** | `tailwind.config.ts`, `globals.css`, `@phosphor-icons/react` `<Icon>`, `Hind` + `Lora` + `Tiro_Devanagari_Hindi` + `DM_Mono` (+ `Noto Sans Devanagari` fallback), `status-warn #7D5200` (`6.18:1`); `@axe-core/playwright` (`0` serious/critical) |
| **Purposeful Motion & Live Telemetry** | Static feeds without live timestamps or Low-Data toggle | **Medium** | **Fixed** | React Bits `BlurText`, `CountUp`, `ScrollVelocity` + `FadeContent`, `AnimatedList`, `Stepper`, `BarDrawChart`, `MotionProvider` (`sehatsafe:low-data` / `useLivePolling` 15s polling + `prefers-reduced-motion`) |
| **Brand Rename (`Sehat Safe`)** | Product branded as `SehatSetu` across UI, metadata, prompts, and docs | **Medium** | **Fixed** | Centralized in `src/lib/brand.ts` (`Sehat Safe` / `सेहत सेफ़` / `sehat-safe`), updated UI/i18n/AI prompts/`sw.js` (`sehatsafe-emergency-v1`)/rate-limit/docs/tests |

## 3. Verified vs Unverified Checks
- **Verified (Passed after final edits)**:
  - `npm run type-check`: **PASS** (`tsc --noEmit`, `0` errors)
  - `npm run lint`: **PASS** (`eslint .`, `0` errors, `0` warnings)
  - `npm run ai:verify`: **PASS** (5 conditions, 2 few-shot examples, Jan Aushadhi comparison, 30d forecast math)
  - `npm test` (historical Phase 7 snapshot): **8** files, **39/39 tests** passed. Current repo totals: **10** Vitest files (**67** tests: 63 unit/integration + 4 in `tests/rls-database.test.ts`).
  - `npm run test:e2e` (historical Phase 7 snapshot): **7/7 Playwright tests**. Current repo totals: **3** spec files (**9** Playwright tests across `smoke.spec.ts`, `a11y-and-perf.spec.ts`, `patient-hindi.spec.ts`) on `.next-e2e` build.
- **UNVERIFIED / Caveats**:
  - `npm ci` was blocked earlier by Windows `EPERM` lock held on `@next/swc-win32-x64-msvc` by your active `next dev` process (`npm install` completed with `484` audited packages).
  - Full standalone Google **Lighthouse** CLI audit on authenticated portal routes and production Vercel URL was **NOT run** (only Playwright `performance.getEntriesByType('navigation')` DOMContentLoaded latency and axe-core AA checks were executed on public routes).
  - Migrations `0006`–`0008` push + re-seeding on remote Supabase was left for manual execution.

## 4. Manual Actions Required From Owner
1. **Rotate credentials** present in local `.env.local`: `LLM_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, Supabase Postgres password (`DATABASE_URL`), and `CRON_SECRET` (`>= 32` random chars).
2. Provision real **Upstash Redis** (`UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`) before deploying to Vercel (auth/AI/upload routes fail closed in production without Upstash).
3. Configure **Supabase Dashboard** (Site URL, Redirect URLs, TOTP MFA, Exposed schemas `public, core, clinical, pharmacy, ops`, Private `patient-records` bucket, Backups) and run `npx supabase db push --remote`.
4. Configure **Cron Cadence**: `vercel.json` triggers `/api/v1/jobs/process` once daily (`0 2 * * *` Hobby); use Vercel Pro (`*/5 * * * *`) or an external HTTPS scheduler with `CRON_SECRET` Bearer auth for the 15-minute urgent escalation SLA.

## 5. Known Limitations & Next Steps
- **Limitations**: Authenticated portal E2E interactions (logged-in patient/doctor/pharmacist axe scans) require test auth session seeding in Playwright; QR expiry TTL (`qr_expires_at`) awaits optional migration `0009`.
- **Next steps**: Restart `npm run dev` locally to load updated `src/proxy.ts` headers cleanly, rotate keys, push migrations `0006`–`0008`, configure Upstash + Vercel env vars, and verify `GET /api/v1/health/ready` in staging.
