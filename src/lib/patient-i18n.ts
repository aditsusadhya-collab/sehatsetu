import type { ConsentPurpose, Language } from '@/types/database';

export const LANGUAGE_STORAGE_KEY = 'sehatsafe:language';

export function readStoredLanguage(): Language | null {
  if (typeof window === 'undefined') return null;
  try {
    const val = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    return val === 'hi' || val === 'en' ? val : null;
  } catch {
    return null;
  }
}

export function writeStoredLanguage(lang: Language): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

export const patientEn = {
  shell: {
    lowDataOn: 'Low Data: On',
    lowDataOff: 'Low Data: Off',
    retry: 'Retry',
    breadcrumbAria: 'Breadcrumb',
    sectionNavAria: 'Portal section navigation',
    unableToLoadAccount: 'Unable to load account',
    networkErrorSession: 'Network error while checking your session',
    accessDenied: 'Access Denied',
    wrongPortal: 'Wrong portal for your role',
    signedInAs: 'You are signed in as',
    goToPortal: 'Go to your portal',
    pendingApproval: 'Pending Approval',
    suspended: 'Suspended',
    accountNotActive: 'Account Not Active',
    pendingDesc:
      'Your staff account is inactive until an administrator approves your registration and assigns your villages.',
    suspendedDesc: 'Your account has been suspended. Please contact your administrator.',
    titles: {
      home: 'Patient Home',
      medicines: 'Medicines',
      vitals: 'Add Reading',
      checkin: 'Weekly Check-in',
      appointments: 'Visits & Referrals',
      timeline: 'Timeline',
      records: 'Upload Records',
      qr: 'My QR',
      privacy: 'Privacy',
    },
  },
  home: {
    welcomePrefix: 'Welcome,',
    activePatient: 'Active Patient',
    loadingRecord: 'Loading your patient record...',
    unableToLoadProfile: 'Unable to load your profile',
    networkErrorProfile: 'Network error loading patient profile',
    noProfileLinked: 'No patient profile linked yet. Contact your village health worker.',
    bloodGroupLabel: 'Blood Group:',
    unknown: 'unknown',
    qrStatusLabel: 'QR Status:',
    qrActive: 'Active revocable QR issued',
    qrNotIssued: 'Not generated yet',
    latestVisitHeading: 'Latest Doctor Visit & Medicines',
    diagnosisLabel: 'Diagnosis:',
    recordedPrefix: 'Recorded',
    nextFollowUpPrefix: 'Next follow-up:',
    activePrescriptionLabel: 'Active Prescription:',
    timesPerDaySuffix: 'x/day',
    cards: {
      medicinesTitle: 'Medicine Reminders',
      medicinesDesc: 'Track daily doses prescribed by your doctor.',
      vitalsTitle: 'Add Reading (BP / Sugar)',
      vitalsDescTemplate:
        'Log readings anytime — urgent readings appear in the doctor portal within {seconds} seconds.',
      checkinTitle: 'Weekly Check-in',
      checkinDesc: 'Answer short 7-day questions on medicines, side effects, and symptoms.',
      appointmentsTitle: 'Visits & Referrals',
      appointmentsDesc: 'Book 15-day doctor visit slots and track specialist referrals.',
      qrTitle: 'My Health QR',
      qrDesc: 'Show or rotate your revocable QR code for quick doctor lookup.',
      recordsTitle: 'Upload Old Records',
      recordsDesc: 'Upload photos or PDFs of prescriptions and lab reports.',
      timelineTitle: 'Health Timeline',
      timelineDesc: 'View verified conditions, allergies, doctor visits, and prescriptions.',
      privacyTitle: 'Privacy & Consent',
      privacyDesc:
        'Manage or revoke consent for record uploads, machine reading (reviewed by clinician), and sharing.',
    },
  },
  appointments: {
    title: 'Appointments & Specialist Referrals',
    subtitle: 'Book an upcoming 15-day village doctor slot and track specialist referrals.',
    unableToLoad: 'Unable to load appointments and referrals',
    networkErrorLoad: 'Network error loading visits and referrals',
    unableToBook: 'Unable to book slot',
    bookedSuccessTemplate: 'Booked appointment for {label}.',
    networkErrorBook: 'Network error booking slot',
    unableToCancel: 'Unable to cancel appointment',
    cancelledSuccess: 'Appointment cancelled.',
    networkErrorCancel: 'Network error cancelling appointment',
    bookSectionTitle: 'Book Doctor Visit Slot',
    loadingSlots: 'Loading available slots...',
    noSlots: 'No upcoming doctor visit slots published for your village yet.',
    bookButton: 'Book',
    myAppointmentsTitle: 'My Appointments',
    noAppointments: 'No appointments booked yet.',
    cancelButton: 'Cancel',
    myReferralsTitle: 'My Specialist Referrals',
    noReferrals: 'No referrals issued.',
    urgencyLabel: 'Urgency:',
    dueByLabel: 'Due by:',
    outcomeLabel: 'Outcome:',
    appointmentStatus: {
      booked: 'booked',
      completed: 'completed',
      cancelled: 'cancelled',
      no_show: 'missed',
    },
    referralStatus: {
      open: 'open',
      acknowledged: 'acknowledged',
      scheduled: 'scheduled',
      completed: 'completed',
      missed: 'missed',
      closed: 'closed',
    },
    urgencyMap: {
      routine: 'routine',
      urgent: 'urgent',
      emergency: 'emergency',
    },
  },
  checkin: {
    emergencyPrefix: 'Urgent symptoms? Call',
    emergencyOr: '/',
    emergencySuffix: 'right away.',
    urgentBadge: 'URGENT SYMPTOMS',
    callNow: 'Call 108 / 112 now',
    urgentBannerTemplate:
      'Call 108 / 112 now — urgent symptoms reported ({symptoms}). Your health worker and doctor have been alerted.',
    offlineUrgentSuffix:
      'If you have chest pain, breathlessness, weakness, confusion, or fainting, call 108 / 112 now.',
    unableToSubmit: 'Unable to submit check-in',
    submitSuccess: '7-day check-in submitted. Your doctor will see this on your summary.',
    formTitle: '7-Day Health Check-in',
    q1Label: '1. Did you take your prescribed medicines this week?',
    q1Options: {
      all: 'Yes, took all doses',
      most: 'Took most doses',
      missed_some: 'Missed several doses',
      none: 'Did not take medicines',
    },
    q2Label: '2. Any side effects? (comma separated, optional)',
    q2Placeholder: 'e.g. mild dizziness, nausea',
    q3Label: '3. Are you having any of these urgent symptoms?',
    symptoms: {
      'chest pain': 'chest pain',
      breathlessness: 'breathlessness',
      'one-sided weakness': 'one-sided weakness',
      confusion: 'confusion',
      fainting: 'fainting',
    },
    q4Label: '4. Any new health problems or notes?',
    q5Label: '5. If you had an alert recently, what happened?',
    submitting: 'Submitting...',
    submitButton: 'Submit Weekly Check-in',
    historyTitle: 'Past Check-ins',
    loadingHistory: 'Loading check-ins...',
    noHistory: 'No check-ins submitted yet.',
    checkinStatus: {
      submitted: 'submitted',
      reviewed: 'reviewed',
    },
  },
  medicines: {
    title: 'Medicine Reminders & Delivery',
    subtitle: 'Mark scheduled doses or request delivery from your village pharmacy.',
    refresh: 'Refresh',
    unableToLoad: 'Unable to load medicine reminders',
    networkErrorLoad: 'Network error loading reminders',
    unableToSaveDose: 'Unable to save dose',
    unableToRequestDelivery: 'Unable to request delivery',
    deliverySuccess: 'Medicine delivery requested from your local village pharmacy.',
    activePrescriptionsTitle: 'Active Prescriptions',
    prescriptionFallback: 'Prescription',
    deliveryPrefix: 'Delivery:',
    deliveryStatus: {
      requested: 'requested',
      packing: 'packing',
      out_for_delivery: 'out for delivery',
      delivered: 'delivered',
      cancelled: 'cancelled',
    },
    requestDeliveryButton: 'Request Pharmacy Delivery',
    loadingReminders: 'Loading reminders...',
    noReminders:
      'No active medicine reminders yet. Prescriptions issued by your doctor will appear here.',
    dueLabel: 'Due:',
    doseStatus: {
      pending: 'pending',
      taken: 'taken',
      missed: 'missed',
      skipped: 'skipped',
    },
    markTaken: 'Mark Taken',
    skip: 'Skip',
  },
  privacy: {
    title: 'Privacy & Consents',
    subtitle:
      'You control how your records are stored and processed. Revoking consent takes effect right away.',
    unableToLoad: 'Unable to load consents',
    networkErrorLoad: 'Network error loading privacy settings',
    unableToUpdate: 'Unable to update consent',
    networkErrorUpdate: 'Network error updating consent',
    revokedTemplate: 'Revoked consent for {purpose}.',
    grantedTemplate: 'Granted consent for {purpose}.',
    loadingConsents: 'Loading consents...',
    grantedBadge: 'Granted',
    revokedBadge: 'Revoked / Off',
    grantedPrefix: 'Granted:',
    revokedPrefix: 'Revoked:',
    notGrantedYet: 'Not granted yet',
    saving: 'Saving...',
    revokeConsent: 'Revoke Consent',
    grantConsent: 'Grant Consent',
    purposes: {
      record_upload: {
        title: 'Store Medical Records',
        desc: 'Allows uploading prescriptions and lab reports into your private record.',
      },
      ai_ocr: {
        title: 'Machine Text Extraction (OCR, reviewed by clinician)',
        desc: 'Allows machine extraction via the configured cloud provider (Google Gemini or OpenAI API); processing happens outside India, reviewed by a clinician, and demo data is fictional.',
      },
      ai_checkin_summary: {
        title: 'Weekly Check-in Summaries',
        desc: 'Allows machine-generated summarizing via the configured cloud provider (Google Gemini or OpenAI API); processing happens outside India, reviewed by a clinician, and demo data is fictional.',
      },
      care_sharing: {
        title: 'Care Team Sharing',
        desc: 'Allows your assigned village health worker and visiting doctor to review your history.',
      },
    } satisfies Record<ConsentPurpose, { title: string; desc: string }>,
  },
  qr: {
    title: 'My Health QR',
    issuedBadge: 'Issued',
    notIssuedBadge: 'Not Issued',
    subtitle:
      'Your QR holds only a random revocable token—never your name, phone, or medical records. Generating a new QR revokes the previous one right away.',
    loading: 'Loading...',
    unableToLoad: 'Unable to load patient record',
    noProfile: 'No patient profile found',
    networkErrorLoad: 'Network error loading QR state',
    unableToGenerate: 'Unable to generate QR',
    unableToGenerateImage: 'Unable to generate QR code',
    qrImageAlt: 'Patient Health QR Code',
    activeTokenHint:
      'An active QR token exists on file. Click below to revoke it and issue a new QR image (the old QR stops working right away).',
    rotatedNotice: 'Previous QR token revoked. Your new QR is active now.',
    generating: 'Generating...',
    rotateButton: 'Revoke / make a new QR',
    generateButton: 'Generate My QR',
  },
  records: {
    title: 'Upload Medical Records',
    subtitle:
      'Upload photos or PDFs of old prescriptions and lab reports (max 10 MB). Extracted entries remain marked "Unverified" until confirmed by a health worker or doctor.',
    checkingConsents: 'Checking consent settings...',
    unableToLoadState: 'Unable to load upload state',
    networkErrorConsents: 'Network error checking consents',
    unableToSaveConsent: 'Unable to save consent',
    networkErrorConsent: 'Network error saving consent',
    invalidFileType: 'Please select a JPEG, PNG, WEBP image, or PDF file.',
    invalidFileSize: 'File must be under 10 MB.',
    unableToStartUpload: 'Unable to start upload',
    storageUploadFailed: 'Storage upload failed. Please try again.',
    serverVerificationFailed: 'Server verification failed',
    ocrFailedFallback:
      'Machine extraction failed for this file. Upload a photo, or try again with a different file.',
    uploadSuccessOcr:
      'File uploaded and queued for machine extraction (reviewed by clinician). It will stay marked "Unverified" until confirmed.',
    uploadSuccessNoOcr:
      'File uploaded and saved to your timeline (machine extraction skipped because OCR consent is off).',
    networkErrorUpload: 'Network error during upload',
    viewTimelineLink: 'View on Timeline',
    uploadConsentTitle: 'Upload Consent (record_upload)',
    uploadConsentDesc: 'Required to store prescriptions or reports.',
    ocrConsentTitle: 'Machine Reading Consent (ai_ocr)',
    ocrConsentDesc:
      'Optional: machine reading via configured cloud provider (Google Gemini or OpenAI API); processing happens outside India, reviewed by a clinician, and demo data is fictional.',
    grantedBadge: 'Granted',
    grantUploadConsent: 'Grant Upload Consent',
    grantOcrConsent: 'Grant OCR Consent',
    selectFileLabel: 'Select photo or PDF (JPEG, PNG, WEBP, PDF · max 10 MB)',
    uploadingButton: 'Uploading & verifying...',
    uploadButton: 'Upload Record',
  },
  timeline: {
    loadingTimeline: 'Loading your timeline...',
    unableToLoadProfile: 'Unable to load patient profile',
    noProfileFound: 'No patient profile found',
    networkError: 'Network error',
    profileNotFound: 'Patient profile not found',
    unableToLoadTimeline: 'Unable to load patient timeline',
    networkErrorLoad: 'Network error loading patient timeline',
    unableToOpenDoc: 'Unable to open document',
    networkErrorDoc: 'Network error opening document',
    unableToSubmitReview: 'Unable to submit review',
    networkErrorReview: 'Network error submitting review',
    reviewMarkedTemplate: 'Extraction marked {status}.',
    loadingPatientTimeline: 'Loading patient timeline...',
    retry: 'Retry',
    patientRecordFallback: 'Patient Record',
    villageAssignedFallback: 'Village assigned',
    sexNotAvailable: 'Sex N/A',
    dobLabel: 'DOB:',
    notAvailable: 'N/A',
    bloodGroupLabel: 'Blood Group:',
    unknown: 'unknown',
    medicalDocumentFallback: 'Medical Document',
    closeButton: 'Close',
    originalFileLabel: 'Original File',
    openPdfButton: 'Open PDF (Short-Expiry Link)',
    uploadedRecordAlt: 'Uploaded medical record',
    noPreviewAvailable: 'No file preview available yet.',
    ocrExtractionTitle: 'OCR Extraction',
    verifiedBadge: 'Verified',
    rejectedBadge: 'Rejected',
    unverifiedBadge: 'Unverified',
    confidenceLabel: 'Confidence:',
    diagnosesLabel: 'Diagnoses:',
    medicinesLabel: 'Medicines:',
    noTextExtracted: 'No text extracted',
    confirmAndAdd: 'Confirm & Add to Timeline',
    reject: 'Reject',
    ocrNotCompleted:
      'Machine extraction (reviewed by clinician) has not completed yet or OCR consent was not granted.',
    loadingDocument: 'Loading document...',
    healthTimelineTitle: 'Health Timeline',
    refreshButton: 'Refresh',
    emptyTimeline: 'No records on the timeline yet. Upload an old prescription or report to begin.',
    viewFileAndOcr: 'View File & OCR',
    kinds: {
      condition: 'condition',
      allergy: 'allergy',
      document: 'document',
      encounter: 'encounter',
      vital: 'vital',
      prescription: 'prescription',
    },
  },
  vitals: {
    emergencyPrefix: 'Emergency? Call',
    emergencyOr: 'or',
    emergencySuffix: 'now.',
    thresholdsNote:
      'Urgent thresholds (demo default, pending clinician review): BP >= 180/120 mmHg · Glucose < 70 or > 300 mg/dL · SpO2 < 92% · Temp >= 39.5 °C (103.1 °F).',
    urgentBadge: 'URGENT ALERT',
    callNow: 'Call 108 / 112 now',
    urgentAlertMessageTemplate:
      '{emergencyMessage} — {reason}. Your health worker and doctor have been alerted.',
    urgentReadingFallback: 'Urgent reading detected',
    watchAlertTemplate: 'Watch alert raised: {reason}.',
    watchNoticeFallback: 'Monitoring notice recorded',
    recordedOnlySavedTemplate: 'Reading saved ({note}).',
    recordedOnlyNote: 'Recorded only, no alert rule',
    readingSavedOk: 'Reading recorded safely.',
    noProfile: 'Patient profile not found',
    unableToLoad: 'Unable to load vitals',
    networkUnavailableLoad: 'Network unavailable. If you feel unwell, call 108 or 112 right away.',
    unableToSave: 'Unable to save reading',
    offlineUrgentSuffix: 'Call 108 or 112 right away if you have urgent symptoms or high readings.',
    formTitle: 'Add Vital Reading',
    measurementTypeLabel: 'Measurement Type',
    types: {
      bp: 'Blood Pressure (mmHg)',
      blood_glucose: 'Blood Glucose (mg/dL)',
      temperature: 'Temperature (°F / °C)',
      spo2: 'Oxygen SpO2 (%)',
      heart_rate: 'Heart Rate (bpm)',
      weight: 'Weight (kg)',
    },
    shortTypes: {
      bp: 'BP',
      blood_glucose: 'Blood Sugar',
      temperature: 'Temperature',
      spo2: 'SpO2',
      heart_rate: 'Heart Rate',
      weight: 'Weight',
    },
    tempUnitLabel: 'Temperature Unit',
    fahrenheit: 'Fahrenheit (°F)',
    celsius: 'Celsius (°C)',
    systolicLabel: 'Systolic (top number)',
    systolicPlaceholder: 'e.g. 120',
    diastolicLabel: 'Diastolic (bottom number)',
    diastolicPlaceholder: 'e.g. 80',
    valueLabel: 'Value',
    submitting: 'Checking & Saving...',
    submitButton: 'Save Reading',
    recentReadingsTitle: 'Recent Readings',
    loadingReadings: 'Loading readings...',
    noReadings: 'No readings recorded yet.',
  },
} as const;

