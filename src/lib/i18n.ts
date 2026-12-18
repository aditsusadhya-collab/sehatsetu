import { BRAND } from '@/lib/brand';
import type { Language } from '@/types/database';
import {
  getPatientCopy,
  LANGUAGE_STORAGE_KEY,
  patientEn,
  patientHi,
  readStoredLanguage,
  wrapWithEnglishFallback,
  writeStoredLanguage,
} from '@/lib/patient-i18n';

export {
  getPatientCopy,
  LANGUAGE_STORAGE_KEY,
  patientEn,
  patientHi,
  readStoredLanguage,
  wrapWithEnglishFallback,
  writeStoredLanguage,
};

export const copy = {
  en: {
    brand: BRAND.en,
    tagline: 'Rural Continuity of Care — Every 15 Days & Every Day Between',
    emergencyBanner: 'Emergency? Call 108 (Ambulance) or 112 (National Emergency) right away.',
    nav: {
      home: 'Home',
      emergency: 'Emergency Numbers',
      login: 'Sign In',
      register: 'Register',
      logout: 'Sign Out',
    },
    landing: {
      title: 'Connected village healthcare between doctor visits',
      subtitle:
        `A doctor visits once every 15 days. ${BRAND.en} keeps patient records, medicine reminders, urgent vital alerts, referrals, and village pharmacy stock connected all month.`,
      getStarted: 'Create Account',
      signIn: 'Sign In to Portal',
      emergencyCta: 'Emergency numbers work offline (108 / 112)',
      rolesTitle: `Who uses ${BRAND.en}`,
      roles: [
        {
          title: 'Patients',
          desc: 'Keep your health QR, prescriptions, reminders, vitals, and referrals in one place.',
        },
        {
          title: 'Health Workers',
          desc: 'Register village patients, verify uploaded records, and respond to urgent alerts.',
        },
        {
          title: 'Doctors',
          desc: 'Review 15-day history, record encounters, prescribe safely, and track referrals.',
        },
        {
          title: 'Pharmacists & Admin',
          desc: 'Track batch expiry (FEFO), dispense medicines, compute demand estimates, and verify staff.',
        },
      ],
    },
    auth: {
      loginTitle: `Sign In to ${BRAND.en}`,
      registerTitle: `Create Your ${BRAND.en} Account`,
      email: 'Email address',
      password: 'Password',
      fullName: 'Full name',
      phone: 'Mobile number',
      role: 'Account role',
      village: 'Village',
      language: 'Preferred language',
      registrationNo: 'Registration / License number',
      dob: 'Date of birth (optional)',
      sex: 'Sex (optional)',
      emergencyContact: 'Emergency contact (optional)',
      submitLogin: 'Sign In',
      submitRegister: 'Create Account',
      pendingNotice:
        'Your staff account is created and awaiting administrator approval before you can access patient or pharmacy portals.',
    },
    emergency: {
      title: 'Emergency Helplines',
      subtitle: 'Emergency numbers work offline — /emergency stays cached on your device.',
      numbers: [
        { number: '108', label: 'Emergency Ambulance (Free 24x7)' },
        { number: '112', label: 'National Emergency Helpline' },
        { number: '104', label: 'State Health Helpline & Medical Advice' },
        { number: '102', label: 'Maternal & Child Health Ambulance' },
      ],
      warningSignsTitle: 'Call 108 / 112 right away if you notice:',
      warningSigns: [
        'Chest pain or tightness',
        'Severe breathlessness',
        'Sudden one-sided weakness or slurred speech',
        'Confusion or fainting',
        'Blood pressure >= 180/120 or blood glucose < 70 or > 300 mg/dL',
      ],
    },
    clinical: {
      allergy: {
        verifiedTitle: 'Allergy Warning',
        unverifiedPrefix: 'Patient-reported, not verified',
        disclaimer: 'Basic check, demo scope — does not replace clinical judgement',
      },
    },
      pharmacy: {
        demandEstimate: {
          navLabel: 'Demand estimate',
          title: 'Demand estimate (30-day FEFO)',
          subtitle: 'Expiry-aware (FEFO) prescription-driven demand estimate',
          formulaNote:
            'Active prescription units + average walk-in use, plus a {buffer}% buffer. Stock that will expire before it can be used is not counted.',
          fefoSummaryTitle: 'Expiry-aware (FEFO) stock summary',
          expiringUnusedLabel: 'Units that would expire unused',
          estimatedNeedLabel: 'Demand estimate',
          usableStockLabel: 'FEFO usable stock',
          reorderQtyLabel: 'Reorder Qty',
          safetyBufferLabel: 'Safety Buffer:',
          summaryBadge: 'Calculation summary',
        },
      },
      demo: {
        banner: 'DEMO MODE: one-click login is enabled',
        switchUser: 'Switch demo user',
        tryDemoButton: 'Try the demo',
        hideDemoButton: 'Hide demo accounts',
        panelTitle: 'One-Click Demo Login',
        panelSubtitle:
          'Choose a role below to load live seeded people from the database, then click a person to sign in.',
        chooseRolePrompt: '1. Choose a role',
        peopleListHeading: '2. Select a seeded person to sign in',
        loadingPeople: 'Loading live people from database...',
        emptyPeopleFallback: 'Demo data not found. Run the seed.',
        retry: 'Retry',
        createNewPatient: 'Create new patient',
        createNewPatientDesc: 'Open registration with Patient selected',
        manualFormToggle: 'Or sign in with email & password (standard login)',
        signingIn: 'Signing in...',
        roleGroups: {
          patient: 'Patients',
          health_worker: 'Health worker',
          doctor: 'Doctor',
          pharmacist: 'Pharmacy',
          admin: 'Admin',
        },
        roleLabels: {
          patient: 'Patient',
          health_worker: 'Health worker',
          doctor: 'Doctor',
          pharmacist: 'Pharmacy',
          admin: 'Admin',
        },
      },
  },
  hi: {
    brand: BRAND.hi,
    tagline: 'ग्रामीण निरंतर स्वास्थ्य सेवा — हर 15 दिन और उसके बीच हर दिन',
    emergencyBanner: 'आपातकाल? अभी 108 (एम्बुलेंस) या 112 (राष्ट्रीय आपातकालीन सेवा) पर कॉल करें।',
    nav: {
      home: 'होम',
      emergency: 'आपातकालीन नंबर',
      login: 'साइन इन',
      register: 'पंजीकरण',
      logout: 'साइन आउट',
    },
    landing: {
      title: 'डॉक्टर के दौरों के बीच जुड़ा हुआ गाँव स्वास्थ्य रिकॉर्ड',
      subtitle:
        `डॉक्टर हर 15 दिन में एक बार आते हैं। ${BRAND.hi} पूरे महीने मरीज के रिकॉर्ड, दवा रिमाइंडर, जरूरी अलर्ट, रेफरल और गाँव की फार्मेसी स्टॉक को जोड़े रखता है।`,
      getStarted: 'खाता बनाएँ',
      signIn: 'पोर्टल में साइन इन करें',
      emergencyCta: 'आपातकालीन नंबर ऑफलाइन काम करते हैं (108 / 112)',
      rolesTitle: `${BRAND.hi} का उपयोग कौन करता है`,
      roles: [
        {
          title: 'मरीज़',
          desc: 'अपना हेल्थ QR, पर्चे, दवा रिमाइंडर, जांच और रेफरल एक जगह रखें।',
        },
        {
          title: 'स्वास्थ्य कार्यकर्ता',
          desc: 'गाँव के मरीज़ों का पंजीकरण करें, अपलोड रिकॉर्ड जांचें और अलर्ट संभालें।',
        },
        {
          title: 'डॉक्टर',
          desc: '15 दिन का इतिहास देखें, परामर्श लिखें, सुरक्षित दवा दें और रेफरल ट्रैक करें।',
        },
        {
          title: 'फार्मासिस्ट और एडमिन',
          desc: 'दवा बैच एक्सपायरी (FEFO), वितरण, मांग अनुमान और स्टाफ सत्यापन संभालें।',
        },
      ],
    },
    auth: {
      loginTitle: `${BRAND.hi} में साइन इन करें`,
      registerTitle: `नया ${BRAND.hi} खाता बनाएँ`,
      email: 'ईमेल पता',
      password: 'पासवर्ड',
      fullName: 'पूरा नाम',
      phone: 'मोबाइल नंबर',
      role: 'खाते की भूमिका',
      village: 'गाँव',
      language: 'पसंदीदा भाषा',
      registrationNo: 'पंजीकरण / लाइसेंस संख्या',
      dob: 'जन्म तिथि (वैकल्पिक)',
      sex: 'लिंग (वैकल्पिक)',
      emergencyContact: 'आपातकालीन संपर्क (वैकल्पिक)',
      submitLogin: 'साइन इन करें',
      submitRegister: 'खाता बनाएँ',
      pendingNotice:
        'आपका स्टाफ खाता बन गया है। पोर्टल उपयोग करने से पहले एडमिन की स्वीकृति आवश्यक है।',
    },
    emergency: {
      title: 'आपातकालीन हेल्पलाइन नंबर',
      subtitle: 'आपातकालीन नंबर ऑफलाइन काम करते हैं — /emergency आपके डिवाइस पर कैश रहता है।',
      numbers: [
        { number: '108', label: 'आपातकालीन एम्बुलेंस (निःशुल्क 24x7)' },
        { number: '112', label: 'राष्ट्रीय आपातकालीन सेवा' },
        { number: '104', label: 'राज्य स्वास्थ्य सलाह हेल्पलाइन' },
        { number: '102', label: 'मातृ एवं शिशु स्वास्थ्य एम्बुलेंस' },
      ],
      warningSignsTitle: 'इन लक्षणों पर अभी 108 / 112 पर कॉल करें:',
      warningSigns: [
        'सीने में दर्द या जकड़न',
        'सांस लेने में गंभीर कठिनाई',
        'शरीर के एक तरफ अचानक कमजोरी',
        'भ्रम या बेहोशी',
        'रक्तचाप >= 180/120 या ब्लड शुगर < 70 या > 300 mg/dL',
      ],
    },
    clinical: {
      allergy: {
        verifiedTitle: 'एलर्जी चेतावनी',
        unverifiedPrefix: 'मरीज़ द्वारा बताई गई, सत्यापित नहीं',
        disclaimer: 'बुनियादी जांच, डेमो दायरा — नैदानिक निर्णय का विकल्प नहीं',
      },
    },
    pharmacy: {
      demandEstimate: {
        navLabel: 'मांग अनुमान',
        title: 'मांग अनुमान (30-दिन FEFO)',
        subtitle: 'एक्सपायरी-जागरूक (FEFO) पर्चा-आधारित मांग अनुमान',
        formulaNote:
          'सक्रिय पर्चा इकाइयाँ + औसत वॉक-इन उपयोग, साथ में {buffer}% बफर। उपयोग से पहले समाप्त होने वाला स्टॉक नहीं गिना जाता।',
        fefoSummaryTitle: 'एक्सपायरी-जागरूक (FEFO) स्टॉक सारांश',
        expiringUnusedLabel: 'बिना उपयोग समाप्त होने वाली इकाइयाँ',
        estimatedNeedLabel: 'मांग अनुमान',
        usableStockLabel: 'FEFO उपयोगी स्टॉक',
        reorderQtyLabel: 'पुनः ऑर्डर मात्रा',
        safetyBufferLabel: 'सुरक्षा बफर:',
        summaryBadge: 'गणना सारांश',
      },
    },
    demo: {
      banner: 'डेमो मोड: वन-क्लिक लॉगिन सक्रिय है',
      switchUser: 'डेमो बदलें',
      tryDemoButton: 'डेमो आज़माएँ',
      hideDemoButton: 'डेमो खाते छिपाएँ',
      panelTitle: 'वन-क्लिक डेमो लॉगिन (फ़िक्शनल डेटा)',
      panelSubtitle:
        'डेटाबेस से लाइव डेमो खाते देखने के लिए नीचे भूमिका चुनें, फिर साइन इन करने के लिए किसी व्यक्ति पर क्लिक करें।',
      chooseRolePrompt: '1. भूमिका चुनें',
      peopleListHeading: '2. साइन इन करने के लिए व्यक्ति चुनें',
      loadingPeople: 'डेटाबेस से खाते लोड हो रहे हैं...',
      emptyPeopleFallback: 'डेमो डेटा नहीं मिला। कृपया सीड चलाएँ।',
      retry: 'फिर प्रयास करें',
      createNewPatient: 'नया मरीज़ खाता बनाएँ',
      createNewPatientDesc: 'मरीज़ भूमिका के साथ पंजीकरण खोलें',
      manualFormToggle: 'या ईमेल व पासवर्ड से साइन इन करें (सामान्य लॉगिन)',
      signingIn: 'साइन इन हो रहा है...',
      roleGroups: {
        patient: 'मरीज़',
        health_worker: 'स्वास्थ्य कार्यकर्ता',
        doctor: 'डॉक्टर',
        pharmacist: 'फ़ार्मेसी',
        admin: 'प्रशासक',
      },
      roleLabels: {
        patient: 'मरीज़',
        health_worker: 'स्वास्थ्य कार्यकर्ता',
        doctor: 'डॉक्टर',
        pharmacist: 'फ़ार्मेसी',
        admin: 'एडमिन',
      },
    },
  },
} as const;

export const OFFLINE_NOT_SAVED_MESSAGE =
  'No connection. Your entry was not saved. Try again when you are online.';

export const OFFLINE_NOT_SAVED_MESSAGE_HI =
  'इंटरनेट कनेक्शन नहीं है। आपकी जानकारी सहेजी नहीं गई। ऑनलाइन होने पर फिर प्रयास करें।';

export function isDeviceOffline(onlineFlag: boolean | undefined = typeof navigator !== 'undefined' ? navigator.onLine : true): boolean {
  return onlineFlag === false;
}

export function getOfflineSubmitErrorMessage(
  urgentSuffix?: string,
  lang: Language = 'en'
): string {
  const base = lang === 'hi' ? OFFLINE_NOT_SAVED_MESSAGE_HI : OFFLINE_NOT_SAVED_MESSAGE;
  return urgentSuffix ? `${base} ${urgentSuffix}` : base;
}

export function getCopy(lang: Language) {
  return copy[lang];
}
