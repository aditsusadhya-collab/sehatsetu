# Sehat Safe — Build & Git History Timeline (T14)

> **Note on repository history**: Git history in this directory begins on **2026-12-09 19:48:51 +0530** (`542adb7`) with a bulk initial import (`149 files, +32,457 lines`) followed by structured audit/hardening commits on **2026-12-09 – 2026-12-10** (`main`) and **2026-12-17** (`fix/finals-audit`), all recorded under author `SehatSetu Audit <audit@sehatsetu.local>`. Earlier commits, personal branches, or local prototypes prior to 9 Dec are not present in this git history.

---

## 1. Work that existed before 9 Dec

`TODO(team): list earlier repos, prototypes or notes, with dates and links`

---

## 2. Git Commits Grouped by Area (As Recorded in `git log --stat --date=iso`)

### Foundation & Initial Repository Import
- `542adb7` (`2026-12-09 19:48:51 +0530`, Author: `SehatSetu Audit`) — `chore(phase-0): baseline metrics, project map, and repo hygiene` (`149 files, +32,457`): imported migrations `0001`–`0008`, 49 initial `/api/v1` routes, 30 App Router pages, clinical/pharmacy/AI modules, `supabase/seed.ts`, and initial test suites, plus `docs/BASELINE.md`, `docs/PROJECT_MAP.md`, `docs/DEMO_SCRIPT.md`, and `docs/AUDIT_STATE.md`.

### Security & Privacy Hardening
- `05716f4` (`2026-12-09 20:13:36 +0530`, Author: `SehatSetu Audit`) — `chore(phase-1): security audit fixes, proxy.ts nonce CSP, rate limits, XSS removal` (`30 files, +1077/-132`): added `src/proxy.ts` nonce CSP & portal route guard, Upstash fail-closed `checkRateLimit` (`src/lib/rate-limit.ts`), `<img src>` QR XSS removal (`MfaGate.tsx`), upload extension validation (`contracts.ts`), and `docs/SECURITY_AUDIT.md`.
- `bbb83dd` (`2026-12-17 14:43:14 +0530`, Author: `SehatSetu Audit`) — `fix(T13): QR revoke clarity and documented limitation` (`7 files, +102/-6`): updated `src/app/api/v1/qr/resolve/route.ts` to audit-log rejected/forbidden resolves, added explicit `"Revoke / make a new QR"` UI copy (EN/HI), and documented QR expiry limitation in `SECURITY_AUDIT.md` and `PITCH_FACTS.md`.

### Deployment, Cron & Ops
- `80f944f` (`2026-12-09 20:21:17 +0530`, Author: `SehatSetu Audit`) — `chore(phase-2): deployment readiness, cron GET+POST, health/ready, error/loading plumbing, IST dates` (`33 files, +596/-27`): added `vercel.json` (`0 2 * * *`), `GET /api/v1/health/ready`, `GET/POST /api/v1/jobs/process`, `src/instrumentation.ts` + `src/lib/env.ts`, `getTodayIstIso()` (`src/lib/date.ts`), error/loading boundaries, `public/sw.js` hardening, `supabase/config.toml` / `seed.ts` guards, and `docs/DEPLOY.md` / `docs/DEPLOYMENT_AUDIT.md`.
- `94c9d6c` (`2026-12-10 15:13:05 +0530`, Author: `SehatSetu Audit`) — `chore: ignore .vercel link directory` (`1 file, +2`): added `.vercel` to `.gitignore`.
- `2e6b2a6` (`2026-12-17 12:35:36 +0530`, Author: `SehatSetu Audit`) — `fix(T2): make escalation timing real and claims honest` (`17 files, +461/-224`): added `ALERT_ESCALATION_MINUTES`, immediate outbox run after urgent vital/check-in creation, `.github/workflows/outbox-cron.yml` (`*/5 * * * *`), `LandingPageClient.tsx` `"15 min target"` counter, and `cron-job.org` deployment guidance.

### Records & OCR Adapter
- `78dd06c` (`2026-12-17 13:00:05 +0530`, Author: `SehatSetu Audit`) — `fix(T3): never fabricate OCR output for PDFs` (`14 files, +594/-39`): added `PROVIDER_CAPABILITIES` (`supportsPdf`), `UnsupportedProviderFileError`, `MalformedModelOutputError` in `src/lib/ai/index.ts`, explicit `failed` status without fabricated rows, patient guidance on `/patient/records`, `tests/fixtures/fictional-rx.pdf`, and `scripts/ocr-smoke.ts`.

