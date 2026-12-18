# Sehat Safe (`sehatsetu` package) — Phase 2 Deployment Audit Report

Date: 2026-12-09 | Target: Vercel (Next.js 16) + Supabase + Upstash Redis

## Findings & Fixes

| Area | Finding | Change Implemented | Status |
| --- | --- | --- | --- |
| **2.1 Cron** | Missing `vercel.json`; `/api/v1/jobs/process` exported only `POST` while Vercel Cron invokes `GET` | Added `vercel.json` (`0 2 * * *` daily for Hobby compatibility); exported both `GET` and `POST` in `src/app/api/v1/jobs/process/route.ts` with shared timing-safe `CRON_SECRET` (>= 32 chars) and rate limit | **Fixed** (Sub-daily 1–5 min outbox cron requires Vercel Pro or external scheduler; documented in `docs/DEPLOY.md`) |
| **2.2 Env Validation** | No boot-time guard checking missing or template-placeholder credentials in production | Added `validateProductionEnv()` (`src/lib/env.ts`) + `src/instrumentation.ts` failing fast on Vercel runtime (`VERCEL=1` / `STRICT_ENV_VALIDATION=1`) and logging structured error if missing | **Fixed** |
| **2.3 Health Split** | Single `/api/v1/health` liveness endpoint; no dependency readiness endpoint | Kept `/api/v1/health` as fast liveness; added `GET /api/v1/health/ready` probing Postgres (`core.villages` head query) and Upstash Redis (`PING`), returning `200`/`503` with zero secrets/versions | **Fixed** |
| **2.4 App Plumbing** | Missing `error.tsx`, `global-error.tsx`, `not-found.tsx`, `loading.tsx`, `robots.txt`, manifest, app icon; SW cache v1 lacked origin/response.ok guard | Created `error.tsx`, `global-error.tsx`, `not-found.tsx`, portal `loading.tsx` skeletons, `robots.ts`, `manifest.ts`, `icon.svg`; updated `public/sw.js` (`sehatsafe-emergency-v1`) to cache strictly `same-origin` `GET /emergency` `200` and `/logo.svg` responses (removed root `src/app/loading.tsx` in T15 so SSR `/` stays visible with JS off) | **Fixed** |
| **2.5 Supabase Config & Seed Guard** | `seed.ts` could accidentally run in `NODE_ENV=production`; `config.toml` lacked explicit JWT expiry & password min length | Added `NODE_ENV === 'production'` refusal guard in `supabase/seed.ts` (unless `--allow-production-seed`); updated `supabase/config.toml` (`jwt_expiry = 3600`, `min_password_length = 8`) | **Fixed** |
| **2.6 Build, Runtime & IST Timezone** | Missing Node `engines`; 10+ expiry/forecast/schedule queries used UTC date (`toISOString().slice(0,10)`) causing 1-day drift between 00:00–05:29 IST; verified GET routes paginated | Added `"engines": { "node": ">=20.9.0" }` to `package.json`; created `getTodayIstIso()` (`src/lib/date.ts`) using `Asia/Kolkata` and wired into forecasts, expiry, village map, and slots | **Fixed** |
| **2.7 Observability** | No centralized error reporting hook or dead-letter cron escalation alert hook | Added `reportOperationalError()` (`src/lib/security.ts`) called on dead-letter jobs and cron/batch errors with zero PII/PHI; Sentry integration stub documented | **Fixed** |

## Migration Order & Idempotency Check (`0001`–`0008`)
- `0001_foundation_schema.sql` → `0002_rls_and_transactions.sql` → `0003_storage_buckets.sql` → `0004_phase2_records.sql` → `0005_phase3_doctor_visit.sql` → `0006_phase4_remote_care.sql` → `0007_phase5_referrals_appointments.sql` → `0008_phase6_pharmacy.sql`.
- Do **not** edit `0001`–`0008`; use `0009+` for future changes. Ensure `0006`, `0007`, `0008` are pushed via `npx supabase db push --remote`.
