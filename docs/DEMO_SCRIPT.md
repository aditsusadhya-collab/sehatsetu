# Sehat Safe — 4:30 Hackathon Demo Script

All demo records are **fictional**. Every claim below matches [docs/CLAIMS_CHECKLIST.md](CLAIMS_CHECKLIST.md) and verified code behaviour.

- **Cut order if running long**: cut **Referral board (3:00–3:30)** first, then **Pharmacy demand estimate (3:30–4:00)** — **NEVER cut the 188/122 Urgent BP Alert & phone notification**.

---

## 0:00 – 0:35 | Landing & Sourced Rural Care Problem
1. Show `/` at desktop zoom (110–125%): highlight the tagline **"Keeps care connected during the 15 days between doctor visits"**, the **English / हिंदी** toggle, and always-visible **108 / 112 Emergency** bar (**Emergency numbers work offline** via `/sw.js`; vitals, check-ins, and dose logs require internet connectivity).
2. Cite the MoHFW *Health Dynamics of India 2022–23* gap: **79.9% specialist shortfall** at rural CHCs (4,413 in position vs 21,964 required), while doctor shortfall at rural PHCs is under 4% (976) — care breaks in the 15-day window *between* visits.
3. Show the **6-sector cluster schematic** (`Sector 1 – Kishanpur` to `Sector 6 – Rampur`, server-rendered without blocking on JS) and point to the `"Try the demo"` buttons (Patient, Health Worker, Pharmacy only; Doctor stays TOTP-protected).

## 0:35 – 1:15 | Health Worker Uploads Prescription & Confirms OCR
1. Switch to **Health Worker** (`/health-worker/review` or patient upload flow): upload the test prescription (`fictional-rx.pdf` via Gemini OCR adapter).
2. Emphasise safety rule: OCR extraction is marked **Unverified** until a clinician confirms it, and the app refuses PDFs cleanly rather than inventing fields if an image-only provider is configured.
3. Confirm the extracted allergy/condition onto the patient's record so it appears cleanly on the patient **Timeline** and Hindi **Patient Portal**.

## 1:15 – 2:05 | BP 188/122 Urgent Alert & Phone Notification *(NEVER CUT)*
1. Switch to **Patient** (`/patient/vitals` — optionally toggled to हिंदी): enter systolic **188**, diastolic **122**.
2. Show the deterministic clinical alert banner (`"Call 108 / 112 now"`) triggered without any LLM involved (deterministic rules for `bp`, `blood_glucose`, `spo2`, `temperature`, with negation-aware symptom matching; `heart_rate` and `weight` marked *"Recorded only, no alert rule"*).
3. Show the **phone buzzing via Telegram** from outbox job `alert.notify` (`alert.escalate` targets `15 min target` via external cron if unacknowledged; SMS is pending DLT registration).
4. Point to `/doctor/alerts`: portal queues update every 15 seconds via visibility-aware polling, displaying `"Notified via Telegram at hh:mm"` and the full-width top **Urgent Alert** banner with elapsed time and a single **Acknowledge** button.

## 2:05 – 2:55 | Doctor Reviews Alert, Class Allergy Warning & Generic Savings
1. Switch to **Doctor** (pre-authenticated with TOTP MFA) on `/doctor/queue`: cards rank **urgent alerts first** with the `"Since last visit (15d)"` summary.
2. Open the patient record (`/doctor/patients/[id]`): click **Acknowledge** on the urgent alert, then attempt to add **Amoxicillin** for a **Penicillin-allergic** patient → show the class-aware warning (*basic check, demo scope — does not replace clinical judgement*; unverified allergies show a softer *"Patient-reported, not verified"* notice).
3. Swap to an affordable **Jan Aushadhi generic** option (e.g., Metformin / Amlodipine) and highlight the live calculation: **"Saves ₹X versus market (illustrative demo prices)"**. Complete the visit.

## 2:55 – 3:25 | Referral Board *(First Cut if Running Long)*
1. Open the referral board (`/doctor/referrals` or `/health-worker/referrals`): show open and overdue follow-up tasks tracked with mandatory outcome notes so referrals between PHC and specialist clinics are not dropped silently.

## 3:25 – 3:55 | Pharmacy Demand Estimate & RLS Isolation *(Second Cut if Running Long)*
1. Switch to **Pharmacist** (`/pharmacy/forecasts` and `/pharmacy/expiry`):
   - Highlight expiry-aware **FEFO** stock filtering showing **units that would expire unused**, paired with deterministic prescription-driven **Demand estimate** (`active prescriptions + average walk-in use + 20% buffer`, explicitly *not* AI/ML).
   - Note that Postgres Row Level Security (`RLS`) blocks the pharmacist from any clinical patient notes or PII (`< 5` k-anonymity floor on village aggregates).

## 3:55 – 4:30 | Architecture & Closing
1. Recap cleanly: **AI stays strictly inside server-side prescription OCR and optional plain-language summaries**; safety rules, vital alerts, allergy checks, FEFO math, and notifications are 100% deterministic, consent-gated, and logged. Close on `/emergency` or the architecture diagram (`30` RLS tables, mandatory staff verification + clinician TOTP).
