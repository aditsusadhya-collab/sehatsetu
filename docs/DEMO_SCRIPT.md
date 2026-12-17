# Sehat Safe — 3-Minute Hackathon Demo Script

All demo records are fictional.

## 0:00 – 0:30 | The Rural Care Problem & Emergency Helplines
1. Open `/` at 360 px or desktop:
   - Show the **English / हिंदी** toggle and always-visible **108 / 112 Emergency** bar (open `/emergency` and state honestly: **Emergency numbers work offline** via `/sw.js`; vitals, check-ins, and dose logs require internet connectivity).
   - Click sectors on the **6-Village Schematic Cluster Map** (`Sector 1 – Kishanpur` through `Sector 6 – Rampur`) showing scheduled 15-day doctor visits and pharmacy coverage without satellite tiles.

## 0:30 – 1:10 | Consent-Gated Records, QR & Vision OCR (Phase 2)
1. Sign in as Patient (`patient.rampur.seed@sehatsetu.example`) → open **My QR** (`/patient/qr`) showing a random revocable token with zero PII.
2. Open **Privacy** (`/patient/privacy`) → grant `record_upload` and `ai_ocr` consent.
3. Open **Upload** (`/patient/records`) → upload a photo/PDF prescription; highlight that extracted entries stay marked **Unverified** until a clinician confirms.
4. Switch to Health Worker (`hw.rampur.seed@sehatsetu.example`) → **Review OCR** (`/health-worker/review`) → confirm extracted condition/allergy onto the patient's **Timeline**.

## 1:10 – 1:50 | 15-Day Doctor Visit, Allergy Check & Affordable Rx (Phase 3)
1. Sign in as Doctor (`doctor.seed@sehatsetu.example` + TOTP MFA) → open **QR Scan** (`/doctor/scan`) or **Visit Queue** (`/doctor/queue`).
2. Open the patient summary (`/doctor/patients/[id]`): review the **"Since Last Visit (Last 15 Days)"** panel.
3. Record encounter and add a medicine matching the patient's recorded allergy (e.g., Amoxicillin for a Penicillin-allergic patient) → show the deterministic class-aware **Allergy Warning** (*basic check, demo scope — does not replace clinical judgement*).
4. Switch to a lower-cost Jan Aushadhi option (e.g., `Metformin 500 mg ₹0.75 vs ₹3.20 market`) and complete the visit; show it appears on the patient's portal (updates every 15 seconds).

## 1:50 – 2:30 | Urgent BP Alert & Missed Referral Rescue (Phases 4–5)
1. Patient submits a high BP reading (`188/122`) on `/patient/vitals` → show the **"Call 108 / 112 now"** alert banner.
2. Doctor opens `/doctor/alerts` → sees the urgent alert within 15 seconds (portal updates every 15 seconds via visibility-aware polling, plus Telegram notification and `15 min target` outbox escalation via `/api/v1/jobs/process` if unacknowledged).
3. Doctor creates a specialist referral; once overdue/missed, Health Worker sees it prioritized in **Referral Follow-up Tasks** (`/health-worker/referrals`) and closes it only after entering an **outcome note**.

## 2:30 – 3:00 | Expiry-Aware FEFO Demand Estimate & Security Isolation (Phase 6)
1. Sign in as Pharmacist (`pharmacist.seed@sehatsetu.example`):
   - Show `/pharmacy/forecasts` (**Demand estimate**): lead with the FEFO expiry-aware calculation highlighting **units that would expire unused** before consumption, and show how the new prescription updates the prescription-driven demand estimate within 15 seconds (active prescriptions + average walk-in use + 20% buffer) and reorder qty (with cheaper Jan Aushadhi comparisons and `< 5` privacy protection on village condition shares).
   - Note that RLS blocks the pharmacist from any clinical patient records.
