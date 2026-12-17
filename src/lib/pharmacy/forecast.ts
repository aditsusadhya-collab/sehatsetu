import { getTodayIstIso } from '@/lib/date';

export const DEFAULT_DEMAND_HORIZON_DAYS = 30;
export const DEFAULT_DEMAND_BUFFER_PCT = 0.2;
export const DEMAND_BUFFER_OPTIONS = [0.1, DEFAULT_DEMAND_BUFFER_PCT, 0.3] as const;

export interface BatchForForecast {
  expiryDate: string; // YYYY-MM-DD
  quantity: number;
}

export interface ForecastInput {
  activeRxUnits: number;
  avgNonRxUnits: number;
  batches: BatchForForecast[];
  horizonDays?: number;
  bufferPct?: number;
  todayIso?: string;
}

export interface ForecastResult {
  horizonDays: number;
  bufferPct: number;
  predictedNeed: number;
  usableStock: number;
  totalOnHand: number;
  expiringWastedUnits: number;
  reorderQty: number;
}

function diffDays(futureIso: string, baseIso: string): number {
  const f = Date.parse(`${futureIso}T00:00:00.000Z`);
  const b = Date.parse(`${baseIso}T00:00:00.000Z`);
  return Math.floor((f - b) / (24 * 60 * 60 * 1000));
}

/**
 * Computes usable stock via First-Expired First-Out (FEFO) simulation.
 * Stock that expires before it can be consumed at the predicted daily rate
 * is excluded from usable_stock.
 */
export function computeUsableStockFEFO(
  batches: BatchForForecast[],
  dailyNeed: number,
  horizonDays: number,
  todayIso: string
): { usableStock: number; totalOnHand: number } {
  const validBatches = batches
    .filter((b) => b.quantity > 0 && b.expiryDate >= todayIso)
    .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));

  const totalOnHand = validBatches.reduce((sum, b) => sum + b.quantity, 0);

  if (dailyNeed <= 0) {
    // Without active burn rate, count only stock that remains valid beyond the forecast horizon
    const usableStock = validBatches
      .filter((b) => diffDays(b.expiryDate, todayIso) > horizonDays)
      .reduce((sum, b) => sum + b.quantity, 0);
    return { usableStock, totalOnHand };
  }

  let dayCursor = 0;
  let usableStock = 0;

  for (const batch of validBatches) {
    const daysUntilExpiry = Math.max(0, diffDays(batch.expiryDate, todayIso));
    const usableWindowDays = Math.max(0, Math.min(horizonDays, daysUntilExpiry) - dayCursor);
    const maxConsumable = Math.floor(usableWindowDays * dailyNeed + 1e-9);
    const used = Math.min(batch.quantity, maxConsumable);

    if (used > 0) {
      usableStock += used;
      dayCursor += used / dailyNeed;
    }

    // Stock that stays valid past the horizon can still serve as buffer
    if (daysUntilExpiry > horizonDays) {
      const remainingAfterConsumption = batch.quantity - used;
      if (remainingAfterConsumption > 0) {
        usableStock += remainingAfterConsumption;
      }
    }
  }

  return { usableStock, totalOnHand };
}

export function computeMedicineForecast(input: ForecastInput): ForecastResult {
  const horizonDays = input.horizonDays ?? DEFAULT_DEMAND_HORIZON_DAYS;
  const bufferPct = input.bufferPct ?? DEFAULT_DEMAND_BUFFER_PCT;
  const todayIso = input.todayIso ?? getTodayIstIso();

  const predictedNeed = Math.round((input.activeRxUnits + input.avgNonRxUnits) * 100) / 100;
  const dailyNeed = predictedNeed / horizonDays;
  const { usableStock, totalOnHand } = computeUsableStockFEFO(
    input.batches,
    dailyNeed,
    horizonDays,
    todayIso
  );

  const reorderQty = Math.max(0, Math.ceil(predictedNeed * (1 + bufferPct) - usableStock));
  const expiringWastedUnits = Math.max(0, totalOnHand - usableStock);

  return {
    horizonDays,
    bufferPct,
    predictedNeed,
    usableStock,
    totalOnHand,
    expiringWastedUnits,
    reorderQty,
  };
}

export interface MedicineCatalogEntry {
  id: string;
  genericName: string;
  strength: string;
  form: string;
  conditionTag: string | null;
  unitPriceInr: number;
  marketPriceInr: number;
  isJanAushadhi: boolean;
}

export interface AffordableAlternative {
  id: string;
  genericName: string;
  strength: string;
  unitPriceInr: number;
  marketPriceInr: number;
  savingsPerUnitInr: number;
}

/**
 * Lists 2-3 generic medicine options for the same condition sorted cheapest first,
 * comparing Jan Aushadhi / generic price against typical branded market price.
 */
export function rankAffordableAlternatives(
  conditionTag: string | null,
  catalog: MedicineCatalogEntry[]
): AffordableAlternative[] {
  if (!conditionTag) return [];
  return catalog
    .filter((m) => m.conditionTag === conditionTag)
    .sort((a, b) => a.unitPriceInr - b.unitPriceInr)
    .slice(0, 3)
    .map((m) => ({
      id: m.id,
      genericName: m.genericName,
      strength: m.strength,
      unitPriceInr: m.unitPriceInr,
      marketPriceInr: m.marketPriceInr,
      savingsPerUnitInr: Math.max(0, Math.round((m.marketPriceInr - m.unitPriceInr) * 100) / 100),
    }));
}
