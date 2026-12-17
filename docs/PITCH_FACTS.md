# Sehat Safe — Pitch Facts & Honest Scope

All statements below reflect verified behaviour in the current build (fictional demo records only).

## Verified Capabilities
- **Emergency Access**: Emergency numbers work offline (`/emergency` and `/logo.svg` cached via `public/sw.js`).
- **Online Required for Writes**: Vitals, 7-day check-ins, medicine dose logs, and delivery requests require internet connectivity. When offline, the app reports `"No connection. Your entry was not saved. Try again when you are online."` and never claims data is queued locally.
- **Alert Notifications & Timing**: Urgent alerts queue notifications via configured provider (`telegram` default demo channel, with failure isolation; SMS is pending DLT registration). Portal alert, referral, and pharmacy queues update every 15 seconds via visibility-aware polling (not push/Realtime). Escalation targets `15 min target` (`ALERT_ESCALATION_MINUTES`) when periodic cron calls `/api/v1/jobs/process`.
- **Vital Rules & Symptom Screening**: Deterministic thresholds evaluate `bp`, `blood_glucose`, `spo2` (< 92% urgent), and `temperature` (°C/°F normalized) with watch + urgent demo-default bands (pending clinician review). `heart_rate` and `weight` are `"Recorded only, no alert rule"`. Keyword symptom matching includes basic English/Hindi negation handling.
- **OCR & Clinical Review**: OCR extraction stays `"unverified"` until a clinician confirms; OpenAI refuses PDFs explicitly without inventing fields (`LLM_PROVIDER=gemini` handles PDFs).
- **Allergy Screening**: Class-aware warning covers Penicillins, Macrolides, NSAIDs (excluding paracetamol), and Sulfonamide antibiotics (excluding non-antibiotic sulfonamides such as glimepiride) as a basic check, demo scope. Verified allergies raise strong warnings; unverified entries raise a soft `"Patient-reported, not verified"` notice.
- **Pharmacy FEFO Demand Estimate**: Deterministic arithmetic (`active prescription units + average walk-in use + 20% buffer`) paired with First-Expired First-Out (FEFO) expiry filtering — not AI/ML prediction.

- **Health QR Tokens**: QR codes hold only a random opaque revocable token (never name, phone, or medical data). **QR tokens can be revoked at any time; expiry is the next hardening step.**

## Next Build Roadmap
- Offline queue for vitals and check-ins is the next build
