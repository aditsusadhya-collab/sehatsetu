# Sehat Safe — Compliance & Regulatory Roadmap (DPDP Act 2023 & ABDM)

> **Important**: Sehat Safe in its current hackathon build uses **strictly fictional demo data**. All compliance milestones listed below beyond the basic demo consent toggles are **planned, not implemented**.

## 1. Current AI / OCR Data-Flow Disclosure (Implemented in Demo)
- **Consent scope**: Patients explicitly toggle `record_upload`, `ai_ocr`, `ai_checkin_summary`, and `care_sharing` (`core.consents` + `/patient/privacy` + `/patient/records`).
- **Configured provider & region**: Document OCR and 7-day check-in summarization run through the configured cloud provider (`LLM_PROVIDER`, currently `Google Gemini API` or `OpenAI API`). Processing occurs **outside India**; patient consent screens state this alongside `"demo data is fictional"`.
- **Human verification gate**: Machine-extracted items remain `"Unverified"` until a health worker or doctor confirms them into `clinical.conditions` / `clinical.allergies`.

## 2. Digital Personal Data Protection (DPDP) Act 2023 — Roadmap

| DPDP Principle | Hackathon Demo Status | Production Target Status |
| --- | --- | --- |
| **Notice & Granular Consent** | Basic binary purpose toggles (`record_upload`, `ai_ocr`, `ai_checkin_summary`, `care_sharing`) without versioned legal notice receipts | **planned, not implemented** — versioned multilingual Consent Manager receipts & Data Fiduciary contact notice |
| **Purpose Limitation** | Application-level consent checks on upload confirm & check-in summarize; RLS restricts staff to assigned villages | **planned, not implemented** — cryptographic purpose-bound tokens and formal data processing agreements (DPA) |
| **Data Retention & Minimization** | No automated retention expiry schedule; `0001_foundation_schema.sql` blocks hard clinical deletes via trigger | **planned, not implemented** — policy-driven archival & pseudonymization schedule compliant with Indian clinical record rules |
| **Right to Correction & Erasure** | Patients can revoke future consent toggles, but cannot trigger account/blob erasure workflows | **planned, not implemented** — Data Principal grievance redressal queue, correction requests, and compliant anonymization/storage purge |

## 3. Ayushman Bharat Digital Mission (ABDM) — Roadmap

| ABDM Capability | Hackathon Demo Status | Production Target Status |
| --- | --- | --- |
| **ABHA-Linkable Patient ID** | Internal UUID + opaque revocable local QR (`ssqr_*`); no ABHA / Health ID integration | **planned, not implemented** — optional verified 14-digit ABHA number & ABHA address linkage (`core.patients`) |
| **FHIR R4 Bundle Export** | Proprietary JSON API shapes (`/api/v1/patients/[id]/summary`, `/timeline`) | **planned, not implemented** — NRCeS-compliant FHIR R4 profiles (`Patient`, `Condition`, `AllergyIntolerance`, `MedicationRequest`, `Observation`, `DiagnosticReport`) |
| **HIP / HIU Gateway** | Not connected to ABDM Sandbox | **planned, not implemented** — ABDM Health Information Provider (HIP) consent artefact verification |

## 4. Production AI & Storage Hardening Notes
- **In-country hosting or on-device OCR**: Switch inference to India-region endpoints (`asia-south1` / Mumbai) or on-device/self-hosted OCR so sensitive patient documents never leave Indian jurisdiction.
- **De-identified crops**: Strip headers containing patient names, phone numbers, and addresses (client-side or edge redaction) before dispatching image regions to vision OCR models.
- **Storage encryption & audits**: Pair private `patient-records` bucket with customer-managed KMS keys, short-lived signed URLs, and CERT-In incident logging.
