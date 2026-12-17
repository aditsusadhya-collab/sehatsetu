# Finals Audit State

Branch: `fix/finals-audit` (started from `main`, tagged `pre-finals-audit`)
Baseline: `docs/FINALS_BASELINE.md`

| Phase | Audit item | Priority | Status | Commit | Notes |
| --- | --- | --- | --- | --- | --- |
| Phase 1 | T1 escalation sends nothing | P0 | DONE | fix(T1) | Added `src/lib/notify/` (`telegram`, `whatsapp_cloud`, `stub`), outbox triggers, UI delivery status, `docs/NOTIFICATIONS.md`, and `npm run notify:test`. Stub test & 41 unit tests passed; live `telegram` `notify:test` UNVERIFIED pending local `TELEGRAM_BOT_TOKEN` & `DEMO_NOTIFY_RECIPIENTS`. |
| Phase 2 | T2 cron daily | P0 | TODO | | |
| Phase 3 | T3 OpenAI PDF OCR | P0 | TODO | | |
| Phase 4 | T4 allergy class map | P1 | TODO | | |
| Phase 5 | T5 unverified allergies | P2/low | TODO | | |
| Phase 6 | T6 vital rules | P1 | TODO | | |
| Phase 7 | T7 symptom negation | P1 | TODO | | |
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
