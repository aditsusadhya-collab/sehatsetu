# Sehat Safe — Patient Portal Hindi Glossary

> **Status: needs review by a native Hindi speaker before the pitch.**

Spoken, everyday Hindi terms used across all nine patient portal screens (`src/lib/patient-i18n.ts`). Familiar English medical abbreviations (`BP`, `QR`, `PDF`, `SpO2`, `mmHg`, `mg/dL`, `OCR`) are kept where rural patients recognize them easily.

| English Term / Phrase | Hindi Used in Patient Portal | Notes |
| --- | --- | --- |
| Blood Pressure | रक्तचाप (BP) | Kept `(BP)` in brackets for clarity |
| Blood Sugar / Glucose | शुगर / ब्लड ग्लूकोज़ | Plain spoken term `शुगर` |
| Medicines | दवाइयाँ | Everyday Hindi |
| Dose / Prescription | खुराक / पर्चा | Clear rural clinic vocabulary |
| Health Worker | स्वास्थ्य कार्यकर्ता | ASHA / CHW equivalent |
| Weekly Check-in | साप्ताहिक जांच | 7-day follow-up form |
| Add Vital Reading | जांच दर्ज करें | Covers BP, sugar, fever, SpO2 |
| Recorded only, no alert rule | केवल दर्ज किया गया, कोई अलर्ट नियम नहीं | Used for heart rate & weight |
| Urgent Alert / Call 108 or 112 | तत्काल अलर्ट / अभी 108 या 112 पर कॉल करें | High-contrast emergency guidance |
| Chest pain | सीने में दर्द | Matches `alerts.ts` negation & symptom matcher |
| Breathlessness | सांस फूलना | Plain spoken symptom |
| One-sided weakness | एक तरफ कमजोरी | Stroke red-flag phrasing |
| Confusion / Fainting | भ्रम या चक्कर / बेहोशी | Plain spoken symptoms |
| Consent (Granted / Revoked) | सहमति (सहमति दी गई / वापस ली गई) | Covers `record_upload`, `ai_ocr`, `ai_checkin_summary`, `care_sharing` |
| Unverified / Verified / Rejected | असत्यापित / सत्यापित / अस्वीकृत | OCR review status labels |
| Pharmacy Delivery | फ़ार्मेसी से डिलीवरी | Medicine delivery request |
| Specialist Referral | विशेषज्ञ रेफरल | Higher-facility referral tracking |
| My Health QR | मेरा हेल्थ QR | Revocable token QR screen |
