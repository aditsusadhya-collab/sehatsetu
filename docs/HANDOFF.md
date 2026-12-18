# Sehat Safe — New Developer Handoff Guide

## 1. What Sehat Safe Is
**Sehat Safe** keeps primary care connected during the 15 days between visiting-doctor camps across rural village clusters. Patients log vitals, check-ins, and prescriptions (with a full Hindi patient portal), village health workers review OCR uploads and overdue referrals, doctors review prioritised queues with class-aware allergy checks and urgent alerts, and village pharmacists manage expiry-aware (FEFO) stock and Jan Aushadhi cost savings.
*Naming note*: The repository folder, package name, and Vercel/GitHub URL slug still read **SehatSetu** (`sehatsetu`), while **every user-visible screen, title, email, and document uses "Sehat Safe" (`सेहत सेफ़`)** (see [docs/NAMING.md](NAMING.md)).

---

## 2. Architecture & Folder Map

```mermaid
flowchart TD
  Users["People: Patient · Health Worker · Doctor (TOTP MFA) · Pharmacist · Admin (TOTP MFA)"]
  UI["Next.js 16 App Router (src/app/ — 30 pages, warm 360px theme, EN/HI)"]
  API["API Layer (src/app/api/v1/ — 51 Route Handlers, Zod, Upstash Rate Limits)"]
  Rules["Deterministic Clinical & Pharmacy Logic (src/lib/clinical/, src/lib/pharmacy/)"]
  DB["Supabase Postgres (30 RLS tables across core, clinical, pharmacy, ops) · Auth · Storage"]
  Outbox["Outbox Worker (/api/v1/jobs/process via external cron every 1-5 min)"]
  AI["Server AI Adapter (src/lib/ai/ — OCR + advisory summaries only; NEVER alerts)"]
  Notify["Outbound Alerts (src/lib/notify/ — Telegram / WhatsApp Cloud / stub)"]

  Users --> UI
  UI --> API
  API --> Rules
  API --> DB
  DB --> Outbox
  Outbox --> AI
  Outbox --> Notify
```

| Area | Path | Purpose |
| --- | --- | --- |
| **Role Portals (UI)** | `src/app/` | Public (`/`, `/login`, `/register`, `/emergency`), Patient (`/patient/*`, 9 EN/HI pages), Health Worker (`/health-worker/*`, 5 pages), Doctor (`/doctor/*`, 7 pages), Pharmacist (`/pharmacy/*`, 4 pages), Admin (`/admin`). |
| **API Routes** | `src/app/api/v1/` | `51` handlers across `auth/` (`login`, `register`, `logout`, `me`, `language`, `demo-people`, `demo-login`), `patients/`, `vitals/`, `alerts/`, `checkins/`, `documents/`, `extractions/`, `encounters/`, `prescriptions/`, `referrals/`, `appointments/`, `batches/`, `expiring/`, `forecasts/`, `delivery-requests/`, `dispense/`, `qr/`, `jobs/process`, `health/ready`. |
| **Notifications** | `src/lib/notify/` | Pluggable `telegram`, `whatsapp_cloud`, and `stub` alert senders (`alert.notify` / `alert.escalate`), 5 s timeout, failure-isolated from alert writes. |
| **Clinical Rules** | `src/lib/clinical/` | Deterministic vital rules (`bp`, `blood_glucose`, `spo2`, `temperature`; `heart_rate`/`weight` recorded-only), EN/HI symptom negation, and class-aware allergy checks (`Penicillins`, `Macrolides`, `NSAIDs`, `Sulfonamide antibiotics`). |
| **Pharmacy & Savings** | `src/lib/pharmacy/` | FEFO expiry filtering, prescription-driven `demand estimate` (+20% buffer, not AI/ML), and Jan Aushadhi vs market savings (`savings.ts`). |
| **Server AI Adapter** | `src/lib/ai/` | `gemini` (`supportsPdf=true`) and `openai` (image-only, rejects PDFs without fabricating fields); prompt checks & OCR review safety. |
| **Database & Seeds** | `supabase/` | `migrations/0001`–`0008` (30 tables, strict RLS, no hard-delete triggers on `clinical.*`), `seed.ts` (baseline), `seed-demo.ts` (13 `@sehatsafe.example` personas + relative 15d clinical history). |
| **Ops Scripts** | `scripts/` | `check-demo-data.ts` (`npm run demo:check`), `verify-ai-prompts.ts`, `ocr-smoke.ts`, `test-notify.ts`. |
| **Documentation** | `docs/` | `DEMO_RUNBOOK.md`, `DEMO_ACCOUNTS.md`, `DEMO_SCRIPT.md`, `NOTIFICATIONS.md`, `DEPLOY.md`, `ALERT_RULES.md`, `COMPLIANCE_ROADMAP.md`, `SECRETS_SCAN.md`, `PITCH_FACTS.md`, `BUILD_TIMELINE.md`, `FINALS_RULES.md`, `FINALS_STATE.md`. |

