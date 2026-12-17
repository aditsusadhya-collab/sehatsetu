# Sehat Safe — Demo Accounts Roster

All 13 accounts listed below use fictional personas under the `@sehatsafe.example` domain and are provisioned idempotently by `npm run seed:demo -- --confirm-demo-db`.

> [!WARNING]
> Zero passwords, session tokens, or TOTP base32 secrets live in this file. Passwords come from server env `SEED_DEFAULT_PASSWORD`, and server-side MFA secrets come from `DEMO_TOTP_SECRETS`.

| Account Key | Name | Role | Division / Village | Email | Patient Code |
| --- | --- | --- | --- | --- | --- |
| `admin-demo` | Admin Demo | `admin` | Cluster Governance | `admin.demo@sehatsafe.example` | — |
| `doctor-a` | Dr. Anil Verma | `doctor` | General Medicine · Rampur & Kishanpur | `doctor.anil@sehatsafe.example` | — |
| `doctor-b` | Dr. Kavita Rao | `doctor` | Cardiology · Chandanpur & Suryapur | `doctor.kavita@sehatsafe.example` | — |
| `doctor-c` | Dr. Imran Sheikh | `doctor` | Diabetology · Devipur & Rampur | `doctor.imran@sehatsafe.example` | — |
| `hw-savita` | Savita | `health_worker` | Rampur sector | `hw.savita@sehatsafe.example` | — |
| `hw-mohan` | Mohan | `health_worker` | Devipur sector | `hw.mohan@sehatsafe.example` | — |
| `pharmacist-rampur` | Rampur Pharmacist | `pharmacist` | Rampur Gram Pharmacy | `pharmacist.rampur@sehatsafe.example` | — |
| `pharmacist-devipur` | Devipur Pharmacist | `pharmacist` | Devipur Gram Pharmacy | `pharmacist.devipur@sehatsafe.example` | — |
| `patient-meena` | Meena Devi *(hero)* | `patient` | Rampur | `meena.patient@sehatsafe.example` | `SS-RMP-0001` |
| `patient-ramesh` | Ramesh Kumar | `patient` | Devipur | `ramesh.patient@sehatsafe.example` | `SS-DVP-0002` |
| `patient-adreesha` | Adreesha Das | `patient` | Kishanpur | `adreesha.patient@sehatsafe.example` | `SS-KSP-0003` |
| `patient-gopal` | Gopal Prasad | `patient` | Chandanpur | `gopal.patient@sehatsafe.example` | `SS-CDP-0004` |
| `patient-fatima` | Fatima Khatun | `patient` | Suryapur | `fatima.patient@sehatsafe.example` | `SS-SYP-0005` |

## 15-Day Fictional Demo Data Highlights
- **Meena Devi (`SS-RMP-0001`)**: Hypertension + Type 2 Diabetes, verified Penicillin allergy (`severe`), rising BP series peaking at urgent `188/122 mmHg`, active Amlodipine + Metformin prescription, and an overdue Cardiology referral (`missed`).
- **Ramesh Kumar (`SS-DVP-0002`)**: Type 2 Diabetes with blood glucose progression including an urgent `342 mg/dL` alert.
- **Adreesha Das (`SS-KSP-0003`, Kishanpur)**: Per-patient low-BP threshold override (`watch <= 90`, `urgent <= 80` mmHg systolic — *demo values, pending clinician review*), 15-day BP trend dropping to urgent `80/52 mmHg` (active low-BP urgent alert), 5 free-text check-ins (*"slept badly"*, *"low mood"*, *"tired and dizzy"*, *"felt a bit better after a walk"*), Doctor A encounter note, and a consent-gated `booked` Psychiatry referral to `District Mental Health Clinic (demo)` (*"Low mood, poor sleep, needs specialist assessment"*). No psychiatric medicines or bacterial-infection records.
- **Gopal Prasad (`SS-CDP-0004`)**: Elderly Hypertension on Telmisartan with a Cardiology referral to Dr. Kavita Rao in `booked` state.
- **Fatima Khatun (`SS-SYP-0005`)**: Acute fever & diarrhoea on ORS + Paracetamol with a pharmacy delivery request in `dispatched` state.
