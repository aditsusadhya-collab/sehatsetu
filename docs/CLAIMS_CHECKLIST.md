# Claims Checklist (Phase 16)

Every user-visible and pitch claim audited against verified tests and screens.

| Claim | Where | Proven By (test / screen) | Status |
| --- | --- | --- | --- |
| Product name is **Sehat Safe** (`सेहत सेफ़`) | `src/lib/brand.ts`, `i18n.ts`, `PortalShell`, `PublicHeader`, `PortalFooter`, `README.md`, `DEMO_SCRIPT.md` | `tests/contracts-and-security.test.ts` (brand test + old-name scan) | **Verified** |
| `"Tested against WCAG 2.1 AA on public pages"` (softened from `"WCAG 2.1 AA compliant"`) | `src/components/PortalFooter.tsx`, `docs/DESIGN_SYSTEM.md` | `tests/e2e/a11y-and-perf.spec.ts`, `tests/e2e/patient-hindi.spec.ts` (`/` and `/emergency`) | **Verified (public pages)** |
| `"Primary Health Desk 104 (example)"` (labelled illustrative example) | `src/components/PortalFooter.tsx` | Static footer label with explicit `(example)` qualifier | **Verified (honest label)** |
| `"Emergency numbers work offline"` (`/emergency` cached via `/sw.js`; writes require connectivity) | `src/lib/i18n.ts`, `LandingPageClient.tsx`, `public/sw.js`, `README.md`, `DEMO_SCRIPT.md` | `tests/contracts-and-security.test.ts` (T9 overclaim scan + offline message check) | **Verified** |
| Portal queues & pharmacy views update every 15 seconds via visibility-aware polling (never `"real-time"` / `"immediately"`) | `src/lib/hooks/useLivePolling.ts`, `AlertsQueueView`, `ReferralsBoardView`, `/pharmacy/*`, `DEMO_SCRIPT.md` | `tests/contracts-and-security.test.ts` (T10 polling pause/resume & zero-overclaim scan) | **Verified** |
| `"15 min target"` alert escalation (via `/api/v1/jobs/process` & cron) and Telegram urgent phone delivery | `LandingPageClient.tsx`, `src/lib/outbox.ts`, `src/lib/notify/`, `.github/workflows/outbox-cron.yml`, `docs/DEPLOY.md` | `tests/phase4-remote-care.test.ts`, `tests/notify.test.ts`, live `npm run notify:test` | **Verified (with external scheduler)** |
| Prescription-driven FEFO demand estimate (`active prescriptions + walk-in avg + 20% buffer`, never `"AI-powered"` / `"predictive"`) | `src/lib/pharmacy/forecast.ts`, `/pharmacy/forecasts`, `src/lib/i18n.ts`, `README.md` | `tests/phase6-pharmacy.test.ts` | **Verified** |
| Deterministic vital rules (`bp`, `blood_glucose`, `spo2`, `temperature` — marked `"demo default, pending clinician review"`; `heart_rate`/`weight` `"Recorded only, no alert rule"`) | `src/lib/clinical/alerts.ts`, `/patient/vitals`, `docs/ALERT_RULES.md` | `tests/phase4-remote-care.test.ts` | **Verified** |
| Class-aware allergy warnings (`basic check, demo scope`) + soft `"Patient-reported, not verified"` notice | `src/lib/clinical/allergy-classes.ts`, `allergy-check.ts`, `/doctor/patients/[id]` | `tests/phase3-doctor-visit.test.ts` | **Verified** |
| Server-rendered landing counters (`6`, `15d`, `5`, `15 min target`) & 6-sector map fallback visible without JS | `src/app/page.tsx`, `LandingPageClient.tsx`, `VillageClusterMap.tsx` | `tests/landing-ssr.test.tsx`, `tests/e2e/landing-ssr-nojs.spec.ts` | **Verified** |
| Zero real phone numbers or personal emails (`*.example` only; `+919000000000` dummy format placeholder) | `supabase/seed.ts`, `src/app/register/page.tsx`, `docs/DEMO_SCRIPT.md` | Contact scan across `src/`, `docs/`, `README.md` | **Verified** |
