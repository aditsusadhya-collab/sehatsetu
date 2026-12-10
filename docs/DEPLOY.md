# Sehat Safe — Production Deployment Runbook (`Vercel` + `Supabase` + `Upstash`)

## 1. Environment Variable Matrix

| Variable Name | Where Used | Secret? | Notes |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Client & Server | Public | Project HTTPS URL (`https://<ref>.supabase.co`) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Client & Server | Public | Supabase publishable/anon key (RLS enforced) |
| `SUPABASE_SERVICE_ROLE_KEY` | Server only (`admin.ts`, `seed.ts`) | **Yes** | Never prefix `NEXT_PUBLIC_`; rotate prior dev key |
| `UPSTASH_REDIS_REST_URL` | Server only (`rate-limit.ts`, `health/ready`) | **Yes** | Required in prod; auth/AI/upload routes fail closed without it |
| `UPSTASH_REDIS_REST_TOKEN` | Server only (`rate-limit.ts`, `health/ready`) | **Yes** | Required in prod |
| `LLM_PROVIDER` | Server only (`src/lib/ai/index.ts`) | No | `openai` or `gemini` |
| `LLM_MODEL` | Server only (`src/lib/ai/index.ts`) | No | e.g., `gpt-4o-mini` |
| `LLM_API_KEY` | Server only (`src/lib/ai/index.ts`) | **Yes** | Server-only API key; rotate prior dev key |
| `CRON_SECRET` | Server only (`jobs/process`) | **Yes** | Random secret `>= 32` chars; rotate prior dev secret |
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

### Step C — Vercel Deployment & Cron Schedule
1. Connect the repository root (`sehatsetu/`) to Vercel (`Node.js >= 20.9`).
2. Add all production Environment Variables listed above in **Vercel → Settings → Environment Variables**.
3. Deploy cleanly (`next build`).
4. **Cron Schedule Note (Important)**:
   - `vercel.json` defines `GET /api/v1/jobs/process` at `0 2 * * *` (once daily, compatible with Vercel Hobby).
   - **To meet the 15-minute urgent alert escalation SLA**, either:
     - Upgrade to **Vercel Pro** and change schedule to `*/5 * * * *`, **or**
     - Configure an external HTTPS scheduler (GitHub Actions scheduled workflow, `cron-job.org`, or Upstash QStash) calling `POST https://<your-domain>/api/v1/jobs/process` every `1–5` minutes with header `Authorization: Bearer <CRON_SECRET>`.

## 3. Post-Deploy Smoke-Test Checklist
- [ ] `GET https://<domain>/api/v1/health` returns `200 { status: "ok" }`.
- [ ] `GET https://<domain>/api/v1/health/ready` returns `200 { status: "ready", checks: { db: "ok", redis: "ok" } }`.
- [ ] `GET https://<domain>/patient` unauthenticated returns `307` redirect to `/login?next=%2Fpatient`.
- [ ] `GET https://<domain>/emergency` loads offline-ready helplines (`108`, `112`) and registers `/sw.js`.
- [ ] `GET https://<domain>/api/v1/jobs/process` without Bearer returns `401`; with Bearer returns `200`.
- [ ] Verify response headers include strict per-request nonce `Content-Security-Policy` without `'unsafe-eval'` or script `'unsafe-inline'`.

## 4. Rollback Procedure
1. In Vercel Dashboard → **Deployments**, click **Promote to Production** on the last known good deployment.
2. If a database migration (`0009+`) caused regressions, deploy a forward compensating migration (never rewrite applied migrations `0001`–`0008`).

## 5. Manual Actions Required From Owner
1. **Rotate all credentials** currently in local `.env.local`: OpenAI/LLM API key (`LLM_API_KEY`), Supabase Service Role key (`SUPABASE_SERVICE_ROLE_KEY`), Supabase Postgres password (`DATABASE_URL`), and `CRON_SECRET` (`>= 32` random characters).
2. Provision real **Upstash Redis** REST credentials and add them to Vercel + `.env.local` for production parity.
3. Configure **Supabase Dashboard** settings (Site URL, Redirect URLs, TOTP MFA, Exposed schemas `public, core, clinical, pharmacy, ops`, daily backups).
4. Choose **Vercel Pro** `*/5 * * * *` or external 2-minute scheduler targeting `/api/v1/jobs/process`.