---

## 3. Local Setup (In Order)

1. **Clone & enter the app folder**:
   ```powershell
   git clone <REPO_URL>
   cd sehatsetu
   ```
2. **Install exact locked dependencies**:
   ```powershell
   npm ci
   ```
3. **Create `.env.local` from template**:
   ```powershell
   Copy-Item .env.example .env.local
   ```
4. **Fill `.env.local`** using the table below (ask the project owner over a secure channel — zero secrets are in git).

| Env Variable | Purpose | Secret? | Where to Get It |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project REST URL | No | Supabase Dashboard → Project Settings → API |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase public anon/publishable key | No (public) | Supabase Dashboard → Project Settings → API |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only admin DB/Auth key (bypasses RLS) | **Yes** | Supabase Dashboard → Project Settings → API |
| `DATABASE_URL` | Direct Postgres URI for migrations & `rls-database.test.ts` | **Yes** | Supabase Dashboard → Project Settings → Database |
| `UPSTASH_REDIS_REST_URL` | Distributed rate limiter endpoint (fail-closed in prod) | No / Infra | Upstash Console → Redis Database → REST API |
| `UPSTASH_REDIS_REST_TOKEN` | Upstash REST bearer token | **Yes** | Upstash Console → Redis Database → REST API |
| `LLM_PROVIDER` | Server OCR model provider (`gemini` for PDF + image, `openai` image-only) | No | Set `gemini` for demo |
| `LLM_MODEL` | Model ID (`gemini-2.0-flash` or OpenAI vision model) | No | Provider docs |
| `LLM_API_KEY` | Server-only LLM API key for OCR/summaries | **Yes** | Google AI Studio or OpenAI Platform |
| `CRON_SECRET` | Bearer secret protecting `/api/v1/jobs/process` (32+ chars) | **Yes** | Generate (`openssl rand -hex 32`); must match GitHub Actions / `cron-job.org` |
| `APP_URL` | Canonical origin (`http://localhost:3000` locally, Vercel URL in prod) | No | Localhost or Vercel deployment domain |
| `ALERT_ESCALATION_MINUTES` | Escalation target window (`1–60`, default `15`) | No | Config value (matches landing badge) |
| `NOTIFY_PROVIDER` | Outbound urgent alert channel (`telegram`, `whatsapp_cloud`, `stub`) | No | Demo uses `telegram` (SMS awaits India DLT) |
| `TELEGRAM_BOT_TOKEN` | BotFather token for outbound urgent phone alerts | **Yes** | Telegram `@BotFather` |
| `DEMO_NOTIFY_RECIPIENTS` | JSON map `{"doctor":"<chatId>","health_worker":"<chatId>"}` | **Yes (chat IDs)** | Telegram `getUpdates` (see `docs/NOTIFICATIONS.md`) |
| `WHATSAPP_ACCESS_TOKEN` / `WHATSAPP_PHONE_NUMBER_ID` / `WHATSAPP_API_VERSION` | Optional WhatsApp Cloud API config | **Yes** (token) | Meta Developer Console (only if `NOTIFY_PROVIDER=whatsapp_cloud`) |
| `SEED_DEFAULT_PASSWORD` | Password set for seeded fictional accounts (`npm run seed:demo`) | **Yes** | Owner / password manager |
| `DEMO_LOGIN_PASSWORD` | Optional override if different from `SEED_DEFAULT_PASSWORD` | **Yes** | Optional |
| `DEMO_MODE` | Enables `/api/v1/auth/demo-people`, `/demo-login`, `"DEMO MODE"` banner & picker (`false` default) | No | Set `true` ONLY on fictional demo DB |
| `DEMO_TOTP_SECRETS` | Server-only JSON map of demo Base32 TOTP secrets for doctor/admin `aal2` | **Yes** | Printed once by `npm run seed:demo -- --confirm-demo-db` |

