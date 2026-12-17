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
  matchType: 'direct' | 'class';
  matchedClass: string | null;
  classScope: string | null;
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

/**
 * Deterministic allergy check: warns when a prescribed medicine matches
 * a verified recorded allergy by direct drug name or by clinical drug class.
 * Basic check, demo scope — does not replace clinical judgement.
 */
export function findAllergyMatches(
  medicines: MedicineMatchTarget[],
  allergies: RecordedAllergy[]
): AllergyMatchWarning[] {
  const verifiedAllergies = allergies.filter((a) => a.verifiedBy !== null);
  const warnings: AllergyMatchWarning[] = [];

  for (const med of medicines) {
    const medNorm = normalizeAllergyTerm(med.genericName);
    if (!medNorm) continue;
    const medTokens = medNorm.split(' ').filter((t) => t.length >= 3);

    for (const allergy of verifiedAllergies) {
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
        warnings.push({
          medicineId: med.medicineId,
          genericName: med.genericName,
          allergySubstance: allergy.substance,
          severity: allergy.severity,
          matchType: classMatch && matchedClassDef ? 'class' : 'direct',
          matchedClass: classMatch && matchedClassDef ? matchedClassDef.label : null,
          classScope: classMatch && matchedClassDef ? matchedClassDef.scope : null,
        });
      }
    }
  }

  return warnings;
}