type DeepWiden<T> = T extends string
  ? string
  : T extends Record<string, unknown>
  ? { [K in keyof T]: DeepWiden<T[K]> }
  : T;

export type PatientCopy = DeepWiden<typeof patientEn>;

export const patientHi: PatientCopy = {
  shell: {
    lowDataOn: 'कम डेटा: चालू',
    lowDataOff: 'कम डेटा: बंद',
    retry: 'फिर प्रयास करें',
    breadcrumbAria: 'नेविगेशन पथ',
    sectionNavAria: 'पोर्टल अनुभाग नेविगेशन',
    unableToLoadAccount: 'खाता लोड नहीं हो सका',
    networkErrorSession: 'सत्र जांचते समय नेटवर्क त्रुटि हुई',
    accessDenied: 'प्रवेश अनुमति नहीं',
    wrongPortal: 'आपकी भूमिका के लिए गलत पोर्टल',
    signedInAs: 'आप इस भूमिका से साइन इन हैं:',
    goToPortal: 'अपने पोर्टल पर जाएँ',
    pendingApproval: 'स्वीकृति बाकी',
    suspended: 'निलंबित',
    accountNotActive: 'खाता सक्रिय नहीं है',
    pendingDesc:
      'जब तक एडमिन आपका पंजीकरण मंजूर करके गाँव नहीं जोड़ते, तब तक आपका स्टाफ खाता सक्रिय नहीं होगा।',
    suspendedDesc: 'आपका खाता निलंबित कर दिया गया है। कृपया एडमिन से संपर्क करें।',
    titles: {
      home: 'मरीज़ होम',
      medicines: 'दवाइयाँ',
      vitals: 'जांच दर्ज करें',
      checkin: 'साप्ताहिक जांच',
      appointments: 'दौरे और रेफरल',
      timeline: 'स्वास्थ्य टाइमलाइन',
      records: 'रिकॉर्ड अपलोड',
      qr: 'मेरा QR',
      privacy: 'गोपनीयता',
    },
  },
  home: {
    welcomePrefix: 'नमस्ते,',
    activePatient: 'सक्रिय मरीज़',
    loadingRecord: 'आपका स्वास्थ्य रिकॉर्ड लोड हो रहा है...',
    unableToLoadProfile: 'आपकी प्रोफ़ाइल लोड नहीं हो सकी',
    networkErrorProfile: 'मरीज़ प्रोफ़ाइल लोड करते समय नेटवर्क त्रुटि हुई',
    noProfileLinked:
      'अभी कोई मरीज़ प्रोफ़ाइल जुड़ा नहीं है। कृपया अपने गाँव के स्वास्थ्य कार्यकर्ता से मिलें।',
    bloodGroupLabel: 'ब्लड ग्रुप:',
    unknown: 'अज्ञात',
    qrStatusLabel: 'QR स्थिति:',
    qrActive: 'सक्रिय बदलने योग्य QR जारी है',
    qrNotIssued: 'अभी नहीं बनाया गया',
    latestVisitHeading: 'डॉक्टर की ताज़ा जांच और दवाइयाँ',
    diagnosisLabel: 'जांच / बीमारी:',
    recordedPrefix: 'दर्ज:',
    nextFollowUpPrefix: 'अगला फॉलो-अप:',
    activePrescriptionLabel: 'चालू पर्चा:',
    timesPerDaySuffix: ' बार/दिन',
    cards: {
      medicinesTitle: 'दवा रिमाइंडर',
      medicinesDesc: 'डॉक्टर की बताई रोज़ की खुराक पर नज़र रखें।',
      vitalsTitle: 'जांच दर्ज करें (रक्तचाप (BP) / शुगर)',
      vitalsDescTemplate:
        'कभी भी जांच लिखें — गंभीर जांच {seconds} सेकंड में डॉक्टर पोर्टल पर दिखती है।',
      checkinTitle: 'साप्ताहिक जांच',
      checkinDesc: 'दवाइयों, साइड इफ़ेक्ट और लक्षणों के 7-दिन के आसान सवाल भरें।',
      appointmentsTitle: 'दौरे और रेफरल',
      appointmentsDesc: 'हर 15 दिन के डॉक्टर दौरे का समय बुक करें और रेफरल देखें।',
      qrTitle: 'मेरा हेल्थ QR',
      qrDesc: 'डॉक्टर को जल्दी जानकारी दिखाने के लिए अपना QR कोड देखें या नया बनाएँ।',
      recordsTitle: 'पुराने रिकॉर्ड अपलोड करें',
      recordsDesc: 'पुराने पर्चे और जांच रिपोर्ट की फ़ोटो या PDF अपलोड करें।',
      timelineTitle: 'स्वास्थ्य टाइमलाइन',
      timelineDesc: 'सत्यापित बीमारियाँ, एलर्जी, डॉक्टर दौरे और पर्चे देखें।',
      privacyTitle: 'गोपनीयता और सहमति',
      privacyDesc:
        'रिकॉर्ड अपलोड, मशीन रीडिंग (डॉक्टर द्वारा जांची हुई) और साझा करने की सहमति चुनें या वापस लें।',
    },
  },
  appointments: {
    title: 'डॉक्टर अपॉइंटमेंट और विशेषज्ञ रेफरल',
    subtitle:
      'आने वाले 15-दिन के गाँव डॉक्टर दौरे का स्लॉट बुक करें और बड़े अस्पताल के रेफरल देखें।',
    unableToLoad: 'अपॉइंटमेंट और रेफरल लोड नहीं हो सके',
    networkErrorLoad: 'दौरे और रेफरल लोड करते समय नेटवर्क त्रुटि हुई',
    unableToBook: 'स्लॉट बुक नहीं हो सका',
    bookedSuccessTemplate: '{label} के लिए अपॉइंटमेंट बुक हो गया।',
    networkErrorBook: 'स्लॉट बुक करते समय नेटवर्क त्रुटि हुई',
    unableToCancel: 'अपॉइंटमेंट रद्द नहीं हो सका',
    cancelledSuccess: 'अपॉइंटमेंट रद्द कर दिया गया।',
    networkErrorCancel: 'अपॉइंटमेंट रद्द करते समय नेटवर्क त्रुटि हुई',
    bookSectionTitle: 'डॉक्टर दौरे का समय बुक करें',
    loadingSlots: 'उपलब्ध समय लोड हो रहे हैं...',
    noSlots: 'आपके गाँव के लिए अभी कोई नया डॉक्टर दौरा तय नहीं है।',
    bookButton: 'बुक करें',
    myAppointmentsTitle: 'मेरे अपॉइंटमेंट',
    noAppointments: 'अभी कोई अपॉइंटमेंट बुक नहीं है।',
    cancelButton: 'रद्द करें',
    myReferralsTitle: 'मेरे विशेषज्ञ रेफरल',
    noReferrals: 'कोई रेफरल जारी नहीं हुआ है।',
    urgencyLabel: 'तात्कालिकता:',
    dueByLabel: 'अंतिम तारीख:',
    outcomeLabel: 'परिणाम:',
    appointmentStatus: {
      booked: 'बुक',
      completed: 'पूरा',
      cancelled: 'रद्द',
      no_show: 'छूटा',
    },
    referralStatus: {
      open: 'खुला',
      acknowledged: 'स्वीकृत',
      scheduled: 'तय',
      completed: 'पूरा',
      missed: 'छूटा हुआ',
      closed: 'बंद',
    },
    urgencyMap: {
      routine: 'सामान्य',
      urgent: 'जरूरी',
      emergency: 'आपातकाल',
    },
  },
  checkin: {
    emergencyPrefix: 'गंभीर लक्षण हैं? अभी',
    emergencyOr: '/',
    emergencySuffix: 'पर कॉल करें।',
    urgentBadge: 'गंभीर लक्षण',
    callNow: 'अभी 108 / 112 पर कॉल करें',
    urgentBannerTemplate:
      'अभी 108 / 112 पर कॉल करें — गंभीर लक्षण दर्ज हुए हैं ({symptoms})। आपके स्वास्थ्य कार्यकर्ता और डॉक्टर को अलर्ट भेजा गया है।',
    offlineUrgentSuffix:
      'यदि आपको सीने में दर्द, सांस फूलना, कमजोरी, भ्रम या बेहोशी हो, तो अभी 108 / 112 पर कॉल करें।',
    unableToSubmit: 'साप्ताहिक जांच जमा नहीं हो सकी',
    submitSuccess: '7-दिन की जांच जमा हो गई। डॉक्टर आपके सारांश में इसे देख सकेंगे।',
    formTitle: '7-दिन की स्वास्थ्य जांच',
    q1Label: '1. क्या आपने इस सप्ताह डॉक्टर की बताई दवाइयाँ लीं?',
    q1Options: {
      all: 'हाँ, सभी खुराक लीं',
      most: 'अधिकांश खुराक लीं',
      missed_some: 'कई खुराक छूट गईं',
      none: 'दवाइयाँ नहीं लीं',
    },
    q2Label: '2. क्या कोई परेशानी / साइड इफ़ेक्ट हुआ? (कॉमा से लिखें, वैकल्पिक)',
    q2Placeholder: 'जैसे हल्का चक्कर, जी मिचलाना',
    q3Label: '3. क्या आपको इनमें से कोई गंभीर लक्षण हैं?',
    symptoms: {
      'chest pain': 'सीने में दर्द',
      breathlessness: 'सांस फूलना',
      'one-sided weakness': 'एक तरफ कमजोरी',
      confusion: 'भ्रम या चक्कर',
      fainting: 'बेहोशी',
    },
    q4Label: '4. कोई नई स्वास्थ्य समस्या या बात?',
    q5Label: '5. अगर हाल में कोई अलर्ट आया था, तो फिर क्या हुआ?',
    submitting: 'जमा हो रहा है...',
    submitButton: 'साप्ताहिक जांच जमा करें',
    historyTitle: 'पिछली जांचें',
    loadingHistory: 'जांचें लोड हो रही हैं...',
    noHistory: 'अभी तक कोई साप्ताहिक जांच जमा नहीं हुई है।',
    checkinStatus: {
      submitted: 'जमा',
      reviewed: 'जांचा गया',
    },
  },
  medicines: {
    title: 'दवा रिमाइंडर और डिलीवरी',
    subtitle: 'समय पर ली गई खुराक दर्ज करें या गाँव की फ़ार्मेसी से दवा मंगवाएँ।',
    refresh: 'रिफ्रेश करें',
    unableToLoad: 'दवा रिमाइंडर लोड नहीं हो सके',
    networkErrorLoad: 'दवा रिमाइंडर लोड करते समय नेटवर्क त्रुटि हुई',
    unableToSaveDose: 'खुराक सहेजी नहीं जा सकी',
    unableToRequestDelivery: 'डिलीवरी अनुरोध नहीं भेजा जा सका',
    deliverySuccess: 'आपकी गाँव की फ़ार्मेसी को दवा डिलीवरी का अनुरोध भेज दिया गया है।',
    activePrescriptionsTitle: 'चालू पर्चे',
    prescriptionFallback: 'पर्चा',
    deliveryPrefix: 'डिलीवरी:',
    deliveryStatus: {
      requested: 'अनुरोधित',
      packing: 'पैकिंग हो रही है',
      out_for_delivery: 'रास्ते में',
      delivered: 'पहुँचाया गया',
      cancelled: 'रद्द',
    },
    requestDeliveryButton: 'फ़ार्मेसी से डिलीवरी मंगवाएँ',
    loadingReminders: 'रिमाइंडर लोड हो रहे हैं...',
    noReminders: 'अभी कोई सक्रिय दवा रिमाइंडर नहीं है। डॉक्टर द्वारा लिखे गए पर्चे यहाँ दिखेंगे।',
    dueLabel: 'समय:',
    doseStatus: {
      pending: 'बाकी',
      taken: 'ली गई',
      missed: 'छूटी',
      skipped: 'छोड़ी गई',
    },
    markTaken: 'दवा ली',
    skip: 'छोड़ें',
  },
  privacy: {
    title: 'गोपनीयता और सहमति',
    subtitle:
      'आप तय करते हैं कि आपका रिकॉर्ड कैसे रखा और इस्तेमाल किया जाए। सहमति वापस लेने का असर अभी से लागू होता है।',
    unableToLoad: 'सहमति जानकारी लोड नहीं हो सकी',
    networkErrorLoad: 'गोपनीयता सेटिंग लोड करते समय नेटवर्क त्रुटि हुई',
    unableToUpdate: 'सहमति बदली नहीं जा सकी',
    networkErrorUpdate: 'सहमति बदलते समय नेटवर्क त्रुटि हुई',
    revokedTemplate: '{purpose} की सहमति वापस ली गई।',
    grantedTemplate: '{purpose} की सहमति दी गई।',
    loadingConsents: 'सहमति जानकारी लोड हो रही है...',
    grantedBadge: 'सहमति दी गई',
    revokedBadge: 'बंद / वापस ली गई',
    grantedPrefix: 'सहमति:',
    revokedPrefix: 'वापस ली गई:',
    notGrantedYet: 'अभी सहमति नहीं दी गई',
    saving: 'सहेजा जा रहा है...',
    revokeConsent: 'सहमति वापस लें',
    grantConsent: 'सहमति दें',
    purposes: {
      record_upload: {
        title: 'मेडिकल रिकॉर्ड सहेजें',
        desc: 'आपके निजी रिकॉर्ड में पर्चे और जांच रिपोर्ट अपलोड करने की अनुमति देता है।',
      },
      ai_ocr: {
        title: 'मशीन टेक्स्ट रीडिंग (OCR, डॉक्टर द्वारा जांचा हुआ)',
        desc: 'कॉन्फ़िगर की गई क्लाउड सेवा (Google Gemini या OpenAI API) से डॉक्टर की समीक्षा के लिए टेक्स्ट निकालने की अनुमति देता है; प्रोसेसिंग भारत के बाहर होती है और डेमो डेटा काल्पनिक है।',
      },
      ai_checkin_summary: {
        title: 'साप्ताहिक जांच सारांश',
        desc: 'कॉन्फ़िगर की गई क्लाउड सेवा (Google Gemini या OpenAI API) से 7-दिन की जांच का सारांश बनाने की अनुमति देता है; प्रोसेसिंग भारत के बाहर होती है और डेमो डेटा काल्पनिक है।',
      },
      care_sharing: {
        title: 'देखभाल टीम के साथ साझा करना',
        desc: 'आपके गाँव के स्वास्थ्य कार्यकर्ता और डॉक्टर को आपका स्वास्थ्य इतिहास देखने की अनुमति देता है।',
      },
    } satisfies Record<ConsentPurpose, { title: string; desc: string }>,
  },
  qr: {
    title: 'मेरा हेल्थ QR',
    issuedBadge: 'जारी है',
    notIssuedBadge: 'जारी नहीं है',
    subtitle:
      'आपके QR में केवल एक बदलने योग्य कोड होता है—कभी आपका नाम, फोन या मेडिकल रिकॉर्ड नहीं। नया QR बनाते ही पिछला QR अभी से बंद हो जाता है।',
    loading: 'लोड हो रहा है...',
    unableToLoad: 'मरीज़ रिकॉर्ड लोड नहीं हो सका',
    noProfile: 'कोई मरीज़ प्रोफ़ाइल नहीं मिला',
    networkErrorLoad: 'QR स्थिति लोड करते समय नेटवर्क त्रुटि हुई',
    unableToGenerate: 'QR नहीं बन सका',
    unableToGenerateImage: 'QR कोड चित्र नहीं बन सका',
    qrImageAlt: 'मरीज़ का हेल्थ QR कोड',
    activeTokenHint:
      'फ़ाइल में एक सक्रिय QR कोड मौजूद है। यदि आप पुराना QR बंद करके नया QR बनाना चाहते हैं तो नीचे दबाएँ (पुराना QR अभी से काम करना बंद कर देगा)।',
    rotatedNotice: 'पिछला QR कोड रद्द कर दिया गया है और नया QR अभी से चालू है।',
    generating: 'बन रहा है...',
    rotateButton: 'पुराना QR बंद करें / नया QR बनाएँ',
    generateButton: 'मेरा QR बनाएँ',
  },
  records: {
    title: 'मेडिकल रिकॉर्ड अपलोड करें',
    subtitle:
      'पुराने पर्चे और जांच रिपोर्ट की फ़ोटो या PDF अपलोड करें (अधिकतम 10 MB)। निकाली गई जानकारी स्वास्थ्य कार्यकर्ता या डॉक्टर के पक्का करने तक "असत्यापित" रहेगी।',
    checkingConsents: 'सहमति सेटिंग जांची जा रही हैं...',
    unableToLoadState: 'अपलोड स्थिति लोड नहीं हो सकी',
    networkErrorConsents: 'सहमति जांचते समय नेटवर्क त्रुटि हुई',
    unableToSaveConsent: 'सहमति सहेजी नहीं जा सकी',
    networkErrorConsent: 'सहमति सहेजते समय नेटवर्क त्रुटि हुई',
    invalidFileType: 'कृपया JPEG, PNG, WEBP फ़ोटो या PDF फ़ाइल चुनें।',
    invalidFileSize: 'फ़ाइल 10 MB से छोटी होनी चाहिए।',
    unableToStartUpload: 'अपलोड शुरू नहीं हो सका',
    storageUploadFailed: 'फ़ाइल अपलोड नहीं हो सकी। कृपया फिर प्रयास करें।',
    serverVerificationFailed: 'सर्वर जांच पूरी नहीं हो सकी',
    ocrFailedFallback:
      'इस फ़ाइल की मशीन रीडिंग नहीं हो सकी। कृपया फ़ोटो अपलोड करें या दूसरी फ़ाइल आज़माएँ।',
    uploadSuccessOcr:
      'फ़ाइल अपलोड हो गई और डॉक्टर की समीक्षा वाली मशीन रीडिंग के लिए कतार में है। पुष्टि होने तक यह "असत्यापित" रहेगी।',
    uploadSuccessNoOcr:
      'फ़ाइल अपलोड होकर आपकी टाइमलाइन में सहेजी गई (OCR सहमति बंद होने के कारण मशीन रीडिंग नहीं की गई)।',
    networkErrorUpload: 'अपलोड करते समय नेटवर्क त्रुटि हुई',
    viewTimelineLink: 'टाइमलाइन पर देखें',
    uploadConsentTitle: 'अपलोड सहमति (record_upload)',
    uploadConsentDesc: 'पर्चे या रिपोर्ट सहेजने के लिए जरूरी।',
    ocrConsentTitle: 'मशीन रीडिंग सहमति (ai_ocr)',
    ocrConsentDesc:
      'वैकल्पिक: क्लाउड सेवा (Google Gemini या OpenAI API) द्वारा पढ़ा गया टेक्स्ट, भारत के बाहर संसाधित, डॉक्टर द्वारा जांचा हुआ (डेमो डेटा काल्पनिक है)।',
    grantedBadge: 'सहमति दी गई',
    grantUploadConsent: 'अपलोड सहमति दें',
    grantOcrConsent: 'OCR सहमति दें',
    selectFileLabel: 'फ़ोटो या PDF चुनें (JPEG, PNG, WEBP, PDF · अधिकतम 10 MB)',
    uploadingButton: 'अपलोड और जांच हो रही है...',
    uploadButton: 'रिकॉर्ड अपलोड करें',
  },
  timeline: {
    loadingTimeline: 'आपकी टाइमलाइन लोड हो रही है...',
    unableToLoadProfile: 'मरीज़ प्रोफ़ाइल लोड नहीं हो सका',
    noProfileFound: 'कोई मरीज़ प्रोफ़ाइल नहीं मिला',
    networkError: 'नेटवर्क त्रुटि',
    profileNotFound: 'मरीज़ प्रोफ़ाइल नहीं मिला',
    unableToLoadTimeline: 'मरीज़ टाइमलाइन लोड नहीं हो सकी',
    networkErrorLoad: 'मरीज़ टाइमलाइन लोड करते समय नेटवर्क त्रुटि हुई',
    unableToOpenDoc: 'दस्तावेज़ खोला नहीं जा सका',
    networkErrorDoc: 'दस्तावेज़ खोलते समय नेटवर्क त्रुटि हुई',
    unableToSubmitReview: 'समीक्षा जमा नहीं हो सकी',
    networkErrorReview: 'समीक्षा जमा करते समय नेटवर्क त्रुटि हुई',
    reviewMarkedTemplate: 'रीडिंग को "{status}" के रूप में दर्ज किया गया।',
    loadingPatientTimeline: 'मरीज़ टाइमलाइन लोड हो रही है...',
    retry: 'फिर प्रयास करें',
    patientRecordFallback: 'मरीज़ रिकॉर्ड',
    villageAssignedFallback: 'गाँव जुड़ा हुआ है',
    sexNotAvailable: 'लिंग उपलब्ध नहीं',
    dobLabel: 'जन्म तिथि:',
    notAvailable: 'उपलब्ध नहीं',
    bloodGroupLabel: 'ब्लड ग्रुप:',
    unknown: 'अज्ञात',
    medicalDocumentFallback: 'मेडिकल दस्तावेज़',
    closeButton: 'बंद करें',
    originalFileLabel: 'असली फ़ाइल',
    openPdfButton: 'PDF खोलें (सीमित समय लिंक)',
    uploadedRecordAlt: 'अपलोड किया गया मेडिकल रिकॉर्ड',
    noPreviewAvailable: 'अभी फ़ाइल पूर्वावलोकन उपलब्ध नहीं है।',
    ocrExtractionTitle: 'OCR रीडिंग',
    verifiedBadge: 'सत्यापित',
    rejectedBadge: 'अस्वीकृत',
    unverifiedBadge: 'असत्यापित',
    confidenceLabel: 'विश्वसनीयता:',
    diagnosesLabel: 'बीमारियाँ / जांच:',
    medicinesLabel: 'दवाइयाँ:',
    noTextExtracted: 'कोई टेक्स्ट नहीं मिला',
    confirmAndAdd: 'पुष्टि करें और टाइमलाइन में जोड़ें',
    reject: 'अस्वीकार करें',
    ocrNotCompleted:
      'मशीन रीडिंग (डॉक्टर द्वारा जांची हुई) अभी पूरी नहीं हुई या OCR सहमति नहीं दी गई है।',
    loadingDocument: 'दस्तावेज़ लोड हो रहा है...',
    healthTimelineTitle: 'स्वास्थ्य टाइमलाइन',
    refreshButton: 'रिफ्रेश करें',
    emptyTimeline: 'टाइमलाइन पर अभी कोई रिकॉर्ड नहीं है। शुरू करने के लिए पुराना पर्चा या रिपोर्ट अपलोड करें।',
    viewFileAndOcr: 'फ़ाइल और OCR देखें',
    kinds: {
      condition: 'बीमारी',
      allergy: 'एलर्जी',
      document: 'दस्तावेज़',
      encounter: 'डॉक्टर जांच',
      vital: 'जांच माप',
      prescription: 'पर्चा',
    },
  },
  vitals: {
    emergencyPrefix: 'आपातकाल? अभी',
    emergencyOr: 'या',
    emergencySuffix: 'पर कॉल करें।',
    thresholdsNote:
      'गंभीर सीमा (डेमो डिफ़ॉल्ट, डॉक्टर समीक्षा बाकी): रक्तचाप (BP) >= 180/120 mmHg · शुगर < 70 या > 300 mg/dL · SpO2 < 92% · तापमान >= 39.5 °C (103.1 °F)।',
    urgentBadge: 'तत्काल अलर्ट',
    callNow: 'अभी 108 / 112 पर कॉल करें',
    urgentAlertMessageTemplate:
      '{emergencyMessage} — {reason}। आपके स्वास्थ्य कार्यकर्ता और डॉक्टर को अलर्ट भेजा गया है।',
    urgentReadingFallback: 'गंभीर जांच माप मिला',
    watchAlertTemplate: 'निगरानी अलर्ट दर्ज: {reason}।',
    watchNoticeFallback: 'निगरानी सूचना दर्ज की गई',
    recordedOnlySavedTemplate: 'माप सहेजा गया ({note})।',
    recordedOnlyNote: 'केवल दर्ज किया गया, कोई अलर्ट नियम नहीं',
    readingSavedOk: 'जांच माप सुरक्षित दर्ज हो गया।',
    noProfile: 'मरीज़ प्रोफ़ाइल नहीं मिला',
    unableToLoad: 'जांच माप लोड नहीं हो सके',
    networkUnavailableLoad:
      'नेटवर्क उपलब्ध नहीं है। यदि आप अस्वस्थ महसूस कर रहे हैं, तो अभी 108 या 112 पर कॉल करें।',
    unableToSave: 'जांच सहेजी नहीं जा सकी',
    offlineUrgentSuffix:
      'यदि आपको गंभीर लक्षण हैं या माप बहुत अधिक है, तो अभी 108 या 112 पर कॉल करें।',
    formTitle: 'स्वास्थ्य जांच दर्ज करें',
    measurementTypeLabel: 'जांच का प्रकार',
    types: {
      bp: 'रक्तचाप (BP) (mmHg)',
      blood_glucose: 'शुगर / ब्लड ग्लूकोज़ (mg/dL)',
      temperature: 'बुखार / तापमान (°F / °C)',
      spo2: 'ऑक्सीजन SpO2 (%)',
      heart_rate: 'दिल की धड़कन (bpm)',
      weight: 'वज़न (kg)',
    },
    shortTypes: {
      bp: 'रक्तचाप (BP)',
      blood_glucose: 'शुगर',
      temperature: 'तापमान',
      spo2: 'SpO2',
      heart_rate: 'धड़कन',
      weight: 'वज़न',
    },
    tempUnitLabel: 'तापमान की इकाई',
    fahrenheit: 'फ़ारेनहाइट (°F)',
    celsius: 'सेल्सियस (°C)',
    systolicLabel: 'सिस्टोलिक (ऊपर वाला नंबर)',
    systolicPlaceholder: 'जैसे 120',
    diastolicLabel: 'डायस्टोलिक (नीचे वाला नंबर)',
    diastolicPlaceholder: 'जैसे 80',
    valueLabel: 'माप (अंक)',
    submitting: 'जांचा और सहेजा जा रहा है...',
    submitButton: 'जांच सहेजें',
    recentReadingsTitle: 'हाल की जांचें',
    loadingReadings: 'जांचें लोड हो रही हैं...',
    noReadings: 'अभी तक कोई जांच दर्ज नहीं हुई है।',
  },
};

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Wraps a translation object so any missing or empty leaf falls back to English
 * and logs once in non-production environments.
 */
