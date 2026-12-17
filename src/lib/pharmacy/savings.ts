export interface PricedMedicine {
  id: string;
  unitPriceInr?: number | null;
  marketPriceInr?: number | null;
}

export interface PrescriptionQtyItem {
  medicineId: string;
  timesPerDay: number;
  unitsPerDose: number;
  startDate: string;
  endDate: string;
}

export interface PrescriptionSavingsSummary {
  totalUnits: number;
  clinicCostInr: number;
  marketCostInr: number;
  savingsInr: number;
}

export function inclusiveDurationDays(startDate: string, endDate: string): number {
  const startMs = Date.parse(startDate);
  const endMs = Date.parse(endDate);
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs < startMs) {
    return 1;
  }
  const diffDays = Math.round((endMs - startMs) / (24 * 60 * 60 * 1000));
  return Math.max(1, diffDays + 1);
}

/**
 * Computes illustrative demo savings across prescribed generic medicines
 * compared to reference retail market unit prices.
 */
export function calculatePrescriptionSavings(
  items: PrescriptionQtyItem[],
  medicines: PricedMedicine[]
): PrescriptionSavingsSummary {
  const medById = new Map(medicines.map((m) => [m.id, m]));
  let totalUnits = 0;
  let clinicCostInr = 0;
  let marketCostInr = 0;
  let savingsInr = 0;

  for (const item of items) {
    const med = medById.get(item.medicineId);
    if (!med) continue;
    const days = inclusiveDurationDays(item.startDate, item.endDate);
    const qty = Math.max(1, days * Math.max(1, item.timesPerDay) * Math.max(1, item.unitsPerDose));
    const unitPrice = typeof med.unitPriceInr === 'number' ? Math.max(0, med.unitPriceInr) : 0;
    const marketPrice =
      typeof med.marketPriceInr === 'number' ? Math.max(unitPrice, med.marketPriceInr) : unitPrice;
    const perUnitSavings = Math.max(0, marketPrice - unitPrice);

    totalUnits += qty;
    clinicCostInr += unitPrice * qty;
    marketCostInr += marketPrice * qty;
    savingsInr += perUnitSavings * qty;
  }

  return {
    totalUnits,
    clinicCostInr: Math.round(clinicCostInr * 100) / 100,
    marketCostInr: Math.round(marketCostInr * 100) / 100,
    savingsInr: Math.round(savingsInr * 100) / 100,
  };
}
