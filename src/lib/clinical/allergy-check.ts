import type { Language } from '@/types/database';
import { getCopy } from '@/lib/i18n';
import { ALLERGY_DRUG_CLASSES, type AllergyDrugClassDefinition } from './allergy-classes';

export interface MedicineMatchTarget {
  medicineId: string;
  genericName: string;
}

export interface RecordedAllergy {
  substance: string;
  severity: 'mild' | 'moderate' | 'severe';
  verifiedBy: string | null;
}

export interface AllergyMatchWarning {
  medicineId: string;
  genericName: string;
  allergySubstance: string;
  severity: 'mild' | 'moderate' | 'severe';
  verified: boolean;
  matchType: 'direct' | 'class';
  matchedClass: string | null;
  classScope: string | null;
}

export interface AllergyCheckResult {
  verified: AllergyMatchWarning[];
  unverified: AllergyMatchWarning[];
}

export const ALLERGY_CHECK_DISCLAIMER =
  'Basic check, demo scope — does not replace clinical judgement';

export function normalizeAllergyTerm(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function compactTerm(normalized: string): string {
  return normalized.replace(/\s+/g, '');
}

function termMatchesCandidate(termNorm: string, candidateRaw: string): boolean {
  const candNorm = normalizeAllergyTerm(candidateRaw);
  if (!termNorm || !candNorm) return false;
  if (termNorm === candNorm) return true;
  if (compactTerm(termNorm) === compactTerm(candNorm)) return true;

  // Match whole token/phrase boundaries without loose substring collisions
  const tokens = termNorm.split(' ').filter((t) => t.length >= 3);
  if (!candNorm.includes(' ')) {
    return tokens.includes(candNorm);
  }
  return termNorm.includes(candNorm) || compactTerm(termNorm).includes(compactTerm(candNorm));
}

function findMatchingClassForAllergy(allergyNorm: string): AllergyDrugClassDefinition | null {
  for (const cls of ALLERGY_DRUG_CLASSES) {
    if (cls.classAliases.some((alias) => termMatchesCandidate(allergyNorm, alias))) {
      return cls;
    }
  }
  return null;
}

function medicineBelongsToClass(medNorm: string, cls: AllergyDrugClassDefinition): boolean {
  if (cls.excludedFromClass?.some((excl) => termMatchesCandidate(medNorm, excl))) {
    return false;
  }
  return cls.members.some((member) => termMatchesCandidate(medNorm, member));
}

export function formatAllergyWarningText(warning: AllergyMatchWarning): string {
  if (warning.matchType === 'class' && warning.matchedClass) {
    return `${warning.genericName} (${warning.matchedClass} class) matches recorded allergy "${warning.allergySubstance}" (${warning.severity})`;
  }
  return `${warning.genericName} matches recorded allergy "${warning.allergySubstance}" (${warning.severity})`;
}

export function formatUnverifiedAllergyNoticeText(
  warning: AllergyMatchWarning,
  lang: Language = 'en'
): string {
  const prefix = getCopy(lang).clinical.allergy.unverifiedPrefix;
  const classDetail =
    warning.matchType === 'class' && warning.matchedClass ? ` (${warning.matchedClass} class)` : '';
  return `${prefix}: "${warning.allergySubstance}" — ${warning.genericName}${classDetail} (${warning.severity})`;
}

/**
 * Deterministic allergy check: separates clinically verified allergies (blocking warning)
 * from patient-reported unverified allergies (non-blocking soft notice).
 * Applies direct drug name and clinical drug class matching to both.
 * Basic check, demo scope — does not replace clinical judgement.
 */
export function findAllergyMatches(
  medicines: MedicineMatchTarget[],
  allergies: RecordedAllergy[]
): AllergyCheckResult {
  const verified: AllergyMatchWarning[] = [];
  const unverified: AllergyMatchWarning[] = [];

  for (const med of medicines) {
    const medNorm = normalizeAllergyTerm(med.genericName);
    if (!medNorm) continue;
    const medTokens = medNorm.split(' ').filter((t) => t.length >= 3);

    for (const allergy of allergies) {
      const allergyNorm = normalizeAllergyTerm(allergy.substance);
      if (!allergyNorm) continue;

      const directMatch =
        medNorm === allergyNorm ||
        compactTerm(medNorm) === compactTerm(allergyNorm) ||
        medNorm.includes(allergyNorm) ||
        allergyNorm.includes(medNorm) ||
        medTokens.some((tok) => allergyNorm.split(' ').includes(tok));

      const matchedClassDef = findMatchingClassForAllergy(allergyNorm);
      const classMatch = matchedClassDef
        ? medicineBelongsToClass(medNorm, matchedClassDef)
        : false;

      if (directMatch || classMatch) {
        const isVerified = allergy.verifiedBy !== null;
        const entry: AllergyMatchWarning = {
          medicineId: med.medicineId,
          genericName: med.genericName,
          allergySubstance: allergy.substance,
          severity: allergy.severity,
          verified: isVerified,
          matchType: classMatch && matchedClassDef ? 'class' : 'direct',
          matchedClass: classMatch && matchedClassDef ? matchedClassDef.label : null,
          classScope: classMatch && matchedClassDef ? matchedClassDef.scope : null,
        };
        if (isVerified) {
          verified.push(entry);
        } else {
          unverified.push(entry);
        }
      }
    }
  }

  return { verified, unverified };
}