5. **Expose schemas & apply SQL migrations** (in Supabase Dashboard **Project Settings → Data API → Exposed schemas**, include `public, core, clinical, pharmacy, ops`; in **Authentication → Multi-Factor Authentication**, enable **TOTP**):
   ```powershell
   npx supabase db push --remote
   ```
6. **Seed the 13 fictional demo accounts & 15-day clinical dataset**:
   ```powershell
   npm run seed:demo -- --confirm-demo-db
   ```
   Copy the printed `DEMO_TOTP_SECRETS={...}` line into `.env.local` (and Vercel).
7. **Verify live seeded counts**:
   ```powershell
   npm run demo:check
   ```
8. **Run the local dev server**:
   ```powershell
   npm run dev
   ```
   *Note*: If port `3000` is already in use, run `npm run dev -- -p 3001` (and update `APP_URL=http://localhost:3001` for same-origin/notify tests).

---

## 4. Demo Mode Safeguards
- **Server-only gating**: `DEMO_MODE` defaults to `false`. When `false`, `GET /api/v1/auth/demo-people` and `POST /api/v1/auth/demo-login` return `404` and zero demo UI renders.
- **Strict eligibility**: Only accounts whose email ends with `@sehatsafe.example` **and** carry server-side `app_metadata.is_demo === true` appear in the picker or can sign in via `accountKey`. Real users cannot use `demo-login`, and doctors/admin still pass real server-side TOTP MFA challenge (`aal2`) via `DEMO_TOTP_SECRETS`.
- **Hard Rule**: **NEVER enable `DEMO_MODE=true` on any database that contains real patient data**, and always reset `DEMO_MODE=false` right after the finale.
- See [docs/DEMO_ACCOUNTS.md](DEMO_ACCOUNTS.md) for all 13 personas & codes (`DR-GM-001`, `SS-RMP-0001`, `SS-KSP-0003` Adreesha Das, etc.) and [docs/DEMO_RUNBOOK.md](DEMO_RUNBOOK.md) for the stage checklist.

---

## 5. Deployment (Vercel, Cron & Telegram)
- **Vercel env vars**: Mirror all required variables from Section 3 into **Vercel → Project Settings → Environment Variables**. Missing `UPSTASH_REDIS_REST_*` causes production auth/upload/AI routes to fail closed with **HTTP 503**.
- **Cron outbox worker**: Call `POST $APP_URL/api/v1/jobs/process` every 1–5 minutes with header `Authorization: Bearer $CRON_SECRET`. Configure `cron-job.org` as primary for demo day, `.github/workflows/outbox-cron.yml` (`*/5 * * * *`) as backup, and `vercel.json` (`0 2 * * *`) as daily fallback (see [docs/DEPLOY.md](DEPLOY.md)).
- **Telegram alerts**: Follow [docs/NOTIFICATIONS.md](NOTIFICATIONS.md) to create the BotFather bot, grab chat IDs, set `NOTIFY_PROVIDER=telegram`, `TELEGRAM_BOT_TOKEN`, and `DEMO_NOTIFY_RECIPIENTS`, then test with `npm run notify:test`.

---

## 6. Step 2 Quality Gate Results (Recorded 2026-12-18)

