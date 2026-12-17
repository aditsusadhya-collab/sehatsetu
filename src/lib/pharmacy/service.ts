import { createAdminSupabaseClient } from '@/lib/supabase/admin';
import { getTodayIstIso } from '@/lib/date';
import { explainPharmacyForecast } from '@/lib/ai';
import {
  computeMedicineForecast,
  DEFAULT_DEMAND_BUFFER_PCT,
  DEFAULT_DEMAND_HORIZON_DAYS,
  rankAffordableAlternatives,
  type AffordableAlternative,
  type MedicineCatalogEntry,
} from '@/lib/pharmacy/forecast';

export interface ComputedForecastRow {
  pharmacyId: string;
  medicineId: string;
  genericName: string;
  strength: string;
  form: string;
  conditionTag: string | null;
  unitPriceInr: number;
  marketPriceInr: number;
  horizonDays: number;
  predictedNeed: number;
  usableStock: number;
  totalOnHand: number;
  expiringWastedUnits: number;
  reorderQty: number;
  explanation: string;
  alternatives: AffordableAlternative[];
}

export async function refreshPharmacyForecasts(options: {
  pharmacyId: string;
  horizonDays?: number;
  bufferPct?: number;
}): Promise<{
  items: ComputedForecastRow[];
  villageShares: Array<{ conditionName: string; patientCount: number; sharePct: number }>;
}> {
  const horizonDays = options.horizonDays ?? DEFAULT_DEMAND_HORIZON_DAYS;
  const bufferPct = options.bufferPct ?? DEFAULT_DEMAND_BUFFER_PCT;
  const admin = createAdminSupabaseClient();

  const { data: pharmacy } = await admin
    .schema('pharmacy')
    .from('pharmacies')
    .select('id, village_id')
    .eq('id', options.pharmacyId)
    .maybeSingle();

  if (!pharmacy) {
    throw new Error('Pharmacy not found');
  }

  const [medsRes, batchesRes, demandRes, sharesRes] = await Promise.all([
    admin.schema('pharmacy').from('medicines').select('*').order('generic_name', { ascending: true }),
    admin
      .schema('pharmacy')
      .from('batches')
      .select('medicine_id, expiry_date, quantity')
      .eq('pharmacy_id', options.pharmacyId),
    admin.schema('pharmacy').rpc('get_aggregated_demand_inputs', {
      p_pharmacy_id: options.pharmacyId,
      p_horizon_days: horizonDays,
    }),
    admin.schema('pharmacy').rpc('get_village_disease_shares', {
      p_village_id: pharmacy.village_id,
    }),
  ]);

  const catalog: MedicineCatalogEntry[] = (medsRes.data ?? []).map((m) => ({
    id: m.id,
    genericName: m.generic_name,
    strength: m.strength,
    form: m.form,
    conditionTag: m.condition_tag ?? null,
    unitPriceInr: Number(m.unit_price_inr ?? 1),
    marketPriceInr: Number(m.market_price_inr ?? 5),
    isJanAushadhi: Boolean(m.is_jan_aushadhi ?? true),
  }));

  const demandMap = new Map(
    (demandRes.data ?? []).map((d) => [
      d.medicine_id,
      {
        activeRxUnits: Number(d.active_rx_units ?? 0),
        avgNonRxUnits: Number(d.avg_non_rx_units ?? 0),
      },
    ])
  );

  const batchesByMed = new Map<string, Array<{ expiryDate: string; quantity: number }>>();
  for (const b of batchesRes.data ?? []) {
    const arr = batchesByMed.get(b.medicine_id) ?? [];
    arr.push({ expiryDate: b.expiry_date, quantity: b.quantity });
    batchesByMed.set(b.medicine_id, arr);
  }

  const todayIso = getTodayIstIso();
  const items: ComputedForecastRow[] = [];

  for (const med of catalog) {
    const demand = demandMap.get(med.id) ?? { activeRxUnits: 0, avgNonRxUnits: 0 };
    const medBatches = batchesByMed.get(med.id) ?? [];

    const calc = computeMedicineForecast({
      activeRxUnits: demand.activeRxUnits,
      avgNonRxUnits: demand.avgNonRxUnits,
      batches: medBatches,
      horizonDays,
      bufferPct,
      todayIso,
    });

    const alternatives = rankAffordableAlternatives(med.conditionTag, catalog);
    const explanation = await explainPharmacyForecast({
      medicineName: `${med.genericName} ${med.strength}`,
      predictedNeed: calc.predictedNeed,
      usableStock: calc.usableStock,
      reorderQty: calc.reorderQty,
      alternatives,
    });

    await admin.schema('pharmacy').from('forecasts').upsert(
      {
        pharmacy_id: options.pharmacyId,
        medicine_id: med.id,
        horizon_days: horizonDays,
        predicted_need: calc.predictedNeed,
        usable_stock: calc.usableStock,
        reorder_qty: calc.reorderQty,
        explanation,
      },
      { onConflict: 'pharmacy_id,medicine_id,horizon_days' }
    );

    items.push({
      pharmacyId: options.pharmacyId,
      medicineId: med.id,
      genericName: med.genericName,
      strength: med.strength,
      form: med.form,
      conditionTag: med.conditionTag,
      unitPriceInr: med.unitPriceInr,
      marketPriceInr: med.marketPriceInr,
      horizonDays,
      predictedNeed: calc.predictedNeed,
      usableStock: calc.usableStock,
      totalOnHand: calc.totalOnHand,
      expiringWastedUnits: calc.expiringWastedUnits,
      reorderQty: calc.reorderQty,
      explanation,
      alternatives,
    });
  }

  const villageShares = (sharesRes.data ?? [])
    .filter((s) => Number(s.patient_count) >= 5)
    .map((s) => ({
      conditionName: s.condition_name,
      patientCount: Number(s.patient_count),
      sharePct: Number(s.share_pct),
    }));

  return { items, villageShares };
}
