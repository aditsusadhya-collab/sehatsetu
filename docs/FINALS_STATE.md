# Finals Audit State

Branch: `fix/finals-audit` (started from `main`, tagged `pre-finals-audit`)
Baseline: `docs/FINALS_BASELINE.md`

| Phase | Audit item | Priority | Status | Commit | Notes |
| --- | --- | --- | --- | --- | --- |
| Phase 1 | T1 escalation sends nothing | P0 | DONE | fix(T1) (`c37e4ce`) | Added `src/lib/notify/` (`telegram`, `whatsapp_cloud`, `stub`), outbox triggers, UI delivery status, `docs/NOTIFICATIONS.md`, and `npm run notify:test`. Unit tests (8 files, 41 tests) and live `telegram` `npm run notify:test` (`externalId: 11`) passed. |
| Phase 2 | T2 cron daily | P0 | DONE | fix(T2) | Added `ALERT_ESCALATION_MINUTES` (1–60, default 15), `scheduleAlertEscalationJob` + immediate outbox run on vitals/check-ins, `.github/workflows/outbox-cron.yml` (`*/5 * * * *`), `docs/DEPLOY.md` (`cron-job.org` primary, Vercel Hobby limits), and `"min target"` / `"मि. लक्ष्य"` landing counter driven by server constant. Unit tests (8 files, 41 tests) passed; live Supabase 2-min cron end-to-end wait UNVERIFIED offline. |
| Phase 3 | T3 OpenAI PDF OCR | P0 | DONE | fix(T3) | Mode A: added `PROVIDER_CAPABILITIES` (`supportsPdf`), `UnsupportedProviderFileError`, `MalformedModelOutputError`, `documents.status='failed'` on OCR errors (zero invented extraction rows), failed extraction UI guidance (`"Upload a photo, or try again with a different file."`), `tests/fixtures/fictional-rx.pdf`, and `npm run ocr:smoke`. 8 test files (46 tests), `type-check`, `lint`, `ai:verify` passed; local `ocr:smoke` confirmed `LLM_PROVIDER=openai` (`supportsPdf=false`) explicitly refuses PDFs; live Gemini/image `ocr:smoke` UNVERIFIED locally until user switches `LLM_PROVIDER=gemini` or supplies a demo prescription file. |
| Phase 4 | T4 allergy class map | P1 | DONE | fix(T4) | Added clinician-reviewable `ALLERGY_DRUG_CLASSES` (`src/lib/clinical/allergy-classes.ts`) covering Penicillins, Macrolides, NSAIDs (excluding paracetamol), and Sulfonamide antibiotics (excluding glimepiride); updated `allergy-check.ts`, prescriptions API, doctor Rx UI, `README.md`, `DEMO_SCRIPT.md`, plus seeded `Co-trimoxazole` (`160/800 mg`) in `supabase/seed.ts` and `prompts.ts`. 8 test files (48 tests), `type-check`, `lint`, `ai:verify` passed. |
| Phase 5 | T5 unverified allergies | P2/low | DONE | fix(T5) | Separated `findAllergyMatches` into `{ verified, unverified }` with Phase 4 class matching on both; `POST /api/v1/prescriptions` blocks only on verified allergies; doctor UI renders distinct non-blocking `"Patient-reported, not verified"` (and Hindi) info notice with icon. 8 test files (49 tests), `type-check`, `lint` passed; live interactive doctor UI check UNVERIFIED offline. |
| Phase 6 | T6 vital rules | P1 | DONE | fix(T6) | Added single `DEMO_DEFAULT_VITAL_RULES` (`src/lib/clinical/alerts.ts`, marked `"demo default, pending clinician review"`) enabling BP/glucose watch bands, SpO2 (`<92%` urgent, `92–94%` watch), temperature (`°C`/`°F` normalized: `>=38.0°C`/`100.4°F` watch, `>=39.5°C`/`103.1°F` or `<35.0°C`/`95.0°F` urgent), and `"Recorded only, no alert rule"` on `heart_rate`/`weight`; preserved override precedence (`buildEffectiveThresholdMap`), updated UI/API + `docs/ALERT_RULES.md`. 8 test files (53 tests), `type-check`, `lint` passed; live Supabase UI check UNVERIFIED offline. |
| Phase 7 | T7 symptom negation | P1 | DONE | fix(T7) | Added clause-scoped `isSymptomMatchNegated` (`SYMPTOM_NEGATION_PRECEDING_WINDOW=4`, `SYMPTOM_NEGATION_FOLLOWING_WINDOW=2` for Hindi) in `src/lib/clinical/alerts.ts`, supporting `छाती/सीने में दर्द`, EN/HI negations, contrast boundaries (`but`), and safety bias when mixed or unsure; documented keyword-matching limit in `docs/ALERT_RULES.md`. 8 test files (54 tests), `type-check`, `lint` passed. |
| Phase 8 | T8 forecast naming | P2/low | TODO | | |
| Phase 9 | T9 offline claim | P2/low | TODO | | |
| Phase 10 | T10 polling vs push | P2/low | TODO | | |
| Phase 11 | T11 Hindi patient portal | P1 | TODO | | |
| Phase 12 | T12 docs vs code | P2/low | TODO | | |
| Phase 13 | T13 QR expiry | P2/low | TODO | | |
| Phase 14 | T14 commit history | P2/low | TODO | | |
| Phase 15 | T15 landing counters and map | P1 | TODO | | |
| Phase 16 | naming, claims, secrets, compliance | P0 | TODO | | |
| Phase 17 | demo path, README, CI, pitch facts | P0 | TODO | | |
