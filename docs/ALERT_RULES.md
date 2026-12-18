# Sehat Safe — Deterministic Vital Alert Rules

> **IMPORTANT**: All threshold numbers below are **demo default, pending clinician review**. They are **NOT clinical guidance** and must be reviewed and confirmed by a physician before any clinical deployment or pitch claim.

All deterministic vital rules live in one configuration object (`DEMO_DEFAULT_VITAL_RULES`) in `src/lib/clinical/alerts.ts`. Vital evaluation never calls an LLM.

## Proposed Vital Rules Table (For Clinician Confirmation)

| Vital (`type`) | Input Unit(s) | Watch Band (`severity: 'watch'`) | Urgent Band (`severity: 'urgent'`, emergency prompt) | Per-Patient Override? | Status |
| --- | --- | --- | --- | --- | --- |
| Blood Pressure Systolic (`bp`) | `mmHg` | `<= 90` or `>= 140` (and `< urgentHigh`) | `>= 180` | Yes (`bp_systolic`) | Demo default, pending clinician review |
| Blood Pressure Diastolic (`bp`) | `mmHg` | `>= 90` (and `< urgentHigh`) | `>= 120` | Yes (`bp_diastolic`) | Demo default, pending clinician review |
| Blood Glucose (`blood_glucose`) | `mg/dL` | `> 200` (and `<= 300`) | `< 70` or `> 300` | Yes (`blood_glucose`) | Demo default, pending clinician review |
| Oxygen Saturation (`spo2`) | `%` | `92%` to `94%` (`<= 94%` and `>= 92%`) | `< 92%` | No (code config) | Demo default, pending clinician review |
| Temperature (`temperature`) | `°C` or `°F` (normalized to `°C`) | `>= 38.0 °C` (`>= 100.4 °F`) and `< 39.5 °C` (`< 103.1 °F`) | `>= 39.5 °C` (`>= 103.1 °F`) or `< 35.0 °C` (`< 95.0 °F`) | No (code config) | Demo default, pending clinician review |
| Heart Rate (`heart_rate`) | `bpm` | None | None | No | Recorded only, no alert rule |
| Weight (`weight`) | `kg` | None | None | No | Recorded only, no alert rule |

## Unit Conversion, Precedence & API Behavior

- **Temperature units**: `normalizeTemperatureToCelsius()` accepts both Fahrenheit (`F`, `°F`) and Celsius (`C`, `°C`), converting `(°F - 32) × 5/9` (rounded to 2 decimal places) so `100.4 °F = 38.0 °C`, `103.1 °F = 39.5 °C`, and `95.0 °F = 35.0 °C` behave identically in either unit.
- **Threshold precedence (`buildEffectiveThresholdMap`)**:
  1. Per-patient doctor override (`clinical.thresholds` where `patient_id = patientId`)
  2. Global DB threshold (`clinical.thresholds` where `patient_id IS NULL`)
  3. Code fallback (`DEMO_DEFAULT_VITAL_RULES`)
  Non-null fields override lower layers without erasing default watch bands when only urgent fields are customized. Urgent rules are always evaluated before watch rules.
- **Recorded-only vitals (`heart_rate`, `weight`)**: Accepted for charting only; `POST /api/v1/vitals` returns `severity: null`, `evaluated: false`, and `evaluationNote: "Recorded only, no alert rule"` (shown in the UI so users never expect automated alerts on them).

## Check-in Symptom Screening & Negation Scope

- **Deterministic keyword matching (NOT natural-language understanding)**: `detectUrgentSymptoms()` in `src/lib/clinical/alerts.ts` uses keyword patterns plus a small clause-scoped negation helper (`SYMPTOM_NEGATION_PRECEDING_WINDOW = 4` words, `SYMPTOM_NEGATION_FOLLOWING_WINDOW = 2` words).
- **Negation rules**:
  - English: ignores a match preceded within the same clause by `no`, `not`, `without`, `denies`, `denied`, `deny`, `never`, `neither`, `nor`, `none`, or `absence of` (stopping at punctuation or contrast conjunctions such as `but`, `however`, `except`).
  - Hindi: ignores a match followed within 2 words (`नहीं`, `नही`, `न`) or preceded within 4 words (`नहीं`, `नही`, `न`, `बिना`) in the same clause.
- **Safety bias**: If the same note contains both a negated and an affirmed mention (or when uncertain), the urgent alert still fires. Because this is deterministic keyword matching rather than clinical language comprehension, all check-in notes remain visible in the clinician review queue.