### Doctor Visit & Clinical Safety Rules
- `690336d` (`2026-12-17 13:26:47 +0530`, Author: `SehatSetu Audit`) — `fix(T4): class-aware allergy check` (`8 files, +356/-20`): added clinician-reviewable `ALLERGY_DRUG_CLASSES` (`src/lib/clinical/allergy-classes.ts`) covering Penicillins, Macrolides, NSAIDs, and Sulfonamide antibiotics, and updated `allergy-check.ts` and doctor Rx flow.
- `1b90e82` (`2026-12-17 13:32:18 +0530`, Author: `SehatSetu Audit`) — `fix(T4): seed Co-trimoxazole for sulfa allergy demo` (`3 files, +7/-2`): added Co-trimoxazole to `supabase/seed.ts` and `src/lib/ai/prompts.ts`.
- `a062c73` (`2026-12-17 13:37:23 +0530`, Author: `SehatSetu Audit`) — `fix(T5): soft notice for unverified allergies` (`6 files, +211/-51`): split `findAllergyMatches` into `{ verified, unverified }`, keeping blocks on verified matches only and adding non-blocking `"Patient-reported, not verified"` UI notice.
- `19b945e` (`2026-12-17 13:50:23 +0530`, Author: `SehatSetu Audit`) — `fix(T6): evaluate SpO2 and fever, enable watch tier` (`9 files, +437/-58`): centralized `DEMO_DEFAULT_VITAL_RULES` in `src/lib/clinical/alerts.ts`, added SpO2 & normalized °C/°F temperature rules, enabled BP/glucose watch bands, labelled `heart_rate`/`weight` `"Recorded only, no alert rule"`, and created `docs/ALERT_RULES.md`.
- `7c13578` (`2026-12-17 13:57:35 +0530`, Author: `SehatSetu Audit`) — `fix(T7): negation-aware urgent symptom matching` (`4 files, +169/-8`): added clause-scoped EN/HI negation matching (`isSymptomMatchNegated`) in `src/lib/clinical/alerts.ts`.

### Remote Care & Alert Notifications
- `c37e4ce` (`2026-12-17 11:12:55 +0530`, Author: `SehatSetu Audit`) — `fix(T1): deliver urgent alerts to a real phone` (`21 files, +1622/-10`): created `src/lib/notify/` (`telegram`, `whatsapp_cloud`, `stub`), outbox `alert.notify` triggers with failure isolation, UI delivery status, `docs/NOTIFICATIONS.md`, and `scripts/test-notify.ts`.
- `1190790` (`2026-12-17 12:22:42 +0530`, Author: `SehatSetu Audit`) — `docs(T1): record live telegram notify:test pass` (`1 file, +1/-1`): recorded live Telegram delivery smoke verification in `docs/FINALS_STATE.md`.

### Referrals & Appointments
- Seeded in `542adb7` (`2026-12-09 19:48:51 +0530`), with live polling interval updates in `790fa96` (`2026-12-17 14:12:04 +0530`, `ReferralsBoardView.tsx`) and Hindi patient screen translations in `b633470` (`2026-12-17 14:31:52 +0530`, `src/app/patient/appointments/page.tsx`).

### Pharmacy & FEFO Demand Estimate
- Seeded in `542adb7` (`2026-12-09 19:48:51 +0530`), IST expiry dates wired in `80f944f` (`2026-12-09 20:21:17 +0530`), motion/chart primitives in `8ea070a` (`2026-12-10 12:43:41 +0530`), and honest naming in `4a7f85c` (`2026-12-17 14:02:30 +0530` — `fix(T8): honest naming for demand estimate`, `13 files, +193/-58`, `DEFAULT_DEMAND_BUFFER_PCT = 0.2`, `"prescription-driven demand estimate"`).