| Check | Command | Outcome | Notes / Scope |
| --- | --- | --- | --- |
| Dependencies | `npm ci --offline` | **PASSED** (`exit 0`) | Installed 483 packages cleanly from local cache. |
| TypeScript | `npm run type-check` | **PASSED** (`exit 0`) | `tsc --noEmit` — zero errors. |
| ESLint | `npm run lint` | **PASSED** (`exit 0`) | `eslint .` — zero errors or warnings. |
| Unit & Contract Tests | `npx vitest run --exclude tests/rls-database.test.ts` | **PASSED** (`13` files, `84` tests) | Excludes `tests/rls-database.test.ts` (live Postgres RLS requires online `DATABASE_URL`). |
| Production Build | `npm run build` | **PASSED** (`exit 0`) | Next.js 16.5.1 (Turbopack) compiled & generated 42/42 routes cleanly (run outside offline sandbox for Google Fonts). |
| Live DB / Browser / Telegram | `demo:check`, `seed:demo`, `test:e2e`, `notify:test` | **UNVERIFIED in this gate** | Requires live Supabase/Telegram/browser runtime (`demo:check` passed earlier on `geukjtcyguxafhphmnpg` with 13 accounts before `DEMO_TOTP_SECRETS` was pasted). |

---

## 7. Finals Audit Status (From `FINALS_STATE.md`)

| Phase | Audit Item | Priority | Status | Commit | Summary |
| --- | --- | --- | --- | --- | --- |
| Phase 1 | T1 escalation sends nothing | P0 | DONE | `c37e4ce`, `1190790` | Added `src/lib/notify/` (`telegram`, `whatsapp_cloud`, `stub`), outbox triggers, UI delivery status, `docs/NOTIFICATIONS.md`, and `npm run notify:test`. |
| Phase 2 | T2 cron daily | P0 | DONE | `2e6b2a6` | Added `ALERT_ESCALATION_MINUTES` (`1–60`, default `15`), `outbox-cron.yml`, `cron-job.org` guide (`docs/DEPLOY.md`), `"min target"` UI counter. |
| Phase 3 | T3 OpenAI PDF OCR | P0 | DONE | `78dd06c` | Added `supportsPdf` gate, explicit PDF refusal on OpenAI (`0` fabricated rows), `tests/fixtures/fictional-rx.pdf`, `npm run ocr:smoke`. |
| Phase 4 | T4 allergy class map | P1 | DONE | `690336d`, `1b90e82` | Added `ALLERGY_DRUG_CLASSES` (Penicillins, Macrolides, NSAIDs, Sulfonamide antibiotics excluding glimepiride) + seeded `Co-trimoxazole`. |
| Phase 5 | T5 unverified allergies | P2/low | DONE | `a062c73` | Separated verified blocking warnings from soft non-blocking `"Patient-reported, not verified"` EN/HI notices. |
| Phase 6 | T6 vital rules | P1 | DONE | `19b945e` | Added centralized `DEMO_DEFAULT_VITAL_RULES` (`bp`, `blood_glucose`, `spo2`, `temperature`; `heart_rate`/`weight` recorded-only) + `docs/ALERT_RULES.md`. |
| Phase 7 | T7 symptom negation | P1 | DONE | `7c13578` | Clause-scoped EN/HI negation matcher with safety bias on mixed/uncertain text. |
| Phase 8 | T8 forecast naming | P2/low | DONE | `4a7f85c` | Renamed pharmacy `"forecast"` / `"AI"` wording to prescription-driven `"Demand estimate"` leading with FEFO unused-expiry counts. |
| Phase 9 | T9 offline claim | P2/low | DONE | `d581152` | Softened claims to `"Emergency numbers work offline"`; honest offline save-error banner; created `docs/PITCH_FACTS.md`. |
| Phase 10 | T10 polling vs push | P2/low | DONE | `790fa96` | Centralized `15s` visibility-aware polling + `"Updated hh:mm:ss"` labels; removed push/WebSocket overclaims. |
| Phase 11 | T11 Hindi patient portal | P1 | DONE | `b633470` | Full spoken-Hindi translation of all 9 patient portal screens (`src/lib/patient-i18n.ts`), `docs/HINDI_GLOSSARY.md`, `localStorage` + DB persistence. |
| Phase 12 | T12 docs vs code | P2/low | DONE | `4a7f9b1` | Created `docs/DOC_CODE_CONSISTENCY.md` aligning route/table/test/cache counts across all docs and redacting project ref from `AUDIT_STATE.md`. |
| Phase 13 | T13 QR expiry | P2/low | DONE | `bbb83dd` | Documented revocable QR token limitation, clarified `"Revoke / make a new QR"` EN/HI button, ensured `ops.audit_log` on every resolve. |
| Phase 14 | T14 commit history | P2/low | DONE | `e591db5` | Created `docs/BUILD_TIMELINE.md` directly from git history + `0001`–`0008` migrations with `TODO(team)` ownership placeholders. |
| Phase 15 | T15 landing counters and map | P1 | DONE | `a3396b2` | Server-rendered landing counters (`6`, `15d`, `5`, `15 min target`) and 6-sector map schematic fallback visible without JavaScript. |
| Phase 16 | Naming, claims, secrets, compliance | P0 | DONE | `0dea604` | Unified branding to `"Sehat Safe"`, created `docs/CLAIMS_CHECKLIST.md`, `docs/SECRETS_SCAN.md`, `docs/COMPLIANCE_ROADMAP.md`, extended `health/ready`, AI consent disclosures. |
| Phase 17 | Demo path, README, CI, pitch facts | P0 | DONE | `333c567` | UX wins (`"Since last visit"`, top urgent banner, generic Rx savings), `.github/workflows/ci.yml`, `LICENSE`, `DEMO_RUNBOOK.md`, 4:30 `DEMO_SCRIPT.md`, MoHFW stats in `PITCH_FACTS.md`. |
| Phase 17-A | Demo accounts & one-click login | P0 | DONE | `067d11a`, `037251f` | 13 `@sehatsafe.example` personas, idempotent `seed:demo`, server TOTP `aal2` challenge, replaced `Sunita Yadav` (`SS-KSP-0003`) with `Adreesha Das` (low-BP override + Psychiatry referral). |
| Phase 17-B | Live DB demo people picker | P0 | DONE | `655943f`, `d076272`, `767b89d` | `npm run demo:check`, `GET /api/v1/auth/demo-people?role=...`, 2-step live role-to-people picker, `/register?role=patient` card, doctor header code/division, `seed-demo` timeouts & counts. |

