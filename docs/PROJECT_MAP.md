# Sehat Safe — Project Map

## Tech Stack Versions (`package.json`)
- **Framework**: `next` `^16.5.1` (Turbopack, App Router), `react` `^19.0.0`, `react-dom` `^19.0.0`
- **Language & Validation**: `typescript` `^5.8.2` (strict), `zod` `^4.6.7`
- **Styling, Motion & Icons**: `tailwindcss` `^3.4.17`, `autoprefixer` `^10.4.20`, `postcss` `^8.5.1`, `@phosphor-icons/react` `^2.1.10`, `motion` `^15.0.2`
- **Database & Auth**: `@supabase/supabase-js` `^2.49.1`, `@supabase/ssr` `^0.6.1`, `pg` `^8.14.1`
- **Rate Limiting**: `@upstash/ratelimit` `^2.0.5`, `@upstash/redis` `^1.34.9`
- **Testing & Tooling**: `vitest` `^5.1.2`, `@playwright/test` `^1.51.1`, `@axe-core/playwright` `^4.14.1`, `eslint` `^9.22.0`, `eslint-config-next` `^16.5.1`, `tsx` `^4.19.3`

## Folder Tree (Depth 3, Excluding `node_modules` / Build Caches)
```text
sehatsetu/
├── .env.example
├── .github/workflows/outbox-cron.yml
├── .gitignore
├── AGENTS.md
├── README.md
├── eslint.config.mjs
├── next.config.ts
├── package.json
├── package-lock.json
├── playwright.config.ts
├── postcss.config.mjs
├── tailwind.config.ts
├── tsconfig.json
├── vercel.json
├── vitest.config.ts
├── docs/                     # Audit reports, runbooks, FINALS_*, DOC_CODE_CONSISTENCY.md
├── public/
│   ├── logo.svg
│   └── sw.js                 # Cache name: sehatsafe-emergency-v1 (/emergency, /logo.svg)
├── scripts/
│   ├── ocr-smoke.ts
│   ├── test-notify.ts
│   └── verify-ai-prompts.ts
├── src/
│   ├── instrumentation.ts    # Calls validateProductionEnv() at boot
│   ├── proxy.ts              # Next.js 16 nonce CSP + portal session/role guard
│   ├── app/                  # 30 App Router pages & 50 /api/v1 route handlers
│   ├── components/           # Shared UI components + motion/ wrappers
│   ├── lib/                  # Auth, AI, brand, clinical, date, hooks, notify, i18n, pharmacy, rate-limit, security
│   └── types/                # database.ts domain types
├── supabase/
│   ├── config.toml
│   ├── seed.ts
│   └── migrations/           # 0001 through 0008 (30 tables total)
└── tests/
    ├── e2e/                  # 3 Playwright specs (9 tests): smoke, a11y-and-perf, patient-hindi
    ├── fixtures/             # fictional-rx.pdf
    └── *.test.ts             # 10 Vitest files (67 tests: 63 unit/integration + 4 RLS tests)
```

## Environment Variables (Names Only)
- **Public (`NEXT_PUBLIC_*`)**: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- **Server / Secrets**: `SUPABASE_SERVICE_ROLE_KEY`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `LLM_PROVIDER`, `LLM_MODEL`, `LLM_API_KEY`, `CRON_SECRET`, `APP_URL`, `ALERT_ESCALATION_MINUTES`, `NOTIFY_PROVIDER`, `TELEGRAM_BOT_TOKEN`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `DEMO_NOTIFY_RECIPIENTS`, `DATABASE_URL`, `SEED_DEFAULT_PASSWORD`
- **Build / Test Flags**: `NEXT_DIST_DIR`, `STRICT_ENV_VALIDATION`, `PLAYWRIGHT_PORT`, `PLAYWRIGHT_BASE_URL`, `PLAYWRIGHT_PATIENT_EMAIL`, `PLAYWRIGHT_PATIENT_PASSWORD`, `CI`, `NODE_ENV`, `VITEST`

## App Routes (Pages vs API)

### Page Routes (30 app pages)
- **Public**: `/` (landing), `/login`, `/register`, `/emergency`
- **Patient (`/patient/*`, role `patient`)**: `/patient`, `/patient/appointments`, `/patient/checkin`, `/patient/medicines`, `/patient/privacy`, `/patient/qr`, `/patient/records`, `/patient/timeline`, `/patient/vitals`
- **Health Worker (`/health-worker/*`, role `health_worker`)**: `/health-worker`, `/health-worker/alerts`, `/health-worker/patients/[id]`, `/health-worker/referrals`, `/health-worker/review`
- **Doctor (`/doctor/*`, role `doctor`)**: `/doctor`, `/doctor/alerts`, `/doctor/patients/[id]`, `/doctor/queue`, `/doctor/referrals`, `/doctor/scan`, `/doctor/visits`
- **Pharmacist (`/pharmacy/*`, role `pharmacist`)**: `/pharmacy`, `/pharmacy/deliveries`, `/pharmacy/expiry`, `/pharmacy/forecasts`
- **Admin (`/admin/*`, role `admin`)**: `/admin`

