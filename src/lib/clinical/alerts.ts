export const DEFAULT_ALERT_ESCALATION_MINUTES = 15;
export const MIN_ALERT_ESCALATION_MINUTES = 1;
export const MAX_ALERT_ESCALATION_MINUTES = 60;

/**
 * Parses and bounds ALERT_ESCALATION_MINUTES (integer 1-60, default 15).
 */
export function parseAlertEscalationMinutes(
  raw: string | number | undefined | null
): number {
  if (raw === undefined || raw === null || raw === '') {
    return DEFAULT_ALERT_ESCALATION_MINUTES;
  }
  const parsed = typeof raw === 'number' ? raw : Number(String(raw).trim());
  if (
    !Number.isInteger(parsed) ||
    parsed < MIN_ALERT_ESCALATION_MINUTES ||
    parsed > MAX_ALERT_ESCALATION_MINUTES
  ) {
    return DEFAULT_ALERT_ESCALATION_MINUTES;
  }
  return parsed;
}

export function getAlertEscalationMinutes(
  env: Record<string, string | undefined> = process.env
): number {
  return parseAlertEscalationMinutes(env.ALERT_ESCALATION_MINUTES);
}

export interface EffectiveThreshold {
  type: 'bp_systolic' | 'bp_diastolic' | 'blood_glucose';
  urgentLow: number | null;
  urgentHigh: number | null;
  watchLow: number | null;
  watchHigh: number | null;
}

export const DEFAULT_URGENT_THRESHOLDS: Record<EffectiveThreshold['type'], EffectiveThreshold> = {
  bp_systolic: {
    type: 'bp_systolic',
    urgentLow: null,
    urgentHigh: 180,
    watchLow: null,
    watchHigh: null,
  },
  bp_diastolic: {
    type: 'bp_diastolic',
    urgentLow: null,
    urgentHigh: 120,
    watchLow: null,
    watchHigh: null,
  },
  blood_glucose: {
    type: 'blood_glucose',
    urgentLow: 70,
    urgentHigh: 300,
    watchLow: null,
    watchHigh: null,
  },
};

export interface VitalAlertEvaluation {
  severity: 'watch' | 'urgent' | null;
  reason: string | null;
  callEmergency: boolean;
}

export interface VitalCheckInput {
  type: 'bp' | 'blood_glucose' | 'temperature' | 'spo2' | 'heart_rate' | 'weight';
  systolic?: number | null;
  diastolic?: number | null;
  value?: number | null;
}

/**
 * Deterministic vital evaluation. Never uses an LLM.
 * Demo defaults (editable per patient by doctor):
 * - BP urgent if systolic >= 180 or diastolic >= 120
 * - Blood glucose urgent if < 70 or > 300 mg/dL
 */
export function evaluateVitalAlert(
  vital: VitalCheckInput,
  thresholds: Map<string, EffectiveThreshold>
): VitalAlertEvaluation {
  if (vital.type === 'bp') {
    const sysRule = thresholds.get('bp_systolic') ?? DEFAULT_URGENT_THRESHOLDS.bp_systolic;
    const diaRule = thresholds.get('bp_diastolic') ?? DEFAULT_URGENT_THRESHOLDS.bp_diastolic;

    const sysUrgent =
      vital.systolic != null &&
      ((sysRule.urgentHigh != null && vital.systolic >= sysRule.urgentHigh) ||
        (sysRule.urgentLow != null && vital.systolic <= sysRule.urgentLow));
    const diaUrgent =
      vital.diastolic != null &&
      ((diaRule.urgentHigh != null && vital.diastolic >= diaRule.urgentHigh) ||
        (diaRule.urgentLow != null && vital.diastolic <= diaRule.urgentLow));

    if (sysUrgent || diaUrgent) {
      return {
        severity: 'urgent',
        reason: `Urgent blood pressure reading: ${vital.systolic ?? '-'}/${vital.diastolic ?? '-'} mmHg`,
        callEmergency: true,
      };
    }

    const sysWatch =
      vital.systolic != null &&
      ((sysRule.watchHigh != null && vital.systolic >= sysRule.watchHigh) ||
        (sysRule.watchLow != null && vital.systolic <= sysRule.watchLow));
    const diaWatch =
      vital.diastolic != null &&
      ((diaRule.watchHigh != null && vital.diastolic >= diaRule.watchHigh) ||
        (diaRule.watchLow != null && vital.diastolic <= diaRule.watchLow));

    if (sysWatch || diaWatch) {
      return {
        severity: 'watch',
        reason: `Elevated blood pressure reading: ${vital.systolic ?? '-'}/${vital.diastolic ?? '-'} mmHg`,
        callEmergency: false,
      };
    }
  }

  if (vital.type === 'blood_glucose' && vital.value != null) {
    const glRule = thresholds.get('blood_glucose') ?? DEFAULT_URGENT_THRESHOLDS.blood_glucose;
    if (
      (glRule.urgentLow != null && vital.value < glRule.urgentLow) ||
      (glRule.urgentHigh != null && vital.value > glRule.urgentHigh)
    ) {
      return {
        severity: 'urgent',
        reason: `Urgent blood glucose reading: ${vital.value} mg/dL`,
        callEmergency: true,
      };
    }

    if (
      (glRule.watchLow != null && vital.value < glRule.watchLow) ||
      (glRule.watchHigh != null && vital.value > glRule.watchHigh)
    ) {
      return {
        severity: 'watch',
        reason: `Out-of-range blood glucose reading: ${vital.value} mg/dL`,
        callEmergency: false,
      };
    }
  }

  return { severity: null, reason: null, callEmergency: false };
}

export const URGENT_SYMPTOMS = [
  'chest pain',
  'breathlessness',
  'one-sided weakness',
  'confusion',
  'fainting',
] as const;

const URGENT_SYMPTOM_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'chest pain', regex: /\bchest\s*pain\b|सीने\s*में\s*दर्द/i },
  { label: 'breathlessness', regex: /\bbreathless(?:ness)?\b|\bshortness of breath\b|सांस\s*फूलना/i },
  { label: 'one-sided weakness', regex: /\bone[-\s]*sided\s*weakness\b|एक\s*तरफ\s*कमजोरी/i },
  { label: 'confusion', regex: /\bconfusion\b|\bconfused\b|भ्रम/i },
  { label: 'fainting', regex: /\bfaint(?:ing|ed)?\b|\bpassed out\b|बेहोशी/i },
];

/**
 * Deterministic urgent symptom evaluation for 7-day check-ins.
 */
export function detectUrgentSymptoms(
  selectedSymptoms: string[],
  freeText: string
): string[] {
  const matched = new Set<string>();
  const combined = `${selectedSymptoms.join(' ')} ${freeText}`.trim();

  for (const s of selectedSymptoms) {
    const norm = s.toLowerCase().trim();
    if ((URGENT_SYMPTOMS as readonly string[]).includes(norm)) {
      matched.add(norm);
    }
  }

  for (const pattern of URGENT_SYMPTOM_PATTERNS) {
    if (pattern.regex.test(combined)) {
      matched.add(pattern.label);
    }
  }

  return [...matched];
}