---

## 8. Open UNVERIFIED Items, Priority TODOs & Finale Freeze Rules

### UNVERIFIED Items (Ordered by Priority)
1. **P0 — Re-run `npm run seed:demo -- --confirm-demo-db` & save `DEMO_TOTP_SECRETS`**: Previous `seed:demo` run failed at `pharmacies` (`PGRST116`), now fixed in `767b89d`. Must run cleanly to print `DEMO_TOTP_SECRETS`, paste into `.env.local` & Vercel, and confirm `SEED COMPLETE`.
2. **P0 — Doctor/Admin live `aal2` one-click login + `/login` live picker in browser**: Verify clicking Doctor A/B/C & Admin succeeds with `DEMO_TOTP_SECRETS` set, and test all 5 roles + `"Create new patient"` + `"Switch demo user"` on local and Vercel deployments.
3. **P0 — Live Vercel environment & readiness check**: Verify Vercel `NEXT_PUBLIC_SUPABASE_URL` matches `.env.local`, confirm `DEMO_MODE=true`, `SEED_DEFAULT_PASSWORD`, `DEMO_TOTP_SECRETS`, Upstash, `LLM_PROVIDER=gemini`, Telegram, and `CRON_SECRET` via `GET https://<vercel-url>/api/v1/health/ready`.
4. **P0 — External 1–5 min Cron + 2-minute live escalation dry run**: Trigger `cron-job.org` / `.github/workflows/outbox-cron.yml` with `ALERT_ESCALATION_MINUTES=2` on staging and observe Telegram alert + escalation.
5. **P0 — Live `npm run ocr:smoke` on the exact demo prescription file** with `LLM_PROVIDER=gemini` (`supportsPdf=true`).
6. **P1 — Live Postgres RLS tests & authenticated Playwright E2E**: Run `npx vitest run tests/rls-database.test.ts` (needs `DATABASE_URL`) and `npm run test:e2e` against seeded Supabase.
7. **P1 — Team `TODO(team)` items**:
   - Native Hindi speaker review of `docs/HINDI_GLOSSARY.md`.
   - Clinician sign-off on demo vital thresholds in `docs/ALERT_RULES.md`.
   - Add live URL, screenshots, and `TODO(team)` ownership / 2023–24 MoHFW figure verification in `README.md`, `docs/BUILD_TIMELINE.md`, and `docs/PITCH_FACTS.md`.

