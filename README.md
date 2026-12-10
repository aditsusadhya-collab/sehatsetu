# Sehaj Sev — Rural Continuity-of-Care Platform

Sehaj Sev bridges the 15-day gap between visiting doctors in rural clinics by connecting patients, village health workers, doctors, local pharmacies, and administrators on one role-isolated platform. *(Workspace package/directory: `sehatsetu`.)*

## Architecture & Tech Stack
- **Frontend & API**: Next.js 16 (App Router, TypeScript strict), Tailwind CSS (`Noto Sans`, `Noto Sans Devanagari`, `Source Serif 4`, `IBM Plex Mono`), 360 px mobile-first warm civic theme with Phosphor icons and reduced-motion/low-data controls.
- **Database & Auth**: Supabase Postgres (`core`, `clinical`, `pharmacy`, `ops` schemas with Row Level Security on every table), Supabase Auth (with mandatory TOTP MFA for `doctor` and `admin`), and private Storage (`patient-records`).
- **Rate Limiting**: Upstash Redis (`@upstash/ratelimit`) with sliding-window buckets on auth, upload, QR resolve, AI, and admin routes.
- **Server-Only AI Adapter**: `src/lib/ai/index.ts` configured via `LLM_PROVIDER`, `LLM_MODEL`, and `LLM_API_KEY` for vision OCR extraction, 7-day check-in summaries, and plain-language pharmacy forecast explanations.
- **Validation & Testing**: Shared Zod contracts (`src/lib/contracts.ts`), Vitest unit + integration + live Postgres RLS tests, and Playwright E2E tests.

## Setup & Deployment

1. **Environment variables** (`.env.local` from `.env.example`):
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
   - `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`
   - `LLM_PROVIDER`, `LLM_MODEL`, `LLM_API_KEY`
   - `CRON_SECRET`, `APP_URL`, `DATABASE_URL`
2. **Expose Supabase Data API schemas**:
   - In Supabase Dashboard → **Project Settings → Data API → Exposed schemas**, include `public, core, clinical, pharmacy, ops`.
   - In **Authentication → Multi-Factor Authentication**, enable **TOTP**.
3. **Apply all 8 SQL migrations**:
   ```powershell
   npx supabase db push --remote
   ```
4. **Seed fictional demo data** (6 demo village sectors, 5 common conditions with 2–3 Jan Aushadhi vs market priced medicines each, pharmacies, initial batches, default vital thresholds, and fictional accounts):
   ```powershell
   npm run seed
   ```
5. **Background Cron Worker** (call every 1–5 minutes in production via Vercel Cron or scheduler):
   - `POST /api/v1/jobs/process` with header `Authorization: Bearer $CRON_SECRET`
   - Processes `ocr.extract`, `checkin.summarize`, `alert.escalate` (15-min urgent escalation), `forecast.refresh`, orphan upload cleanup, and overdue referral flagging.

## Verification Commands

```powershell
npm run ai:verify
npm run type-check
npm run lint
npm test
npm run build
npm run test:e2e
```
