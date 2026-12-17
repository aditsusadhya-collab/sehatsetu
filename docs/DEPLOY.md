# Sehat Safe — Production Deployment Runbook (`Vercel` + `Supabase` + `Upstash`)

## 1. Environment Variable Matrix

| Variable Name | Where Used | Secret? | Notes |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Client & Server | Public | Project HTTPS URL (`https://<ref>.supabase.co`) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Client & Server | Public | Supabase publishable/anon key (RLS enforced) |
| `SUPABASE_SERVICE_ROLE_KEY` | Server only (`admin.ts`, `seed.ts`) | **Yes** | Never prefix `NEXT_PUBLIC_`; rotate prior dev key |
| `UPSTASH_REDIS_REST_URL` | Server only (`rate-limit.ts`, `health/ready`) | **Yes** | Required in prod; auth/AI/upload routes fail closed without it |
| `UPSTASH_REDIS_REST_TOKEN` | Server only (`rate-limit.ts`, `health/ready`) | **Yes** | Required in prod |
| `LLM_PROVIDER` | Server only (`src/lib/ai/index.ts`) | No | `gemini` (demo default — `supportsPdf=true` for PDF & image OCR) or `openai` (images only, `supportsPdf=false`) |
| `LLM_MODEL` | Server only (`src/lib/ai/index.ts`) | No | e.g., `gemini-2.0-flash` or `gpt-4o-mini` |
| `LLM_API_KEY` | Server only (`src/lib/ai/index.ts`) | **Yes** | Server-only API key; rotate prior dev key |
| `CRON_SECRET` | Server only (`jobs/process`) | **Yes** | Random secret `>= 32` chars; rotate prior dev secret |
| `NOTIFY_PROVIDER` | Server (`src/lib/notify/`) | No | `telegram`, `whatsapp_cloud`, or `stub` (see `docs/NOTIFICATIONS.md` for `TELEGRAM_BOT_TOKEN`, `WHATSAPP_*`, `DEMO_NOTIFY_RECIPIENTS`) |
| `ALERT_ESCALATION_MINUTES` | Server & landing (`clinical/alerts.ts`, `outbox.ts`) | No | Escalation target in minutes (default `15`, validated `1–60`) |
| `APP_URL` | Server (`security.ts`, `env.ts`) | No | Production HTTPS origin (used for same-origin CSRF checks) |
| `DATABASE_URL` | Local CLI (`seed.ts`, RLS tests) | **Yes** | Not required in Vercel runtime unless direct `pg` used |
| `SEED_DEFAULT_PASSWORD` | Seed CLI (`supabase/seed.ts`) | **Yes** | Never set on production |
| `NEXT_DIST_DIR` | Build/E2E (`next.config.ts`) | No | Optional `.next-e2e` for isolated E2E runs |
| `STRICT_ENV_VALIDATION` | Server boot (`instrumentation.ts`) | No | Optional `1` outside Vercel to enforce hard boot check |

## 2. Step-by-Step Deployment

### Step A — Supabase Database & Auth
1. In Supabase Dashboard → **Project Settings → Data API → Exposed schemas**, ensure `public, core, clinical, pharmacy, ops` are exposed.
2. In **Authentication → Sign In / Providers & URL Configuration**:
   - Set **Site URL** to your production domain (`https://your-domain.vercel.app`).
   - Add **Redirect URLs**: `https://your-domain.vercel.app/**`.
   - Enable email confirmation and set minimum password length to `8+`.
   - Set JWT expiry (`3600` seconds recommended).
3. In **Authentication → Multi-Factor Authentication**, enable **TOTP** (required for `doctor` and `admin` roles).
4. Verify **Storage → Buckets → `patient-records`** is **Private** (`public = false`, 10 MiB max).
5. Enable Point-in-Time / daily **Database Backups** in Supabase Project Settings.
6. Push all pending migrations (`0001`–`0008`):
   ```powershell
   npx supabase db push --remote
   ```
   *(Never run `npm run seed` against real clinical production databases.)*

### Step B — Upstash Redis
1. Create a serverless Redis database on Upstash (regional proximity to Vercel & Supabase, e.g., `ap-southeast-1` / Mumbai/Singapore).
2. Copy `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` into Vercel Production Environment Variables.
3. **Production fail-closed warning**: In `NODE_ENV=production`, `checkRateLimit()` fails closed with **HTTP 503** on `login`, `register`, `otp`, `upload`, `qr_resolve`, and `ai` whenever Upstash variables are missing — this means `/api/v1/auth/login` itself fails on stage/production until Upstash Redis env vars are configured. Verify live status via `GET /api/v1/health/ready` (`checks.rateLimit.configured` and `checks.notifications.configured`, zero secrets exposed).

