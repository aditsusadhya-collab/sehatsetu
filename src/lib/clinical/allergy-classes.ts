export type AllergyDrugClassId =
  | 'penicillins'
  | 'macrolides'
  | 'nsaids'
  | 'sulfonamide_antibiotics';

export interface AllergyDrugClassDefinition {
  readonly id: AllergyDrugClassId;
  readonly label: string;
  readonly scope: string;
  readonly classAliases: readonly string[];
  readonly members: readonly string[];
  readonly excludedFromClass?: readonly string[];
}

/**
 * Clinician-reviewable drug class table for basic allergy screening (demo scope).
 * Only established antimicrobial/class members are listed; non-antibiotic
 * sulfonamides (e.g. glimepiride) and paracetamol (not an NSAID) are intentionally excluded.
 */
export const ALLERGY_DRUG_CLASSES: readonly AllergyDrugClassDefinition[] = [
  {
    id: 'penicillins',
    label: 'Penicillins',
    scope:
      'Penicillin-class beta-lactam antibiotics only; does not evaluate cephalosporin or carbapenem cross-reactivity.',
    classAliases: [
      'penicillin',
      'penicillins',
      'penicillin class',
      'pcn',
      'beta lactam',
      'betalactam',
      'पेनिसिलिन',
      'पेनिसिलिन एलर्जी',
    ],
    members: [
      'amoxicillin',
      'amoxycillin',
      'amoxicillin clavulanate',
      'co amoxiclav',
      'ampicillin',
      'penicillin',
      'penicillin v',
      'penicillin g',
      'benzathine penicillin',
      'piperacillin',
      'cloxacillin',
      'flucloxacillin',
      'dicloxacillin',
      'एमोक्सिसिलिन',
      'एम्पीसिलीन',
    ],
  },
  {
    id: 'macrolides',
    label: 'Macrolides',
    scope: 'Macrolide antibiotics only; does not assess QT interaction risk.',
    classAliases: [
      'macrolide',
      'macrolides',
      'macrolide antibiotics',
      'मैक्रोलाइड',
    ],
    members: [
      'azithromycin',
      'clarithromycin',
      'erythromycin',
      'roxithromycin',
      'एज़िथ्रोमाइसिन',
      'एजिथ्रोमाइसिन',
      'एरिथ्रोमाइसिन',
    ],
  },
  {
    id: 'nsaids',
    label: 'NSAIDs',
    scope:
      'Non-steroidal anti-inflammatory drugs only; paracetamol (acetaminophen) is intentionally excluded.',
    classAliases: [
      'nsaid',
      'nsaids',
      'non steroidal anti inflammatory',
      'एनएसएआईडी',
    ],
    members: [
      'ibuprofen',
      'diclofenac',
      'naproxen',
      'aspirin',
      'aceclofenac',
      'piroxicam',
      'ketorolac',
      'indomethacin',
      'mefenamic acid',
      'nimesulide',
      'इबुप्रोफेन',
      'आइबुप्रोफेन',
      'डाइक्लोफेनाक',
      'एस्पिरिन',
    ],
    excludedFromClass: ['paracetamol', 'acetaminophen'],
  },
  {
    id: 'sulfonamide_antibiotics',
    label: 'Sulfonamide antibiotics',
    scope:
      'Antimicrobial sulfonamides only. Non-antibiotic sulfonylureas / sulfonamides (such as glimepiride, furosemide, and hydrochlorothiazide) are excluded because cross-reactivity is not established.',
    classAliases: [
      'sulfa',
      'sulfa drug',
      'sulfa drugs',
      'sulfa antibiotic',
      'sulfa antibiotics',
      'sulfonamide',
      'sulfonamides',
      'sulfonamide antibiotic',
      'sulfonamide antibiotics',
      'sulpha',
      'sulpha drugs',
      'सल्फा',
      'सल्फोनामाइड',
    ],
    members: [
      'sulfamethoxazole',
      'sulphamethoxazole',
      'co trimoxazole',
      'cotrimoxazole',
      'trimethoprim sulfamethoxazole',
      'tmp smx',
      'sulfadiazine',
      'sulphadiazine',
      'sulfisoxazole',
      'sulfadoxine',
      'को ट्राइमोक्साज़ोल',
      'सल्फामेथोक्साज़ोल',
    ],
    excludedFromClass: [
      'glimepiride',
      'gliclazide',
      'glibenclamide',
      'glyburide',
      'glipizide',
      'furosemide',
      'hydrochlorothiazide',
      'chlorthalidone',
      'acetazolamide',
      'celecoxib',
    ],
  },
] as const;
