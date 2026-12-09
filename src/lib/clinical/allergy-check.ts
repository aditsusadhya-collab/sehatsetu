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
}

function normalizeTerm(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Deterministic allergy check: warns when a prescribed medicine matches
 * a verified recorded allergy substance for the patient.
 */
export function findAllergyMatches(
  medicines: MedicineMatchTarget[],
  allergies: RecordedAllergy[]
): AllergyMatchWarning[] {
  const verifiedAllergies = allergies.filter((a) => a.verifiedBy !== null);
  const warnings: AllergyMatchWarning[] = [];

  for (const med of medicines) {
    const medNorm = normalizeTerm(med.genericName);
    if (!medNorm) continue;
    const medTokens = medNorm.split(' ').filter((t) => t.length >= 3);

    for (const allergy of verifiedAllergies) {
      const allergyNorm = normalizeTerm(allergy.substance);
      if (!allergyNorm) continue;

      const matches =
        medNorm === allergyNorm ||
        medNorm.includes(allergyNorm) ||
        allergyNorm.includes(medNorm) ||
        medTokens.some((tok) => allergyNorm.split(' ').includes(tok));

      if (matches) {
        warnings.push({
          medicineId: med.medicineId,
          genericName: med.genericName,
          allergySubstance: allergy.substance,
          severity: allergy.severity,
        });
      }
    }
  }

  return warnings;
}
