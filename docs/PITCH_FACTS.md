# Sehat Safe — Pitch Facts & Honest Scope

All statements below reflect verified behaviour in the current build (fictional demo records only).

## Sourced Rural Care Problem
- **Source**: *Health Dynamics of India (2022–23)*, Ministry of Health & Family Welfare (MoHFW), as reported by *ThePrint*:
  - **4,413 specialists in position against 21,964 required** at rural Community Health Centres (**79.9% shortfall**).
  - By contrast, the shortfall of doctors at rural Primary Health Centres is **under 4% (976 posts)**.
  - *Verification note*: The newer **2023–24 edition** (released May 2026) reportedly shows **about 63% of sanctioned specialist posts vacant** — `TODO(team): verify exact 2023-24 MoHFW table figures against the primary PDF before quoting live`.

## Pilot Model & Metrics
- **Two measurable pilot metrics**:
  1. **Missed-referral rate** (percentage of specialist referrals reaching an outcome without silent drop-off).
  2. **Time from urgent reading to clinician action** (median minutes from patient/HW vital entry to doctor acknowledgement).
- **Buyer / Payer & First Pilot**: State health department or primary-care NGO paying per village cluster; starting with **one PHC cluster** (a small set of outreach villages linked to one doctor + local pharmacy).

## Verified Capabilities
- **Emergency Access**: Emergency numbers work offline (`/emergency` and `/logo.svg` cached via `public/sw.js`).
- **Online Required for Writes**: Vitals, 7-day check-ins, medicine dose logs, and delivery requests require internet connectivity. When offline, the app reports `"No connection. Your entry was not saved. Try again when you are online."` and never claims data is queued locally.
- **Alert Notifications & Timing**: Urgent alerts queue notifications via configured provider (`telegram` default demo channel, with failure isolation; SMS is pending DLT registration). Portal alert, referral, and pharmacy queues update every 15 seconds via visibility-aware polling (not push/Realtime). Escalation targets `15 min target` (`ALERT_ESCALATION_MINUTES`) when periodic cron calls `/api/v1/jobs/process`.
- **Vital Rules & Symptom Screening**: Deterministic thresholds evaluate `bp`, `blood_glucose`, `spo2` (< 92% urgent), and `temperature` (°C/°F normalized) with watch + urgent demo-default bands (pending clinician review). `heart_rate` and `weight` are `"Recorded only, no alert rule"`. Keyword symptom matching includes basic English/Hindi negation handling.
- **OCR & Clinical Review**: OCR extraction stays `"unverified"` until a clinician confirms; OpenAI refuses PDFs explicitly without inventing fields (`LLM_PROVIDER=gemini` handles PDFs).
- **Allergy Screening**: Class-aware warning covers Penicillins, Macrolides, NSAIDs (excluding paracetamol), and Sulfonamide antibiotics (excluding non-antibiotic sulfonamides such as glimepiride) as a basic check, demo scope. Verified allergies raise strong warnings; unverified entries raise a soft `"Patient-reported, not verified"` notice.
- **Pharmacy FEFO Demand Estimate**: Deterministic arithmetic (`active prescription units + average walk-in use + 20% buffer`) paired with First-Expired First-Out (FEFO) expiry filtering — not AI/ML prediction.
- **Health QR Tokens**: QR codes hold only a random opaque revocable token (never name, phone, or medical data). **QR tokens can be revoked at any time; expiry is the next hardening step.**
- **Sensitive Records & Mental Health**: Mental-health data is treated as sensitive: it is consent-gated and visible only to linked clinicians.

## Honest Limits List
- **Offline scope**: Emergency numbers work offline only; writes require connectivity.
- **Live updates**: Portal lists poll every 15 seconds when visible (not push/Realtime).
- **Allergy & vital rules**: Allergy class check is basic/demo-scope, and default vital thresholds remain demo defaults pending clinician review.
- **Notifications**: Urgent alerts go via Telegram while SMS awaits DLT registration in India.

## Next Build Roadmap
- Offline queue for vitals and check-ins is the next build

## Likely Judge Questions & Short Answers
- **Q: Is AI making diagnoses or raising alerts?**
  No. Vital alerts, symptom negation, allergy class warnings, escalation timing, and FEFO stock estimates are 100% deterministic code. AI is used only server-side to transcribe uploaded prescriptions (marked `"unverified"` until confirmed) and generate advisory wording.
- **Q: Why Telegram instead of SMS right now?**
  India TRAI DLT registration for transactional SMS takes several days; Telegram gives reliable phone alerts during the pilot/demo over the same `NotificationProvider` interface (`SMS is pending DLT registration`).
- **Q: What happens when a rural patient is completely offline?**
  `/emergency` (108/112 helplines) still opens offline; entering vitals shows an honest offline warning rather than silently failing. `Offline queue for vitals and check-ins is the next build`.
- **Q: How is patient privacy enforced for village data & pharmacy views?**
  All 30 Postgres tables enforce Row Level Security; consent grants gate record uploads and OCR; village epidemiology hides counts `< 5`; doctors and admins require TOTP MFA; OCR data processing location is disclosed in consent screens (`COMPLIANCE_ROADMAP.md` details planned DPDP 2023 & ABDM alignment).
- **Q: Who on the team built which part, and what happens right after the hackathon?**
  `TODO(team): assign speaker answers for pilot partner outreach and post-hackathon engineering roadmap.`