export function wrapWithEnglishFallback<T extends Record<string, unknown>>(
  lang: Language,
  targetNode: Record<string, unknown> | undefined,
  enNode: T,
  namespace = 'patient'
): T {
  if (lang === 'en') {
    return enNode;
  }

  return new Proxy(enNode, {
    get(target, prop, receiver) {
      if (typeof prop !== 'string') {
        return Reflect.get(target, prop, receiver);
      }
      const enVal = target[prop];
      const targetVal = targetNode ? targetNode[prop] : undefined;
      const keyPath = `${namespace}.${prop}`;

      if (isPlainRecord(enVal)) {
        const nextTarget = isPlainRecord(targetVal) ? targetVal : undefined;
        if (!nextTarget && process.env.NODE_ENV !== 'production') {
          console.warn(`[i18n] Missing "${lang}" section for "${keyPath}", falling back to English.`);
        }
        return wrapWithEnglishFallback(lang, nextTarget, enVal, keyPath);
      }

      if (targetVal === undefined || targetVal === null || targetVal === '') {
        if (process.env.NODE_ENV !== 'production') {
          console.warn(`[i18n] Missing "${lang}" key for "${keyPath}", falling back to English.`);
        }
        return enVal;
      }

      return targetVal;
    },
  }) as T;
}

export function getPatientCopy(lang: Language): PatientCopy {
  if (lang === 'en') return patientEn;
  return wrapWithEnglishFallback(lang, patientHi, patientEn, 'patient');
}
