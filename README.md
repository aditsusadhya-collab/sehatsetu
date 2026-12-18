# Sehat Safe

[![CI](https://github.com/aditsusadhya-collab/sehatsetu/actions/workflows/ci.yml/badge.svg)](https://github.com/aditsusadhya-collab/sehatsetu/actions/workflows/ci.yml)

Keeps care connected during the 15 days between doctor visits.

- **Live URL**: `TODO(team): add deployed Vercel URL`
- **Health check endpoint**: `GET /api/v1/health/ready` (reports DB, Redis rate limit, and notification provider readiness without exposing secrets)
- **Workspace directory**: `sehatsetu`

---

## Screenshots *(TODO(team): replace placeholders before pitch)*

| Landing & Schematic Map | Doctor Queue & Urgent Alert | Patient Hindi Portal & Pharmacy FEFO |
| --- | --- | --- |
| `TODO(team): add screenshot` | `TODO(team): add screenshot` | `TODO(team): add screenshot` |

---

## Architecture (Where AI Is Used vs. Where It Is Not)

```mermaid
flowchart TD
  Users["People: Patient · Health Worker · Doctor (TOTP) · Pharmacist · Admin (TOTP)"]
  NextUI["Next.js 16 App Router (30 pages, 360px warm civic UI, EN/HI Patient Portal)"]
  NextAPI["Next.js API Handlers (51 routes under /api/v1/, Zod validation, Upstash rate limits)"]

  Supabase["Supabase: Postgres (30 tables, RLS on all 30) · Auth + TOTP MFA · Private Storage"]
  Rules["Deterministic Rules (NO AI): Vital alerts, negation check, class allergy warning, FEFO math, 15m escalation"]
  Outbox["Outbox Worker (/api/v1/jobs/process via cron every 1-5 min + immediate trigger on urgent alert)"]
  AI["Server AI Adapter (AI USED ONLY HERE): Prescription OCR (unverified until confirmed) & advisory summaries"]
  Notify["Notification Channel (NO AI): Telegram Bot API / WhatsApp Cloud / stub (SMS pending DLT)"]

  Users --> NextUI
  NextUI --> NextAPI
  NextAPI --> Rules
  NextAPI --> Supabase
  Supabase --> Outbox
  Outbox --> AI
  Outbox --> Notify
```

- **AI IS used only for**: server-side prescription OCR (`LLM_PROVIDER=gemini` for PDFs and photos; `openai` supports photos only and rejects PDFs explicitly), optional 7-day check-in trend wording, and optional plain-language summaries of FEFO stock math. OCR fields stay marked `"unverified"` until a clinician confirms them.
- **AI is NOT used for**: vital-sign alerts (`bp`, `blood_glucose`, `spo2`, `temperature`), symptom negation matching, class-aware allergy warnings, urgent-alert escalation timing, or FEFO demand-estimate arithmetic.

---

## Demo Credentials & Runbook

See [docs/DEMO_RUNBOOK.md](docs/DEMO_RUNBOOK.md), [docs/DEMO_ACCOUNTS.md](docs/DEMO_ACCOUNTS.md) for the 13 seeded fictional `@sehatsafe.example` personas, and [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md) for the 4:30 presentation flow.

- **One-click demo login (`/login` & landing `Try the demo`)**: Controlled by server env `DEMO_MODE` (`false` by default; `POST /api/v1/auth/demo-login` returns `404` when off). Only flagged `@sehatsafe.example` accounts keyed by `accountKey` are accepted; `doctor` and `admin` still complete a real server-side TOTP MFA challenge (`DEMO_TOTP_SECRETS`) to reach `aal2`. Never enable `DEMO_MODE` on a real-patient database.

---

## Setup & Verification Commands

1. Copy `.env.example` to `.env.local` and configure Supabase (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`), Upstash (`UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`), LLM (`LLM_PROVIDER`, `LLM_MODEL`, `LLM_API_KEY`), cron (`CRON_SECRET`, `APP_URL`), and notifications (`ALERT_ESCALATION_MINUTES=15`, `NOTIFY_PROVIDER`, `TELEGRAM_BOT_TOKEN`, `DEMO_NOTIFY_RECIPIENTS`).
2. Expose `public, core, clinical, pharmacy, ops` in Supabase Dashboard **Data API → Exposed schemas**, and enable **TOTP** MFA.
3. Apply migrations & seed fictional demo data:
   ```powershell
   npx supabase db push --remote
   npm run seed:demo -- --confirm-demo-db
   ```
4. Verify locally (no database required for type-check, lint, prompt check, and offline unit tests):
   ```powershell
   npm run type-check
   npm run lint
   npm run ai:verify
   npx vitest run --exclude tests/rls-database.test.ts
   npm run notify:test
   npm run ocr:smoke -- tests/fixtures/fictional-rx.pdf
   npm run build
   npm run test:e2e
   ```

---

## Honest Limitations

- **Offline access**: Emergency numbers work offline (`/emergency` and `/logo.svg` cached via `/sw.js`). Vitals, check-ins, and dose logs require internet connectivity and show `"No connection. Your entry was not saved. Try again when you are online."` when disconnected.
- **Portal refresh cadence**: Alert, referral, delivery, expiry, and demand-estimate views update every 15 seconds via visibility-aware polling (pauses when hidden, refreshes on focus), not WebSocket push.
- **Escalation & alerts**: Urgent phone alerts deliver through Telegram while India SMS DLT registration is pending. Escalation targets `15 min target` (`ALERT_ESCALATION_MINUTES`), driven by an external cron calling `/api/v1/jobs/process`.
- **Vital thresholds & allergy screening**: Vital bounds are demo defaults pending clinician review; `heart_rate` and `weight` are `"Recorded only, no alert rule"`. Allergy checking is `"basic check, demo scope — does not replace clinical judgement"`.
- **QR expiry**: Health QR tokens hold zero PII and can be revoked at any time; DB expiry TTL is deferred past the 18 Dec freeze.

---

## Project History, Developer Handoff & Licence

- New developer handoff guide: [docs/HANDOFF.md](docs/HANDOFF.md)
- Build & commit history: [docs/BUILD_TIMELINE.md](docs/BUILD_TIMELINE.md)
- Licence: [LICENSE](LICENSE) (MIT)