### What Must NOT Be Done Before the 20 Dec Finale
- **NO new database migrations** after **18 Dec** (and zero schema changes without explicit owner approval).
- **NO new modules, roles, UI redesigns, or AI model swaps**.
- **NEVER commit `.env*` or secret values**, never rewrite/rebase/force-push git history, and **NEVER enable `DEMO_MODE=true` on real patient data**.

---

## 9. Verification & Test Commands

| Command | Requires Live DB / Keys? | What It Verifies |
| --- | --- | --- |
| `npm run type-check` | No | Strict TypeScript check (`tsc --noEmit`). |
| `npm run lint` | No | ESLint across `src/`, `tests/`, `scripts/`. |
| `npm run ai:verify` | No | AI prompt safety & FEFO price-comparison sanity script. |
| `npx vitest run --exclude tests/rls-database.test.ts` | No | Offline unit & API contract tests (`13` files, `84` tests). |
| `npx vitest run tests/rls-database.test.ts` | **Yes (`DATABASE_URL`)** | Structural + live Postgres cross-role RLS isolation tests. |
| `npm run build` | Network (Google Fonts) | Full Next.js production build across all 42 routes. |
| `npm run test:e2e` | **Yes (local server + Supabase env)** | Playwright 360 px UI, Hindi & axe accessibility specs (`PLAYWRIGHT_PATIENT_*` for portal tests). |
| `npm run demo:check` | **Yes (Supabase URL + Service Role)** | Prints target host, `DEMO_MODE`, and live demo user counts/codes. |
| `npm run notify:test` | **Yes (`TELEGRAM_BOT_TOKEN` + `DEMO_NOTIFY_RECIPIENTS`)** | Sends one fictional urgent test alert to Telegram. |
| `npm run ocr:smoke -- tests/fixtures/fictional-rx.pdf` | **Yes (`LLM_API_KEY`)** | Runs server AI OCR adapter directly on a test prescription file. |

---

## 10. Owner Checklist
- [ ] Add the new developer as a collaborator on GitHub (**Settings → Collaborators → Write access**) or ask them to fork.
- [ ] Send secrets (`.env.local` values: `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`, `UPSTASH_REDIS_REST_TOKEN`, `LLM_API_KEY`, `CRON_SECRET`, `TELEGRAM_BOT_TOKEN`, `DEMO_NOTIFY_RECIPIENTS`, `SEED_DEFAULT_PASSWORD`, `DEMO_TOTP_SECRETS`) **only through a secure channel** (password manager or one-time secret link) — never by chat, email, or inside the repository.
- [ ] Confirm Vercel Environment Variables are set for the deployed build (`DEMO_MODE`, `SEED_DEFAULT_PASSWORD`, `DEMO_TOTP_SECRETS`, Supabase, Upstash, Gemini LLM, Telegram, `CRON_SECRET`), then redeploy.
- [ ] Rotate any secret that appeared in `docs/SECRETS_SCAN.md` or was ever shared informally.
- [ ] Set `DEMO_MODE=false` on Vercel right after the finale ends.