### UI, Motion, Branding & i18n
- `517788f` (`2026-12-09 20:24:10 +0530`, Author: `SehatSetu Audit`) — `chore(phase-3): UI audit report and warm civic WCAG AA design system` (`3 files, +124/-5`).
- `abf32b4` (`2026-12-09 23:44:59 +0530`, Author: `SehatSetu Audit`) — `chore(phase-4a): apply warm civic design tokens, fonts, Phosphor Icon wrapper, and shared chrome` (`10 files, +441/-188`).
- `86d7afb` (`2026-12-10 12:22:10 +0530`, Author: `SehatSetu Audit`) — `chore(phase-4b): warm civic styling on public pages and shared clinical views` (`10 files, +194/-104`).
- `db8d388` (`2026-12-10 12:23:26 +0530`, Author: `SehatSetu Audit`) — `chore(phase-4c): apply warm civic tokens, Phosphor icons, and React 19 clean hooks to patient portal` (`8 files, +86/-55`).
- `b095fbb` (`2026-12-10 12:29:18 +0530`, Author: `SehatSetu Audit`) — `chore(phase-4d): apply warm civic tokens, clean React 19 effects, and strict ESLint across staff/admin portals` (`29 files, +300/-102`).
- `8ea070a` (`2026-12-10 12:43:41 +0530`, Author: `SehatSetu Audit`) — `chore(phase-5): React Bits motion primitives, low-data mode, and live polling timestamps` (`23 files, +2211/-132`).
- `8b11b84` (`2026-12-10 12:51:01 +0530`, Author: `SehatSetu Audit`) — `chore(phase-6): centralize brand constant and rename product to Sehaj Sev` (`25 files, +78/-49`).
- `1fb383b` (`2026-12-10 12:56:19 +0530`, Author: `SehatSetu Audit`) — `chore(phase-7): a11y/perf e2e suite and final audit report` (`6 files, +152/-5`).
- `adaee89` (`2026-12-10 13:36:19 +0530`, Author: `SehatSetu Audit`) — `feat(brand): rename to Sehat Safe, add custom BrandLogo everywhere, humanize typography` (`25 files, +159/-109`).
- `d581152` (`2026-12-17 14:07:02 +0530`, Author: `SehatSetu Audit`) — `fix(T9): honest offline claims` (`12 files, +152/-18`).
- `790fa96` (`2026-12-17 14:12:04 +0530`, Author: `SehatSetu Audit`) — `fix(T10): accurate wording for live updates` (`18 files, +259/-67`).
- `b633470` (`2026-12-17 14:31:52 +0530`, Author: `SehatSetu Audit`) — `fix(T11): Hindi for the patient portal` (`19 files, +1631/-400`).

### Documentation & Audit Ledgers
- `423a706` (`2026-12-17 11:02:11 +0530`, Author: `SehatSetu Audit`) — `chore: finals audit baseline and rules` (`3 files, +56`).
- `4a7f9b1` (`2026-12-17 14:36:54 +0530`, Author: `SehatSetu Audit`) — `docs(T12): align docs with code` (`11 files, +74/-45`).

---

## 3. Database Migrations Timeline (`supabase/migrations/`)

| Migration | Area / Phase | Tables, Buckets & Functions Introduced |
| --- | --- | --- |
| `0001_foundation_schema.sql` | Foundation Schema (4 schemas, 30 tables) | Creates `pgcrypto`; schemas `core`, `clinical`, `pharmacy`, `ops`; trigger helpers (`core.set_updated_at`, `clinical.prevent_hard_delete`, `ops.prevent_audit_mutation`); all **30 tables** (`core`: `villages`, `users`, `patients`, `staff`, `consents`; `pharmacy`: `medicines`, `pharmacies`, `batches`, `stock_movements`, `delivery_requests`, `forecasts`; `clinical`: `documents`, `extractions`, `conditions`, `allergies`, `doctor_visits`, `encounters`, `prescriptions`, `prescription_items`, `dose_logs`, `vitals`, `thresholds`, `checkins`, `alerts`, `appointments`, `referrals`, `referral_events`; `ops`: `outbox`, `audit_log`, `idempotency_keys`). |
| `0002_rls_and_transactions.sql` | RLS & Access Control | Enables RLS on every table; revokes clinical deletes and audit mutations; adds `core.current_user_id()`, `core.current_active_role()`, `core.is_verified_staff()`, `core.current_staff_villages()`, `core.is_own_patient()`, `core.patient_in_staff_villages()`, `core.can_access_patient_clinical()`, `ops.admin_verify_staff()`, and `core.register_account_profile()`. |
| `0003_storage_buckets.sql` | Private Document Storage | Creates private bucket `patient-records` (`public = false`, 10 MiB limit, JPEG/PNG/WEBP/PDF allowlist). |
| `0004_phase2_records.sql` | Records, Consent & OCR Review RPCs | Adds `clinical.confirm_document_upload()`, `clinical.review_extraction()`, and `clinical.mark_orphan_pending_documents()`. |
| `0005_phase3_doctor_visit.sql` | Encounters & Prescribing RPCs | Adds `clinical.record_encounter()`, `clinical.issue_prescription()`, and `clinical.upsert_patient_threshold()`. |
| `0006_phase4_remote_care.sql` | Vitals, Alerts & Check-in RPCs | Adds `clinical.record_vital_and_evaluate()`, `clinical.submit_checkin_and_evaluate()`, `clinical.update_alert_status()`, and `clinical.escalate_alert_if_open()`. |
| `0007_phase5_referrals_appointments.sql` | Appointments & Referrals RPCs | Adds `clinical.book_appointment()`, `clinical.create_referral()`, `clinical.transition_referral_status()`, and `clinical.flag_overdue_referrals()`. |
| `0008_phase6_pharmacy.sql` | Pharmacy Pricing & FEFO RPCs | Adds `condition_tag`, `unit_price_inr`, `market_price_inr`, `is_jan_aushadhi` to `pharmacy.medicines`, plus `pharmacy.receive_batch()`, `pharmacy.dispense_stock()`, `pharmacy.get_aggregated_demand_inputs()`, and `pharmacy.get_village_disease_shares()`. |