### Step C — Vercel Deployment & Cron Schedule
1. Connect the repository root (`sehatsetu/`) to Vercel (`Node.js >= 20.9`).
2. Add all production Environment Variables listed above in **Vercel → Settings → Environment Variables**.
3. Deploy cleanly (`next build`).
4. **Cron Schedule & Sub-Daily Escalation Setup (Important)**:
   - **Vercel Cron plan limits**: Vercel Hobby permits only **once-daily** cron jobs (`vercel.json` keeps `GET /api/v1/jobs/process` at `0 2 * * *` as a daily backup). Sub-daily Vercel Cron (e.g., `*/5 * * * *`) requires a paid **Vercel Pro** plan.
   - **Recommended primary for demo day (`cron-job.org`, every 1–5 minutes)**:
     1. Create a free job at `https://cron-job.org` pointing to `POST https://<your-domain>/api/v1/jobs/process`.
     2. Set schedule to every **1–5 minutes** (use 1 minute on demo day so `ALERT_ESCALATION_MINUTES` targets fire promptly).
     3. Add request header `Authorization: Bearer <CRON_SECRET>` and save (`jobs/process` accepts both `GET` and `POST` with timing-safe `CRON_SECRET` verification).
   - **GitHub Actions fallback (`.github/workflows/outbox-cron.yml`)**:
     1. In GitHub → **Settings → Secrets and variables → Actions**, add repository secrets `APP_URL` (`https://<your-domain>`) and `CRON_SECRET` (`>= 32` random characters). Never print or log these values.
     2. The workflow runs on `schedule: */5 * * * *` and supports manual `workflow_dispatch`, sending `POST $APP_URL/api/v1/jobs/process`.
     3. **Caveat**: GitHub scheduled runs are best-effort and can be delayed by several minutes under runner load, so rely on `cron-job.org` as primary on demo day.
   - Note: Immediate urgent alert dispatch (`alert.notify`) runs directly in the `/api/v1/vitals` and `/api/v1/checkins/[id]` routes right after creation; the periodic scheduler handles `alert.escalate` after `ALERT_ESCALATION_MINUTES` (default `15 min target`) plus retries and cleanup.

## 3. Post-Deploy Smoke-Test Checklist
- [ ] `GET https://<domain>/api/v1/health` returns `200 { status: "ok" }`.
- [ ] `GET https://<domain>/api/v1/health/ready` returns `200 { status: "ready", checks: { db: "ok", redis: "ok" } }`.
- [ ] `GET https://<domain>/patient` unauthenticated returns `307` redirect to `/login?next=%2Fpatient`.
- [ ] `GET https://<domain>/emergency` loads emergency helplines (`108`, `112`) and registers `/sw.js` (Emergency numbers work offline).
- [ ] `GET https://<domain>/api/v1/jobs/process` without Bearer returns `401`; with Bearer returns `200`.
- [ ] Verify response headers include strict per-request nonce `Content-Security-Policy` without `'unsafe-eval'` or script `'unsafe-inline'`.

## 4. Rollback Procedure
1. In Vercel Dashboard → **Deployments**, click **Promote to Production** on the last known good deployment.
2. If a database migration (`0009+`) caused regressions, deploy a forward compensating migration (never rewrite applied migrations `0001`–`0008`).

## 5. Manual Actions Required From Owner
1. **Rotate all credentials** currently in local `.env.local`: OpenAI/LLM API key (`LLM_API_KEY`), Supabase Service Role key (`SUPABASE_SERVICE_ROLE_KEY`), Supabase Postgres password (`DATABASE_URL`), and `CRON_SECRET` (`>= 32` random characters).
2. Provision real **Upstash Redis** REST credentials and add them to Vercel + `.env.local` for production parity.
3. Configure **Supabase Dashboard** settings (Site URL, Redirect URLs, TOTP MFA, Exposed schemas `public, core, clinical, pharmacy, ops`, daily backups).
4. Configure **cron-job.org** (1–5 min primary for demo day) and GitHub Actions secrets (`APP_URL`, `CRON_SECRET`) for `.github/workflows/outbox-cron.yml` targeting `/api/v1/jobs/process`.
