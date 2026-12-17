# Sehat Safe — Rural Continuity-of-Care Platform

Sehat Safe bridges the 15-day gap between visiting doctors in rural clinics by connecting patients, village health workers, doctors, local pharmacies, and administrators on one role-isolated platform. *(Workspace directory: `sehatsetu`.)*

## Architecture & Tech Stack
- **Frontend & API**: Next.js 16 (App Router, TypeScript strict), Tailwind CSS (`Hind`, `Lora`, `Tiro Devanagari Hindi`, `DM Mono`), 360 px mobile-first warm civic theme with Phosphor icons and reduced-motion/low-data controls.
- **Database & Auth**: Supabase Postgres (`30` tables across `core` [5], `clinical` [16], `pharmacy` [6], `ops` [3] in `8` SQL migrations with Row Level Security on every table), Supabase Auth (with mandatory TOTP MFA for `doctor` and `admin`), and private Storage (`patient-records`).
- **Pages & API**: **30** App Router pages (`src/app/`) and **50** `/api/v1` route handlers (`src/app/api/v1/`).
- **Rate Limiting**: Upstash Redis (`@upstash/ratelimit`) with sliding-window buckets on auth, upload, QR resolve, AI, and admin routes.
- **Server-Only AI Adapter**: `src/lib/ai/index.ts` configured via `LLM_PROVIDER`, `LLM_MODEL`, and `LLM_API_KEY` for vision OCR extraction, 7-day check-in summaries, and optional plain-language summaries of FEFO demand-estimate arithmetic. Demo uses `LLM_PROVIDER=gemini` (`supportsPdf=true`) for PDF prescriptions; `openai` supports image OCR only (`supportsPdf=false`) and refuses PDFs explicitly without inventing fields.
- **Pharmacy FEFO Demand Estimate**: `src/lib/pharmacy/forecast.ts` uses expiry-aware First-Expired First-Out (FEFO) filtering to exclude stock that would expire unused, paired with a deterministic prescription-driven demand estimate (`active prescription units + average walk-in use + 20% buffer`, not AI/ML).
- **Clinical Allergy Screening**: `src/lib/clinical/allergy-classes.ts` and `src/lib/clinical/allergy-check.ts` provide class-aware warnings for Penicillins, Macrolides, NSAIDs (excluding paracetamol), and Sulfonamide antibiotics (excluding non-antibiotic sulfonamides such as glimepiride) — basic check, demo scope — does not replace clinical judgement.
- **Deterministic Vital Rules (`docs/ALERT_RULES.md`)**: `src/lib/clinical/alerts.ts` evaluates `bp`, `blood_glucose`, `spo2`, and `temperature` (°C/°F normalized) with watch + urgent demo-default bands (pending clinician review); `heart_rate` and `weight` are explicitly marked `"Recorded only, no alert rule"`.
- **Validation & Testing**: Shared Zod contracts (`src/lib/contracts.ts`), **10** Vitest test files (**67** tests: 63 unit/integration + 4 live Postgres RLS tests in `tests/rls-database.test.ts`), and **3** Playwright E2E spec files (**9** tests).
- **Offline Scope**: Emergency numbers work offline (`/emergency` cached via `/sw.js`). Vitals, check-ins, and dose logs require an online connection and display `"No connection. Your entry was not saved. Try again when you are online."` when disconnected.
- **Portal Live Updates**: Alert, referral, delivery, expiry, and demand-estimate views update every 15 seconds via visibility-aware polling (`src/lib/hooks/useLivePolling.ts`, paused when hidden and refreshed when visible, rather than WebSocket push).
- **Build & Git History**: See [docs/BUILD_TIMELINE.md](docs/BUILD_TIMELINE.md) for the commit-by-commit git log, migration timeline (`0001`–`0008`), and team ownership matrix.

## Setup & Deployment

1. **Environment variables** (`.env.local` from `.env.example`):
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
   - `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`
   - `LLM_PROVIDER`, `LLM_MODEL`, `LLM_API_KEY`
   - `CRON_SECRET`, `APP_URL`, `DATABASE_URL`, `ALERT_ESCALATION_MINUTES` (default `15`, validated `1–60`), `NOTIFY_PROVIDER` (`telegram` / `whatsapp_cloud` / `stub`), `TELEGRAM_BOT_TOKEN`, `DEMO_NOTIFY_RECIPIENTS` (see `docs/NOTIFICATIONS.md`)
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
5. **Background Cron Worker** (call every 1–5 minutes via `cron-job.org` primary for demo day, `.github/workflows/outbox-cron.yml` every 5 min, or `vercel.json` `0 2 * * *` daily backup):
   - `POST /api/v1/jobs/process` (or `GET` from Vercel Cron) with header `Authorization: Bearer $CRON_SECRET`
   - Processes `ocr.extract`, `checkin.summarize`, `alert.notify`, `alert.escalate` (`15 min target` controlled by `ALERT_ESCALATION_MINUTES`), `forecast.refresh`, orphan upload cleanup, and overdue referral flagging.

## Verification Commands

```powershell
npm run ai:verify
npm run ocr:smoke -- tests/fixtures/fictional-rx.pdf
npm run notify:test
npm run type-check
npm run lint
npm test
npm run build
npm run test:e2e
```