---

## 4. Who Built What (Team Ownership Matrix)

| Module | Teammate | Can explain without notes? |
| --- | --- | --- |
| Auth and route guard (`src/lib/auth.ts`, `src/proxy.ts`, `src/components/MfaGate.tsx`) | `TODO(team)` | `TODO(team)` |
| Outbox and jobs (`src/lib/outbox.ts`, `src/lib/notify/`, `/api/v1/jobs/*`) | `TODO(team)` | `TODO(team)` |
| RLS and migrations (`supabase/migrations/0001`–`0008`, `tests/rls-database.test.ts`) | `TODO(team)` | `TODO(team)` |
| OCR / AI adapter (`src/lib/ai/index.ts`, `src/lib/ai/prompts.ts`, `scripts/ocr-smoke.ts`) | `TODO(team)` | `TODO(team)` |
| Clinical rules (`src/lib/clinical/alerts.ts`, `allergy-check.ts`, `allergy-classes.ts`, `referrals.ts`) | `TODO(team)` | `TODO(team)` |
| Pharmacy and FEFO (`src/lib/pharmacy/forecast.ts`, `src/lib/pharmacy/service.ts`, `/pharmacy/*`) | `TODO(team)` | `TODO(team)` |
| UI and i18n (`src/app/**`, `src/components/**`, `src/lib/i18n.ts`, `src/lib/patient-i18n.ts`) | `TODO(team)` | `TODO(team)` |
| Deployment (`vercel.json`, `.github/workflows/outbox-cron.yml`, `docs/DEPLOY.md`, `src/lib/env.ts`) | `TODO(team)` | `TODO(team)` |

---

## 5. Judge Q&A Draft: "What did you build during the hackathon?"

> **Draft answer (~half page — replace `TODO(team)` items with verified team dates/notes before the finale):**
>
> We built **Sehat Safe**, a continuity-of-care platform connecting village patients, health workers, visiting doctors (every 15 days), local pharmacies, and administrators on one role-isolated Next.js 16 + Supabase Postgres system.
>
> `TODO(team): add the exact hackathon start date/time and summarize what your team scoped before the first repo import on 9 Dec 2026.` In the repository itself, the core 30-table multi-schema database (`0001`–`0008` across `core`, `clinical`, `pharmacy`, and `ops`), Row Level Security policies, 50 API route handlers, 30 App Router screens, OCR adapter, and pharmacy FEFO logic were committed together on **9 Dec 2026** (`542adb7`), and then hardened through structured engineering passes on **9–10 Dec** and **17 Dec**:
> - **Security & Access Isolation (`05716f4`, `bbb83dd`)**: Server-side `src/proxy.ts` guard with per-request nonce CSP, fail-closed Upstash rate limits in production, mandatory TOTP MFA for doctors/admins, and auditable revocable QR tokens.
> - **Real Alerting & Clinical Safety (`c37e4ce`, `2e6b2a6`, `690336d`, `a062c73`, `19b945e`, `7c13578`)**: Deterministic BP/glucose/SpO2/fever alert rules, clause-scoped EN/HI symptom negation handling, class-aware allergy screening with non-blocking unverified notices, and Telegram bot dispatch via `ops.outbox`.
> - **Fail-Safe AI & Honest Pharmacy Tooling (`78dd06c`, `4a7f85c`)**: Refusal of unsupported PDFs on OpenAI (zero fabricated fields, human review required before timeline promotion) and expiry-aware FEFO stock filtering paired with transparent arithmetic for demand estimates.
> - **Village Usability & Accessibility (`abf32b4`–`adaee89`, `d581152`–`b633470`)**: Warm civic WCAG 2.1 AA theme, 360 px mobile layout, visibility-aware 15 s polling, honest emergency-only offline scope, and full Hindi translations across all 9 patient portal screens.
>
> `TODO(team): assign each teammate who speaks to Backend/RLS, Clinical Safety/OCR, Pharmacy FEFO, and Frontend/Hindi QA during the 2-minute Q&A.`