### API Routes (50 routes under `src/app/api/v1/`)
- **Health & Meta**: `GET /api/v1/health`, `GET /api/v1/health/ready`, `GET /api/v1/villages`, `GET /api/v1/villages/map`
- **Auth & Identity**: `POST /api/v1/auth/login`, `POST /api/v1/auth/register`, `POST /api/v1/auth/logout`, `GET /api/v1/auth/me`, `PATCH /api/v1/auth/language`
- **Patients & Consent & QR**: `GET/POST /api/v1/patients`, `GET/PATCH /api/v1/patients/[id]`, `POST /api/v1/patients/[id]/qr`, `GET /api/v1/patients/[id]/summary`, `PUT /api/v1/patients/[id]/thresholds`, `GET /api/v1/patients/[id]/timeline`, `POST /api/v1/qr/resolve`, `GET/POST/DELETE /api/v1/consents`
- **Documents & OCR**: `POST /api/v1/documents/upload-url`, `GET /api/v1/documents/[id]`, `POST /api/v1/documents/[id]/confirm`, `GET /api/v1/extractions/pending`, `PATCH /api/v1/extractions/[id]/review`
- **Doctor & Clinical**: `GET /api/v1/doctor/queue`, `GET/POST /api/v1/doctor-visits`, `POST /api/v1/encounters`, `POST /api/v1/prescriptions`, `GET/POST /api/v1/vitals`, `GET /api/v1/reminders`, `POST /api/v1/dose-logs`, `GET /api/v1/checkins`, `POST /api/v1/checkins/[id]`, `GET /api/v1/alerts`, `PATCH /api/v1/alerts/[id]`
- **Appointments & Referrals**: `GET /api/v1/slots`, `GET/POST /api/v1/appointments`, `PATCH /api/v1/appointments/[id]`, `GET/POST /api/v1/referrals`, `PATCH /api/v1/referrals/[id]/status`
- **Pharmacy**: `GET /api/v1/medicines`, `GET/POST /api/v1/batches`, `POST /api/v1/dispense`, `GET /api/v1/expiring`, `GET /api/v1/forecasts`, `GET/POST /api/v1/delivery-requests`, `PATCH /api/v1/delivery-requests/[id]`
- **Admin & Ops**: `GET /api/v1/admin/staff`, `PATCH /api/v1/staff/[id]/verify`, `GET /api/v1/audit-log`, `GET /api/v1/jobs/failed`, `GET/POST /api/v1/jobs/process`

## Shared Components (`src/components/`)
- `PortalShell.tsx` — role shell, nav links, session loader, MFA gate, language switcher
- `PublicHeader.tsx`, `PortalFooter.tsx`, `BrandLogo.tsx`, `Icon.tsx`, `ServiceWorkerRegister.tsx`
- `MfaGate.tsx` — TOTP enrollment/verification UI
- `StatusBadge.tsx` — ok/watch/urgent/neutral status pill
- `VillageClusterMap.tsx` — static 6-village schematic SVG map
- `AlertsQueueView.tsx`, `ReferralsBoardView.tsx`, `PatientTimelineView.tsx` — shared clinical views
- `LandingPageClient.tsx` + `motion/*` — landing view and motion wrappers (`MotionProvider`)

## Domain Libraries & Database (`30` tables across `8` migrations)
- **Core libs**: `src/lib/auth.ts`, `src/lib/brand.ts`, `src/lib/contracts.ts`, `src/lib/csp.ts`, `src/lib/date.ts`, `src/lib/env.ts`, `src/lib/files.ts`, `src/lib/i18n.ts`, `src/lib/patient-i18n.ts`, `src/lib/outbox.ts`, `src/lib/patient-access.ts`, `src/lib/qr.ts`, `src/lib/rate-limit.ts`, `src/lib/security.ts`, `src/lib/audit.ts`, `src/lib/hooks/useLivePolling.ts`
- **Notifications, AI, Clinical & Pharmacy**: `src/lib/notify/`, `src/lib/ai/{index,prompts}.ts`, `src/lib/clinical/{alerts,allergy-check,allergy-classes,referrals}.ts`, `src/lib/pharmacy/{forecast,service}.ts`
- **Supabase clients**: `src/lib/supabase/{admin,client,server}.ts`
- **Migrations (`supabase/migrations/`)**: `0001_foundation_schema.sql` .. `0008_phase6_pharmacy.sql` defining **30 tables** (`core`: 5, `clinical`: 16, `pharmacy`: 6, `ops`: 3)
