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

export type VitalType = 'bp' | 'blood_glucose' | 'temperature' | 'spo2' | 'heart_rate' | 'weight';

export interface EffectiveThreshold {
  type: 'bp_systolic' | 'bp_diastolic' | 'blood_glucose';
  urgentLow: number | null;
  urgentHigh: number | null;
  watchLow: number | null;
  watchHigh: number | null;
}

/**
 * Single centralized configuration for ALL deterministic vital alert rules.
 * Every numeric band below is "demo default, pending clinician review" — NOT clinical guidance.
 */
export const DEMO_DEFAULT_VITAL_RULES = {
  bp_systolic: {
    type: 'bp_systolic' as const,
    unit: 'mmHg',
    urgentLow: null as number | null,
    urgentHigh: 180,
    watchLow: 90,
    watchHigh: 140,
    status: 'demo default, pending clinician review' as const,
  },
  bp_diastolic: {
    type: 'bp_diastolic' as const,
    unit: 'mmHg',
    urgentLow: null as number | null,
    urgentHigh: 120,
    watchLow: null as number | null,
    watchHigh: 90,
    status: 'demo default, pending clinician review' as const,
  },
  blood_glucose: {
    type: 'blood_glucose' as const,
    unit: 'mg/dL',
    urgentLow: 70, // strict < 70
    urgentHigh: 300, // strict > 300
    watchLow: null as number | null,
    watchHigh: 200, // strict > 200
    status: 'demo default, pending clinician review' as const,
  },
  spo2: {
    type: 'spo2' as const,
    unit: '%',
    urgentBelow: 92, // < 92% -> urgent
    watchAtOrBelow: 94, // 92%..94% -> watch
    status: 'demo default, pending clinician review' as const,
  },
  temperature: {
    type: 'temperature' as const,
    canonicalUnit: 'C' as const,
    urgentLowBelowC: 35.0, // < 35.0 C (< 95.0 F) -> urgent hypothermia
    watchHighAtOrAboveC: 38.0, // >= 38.0 C (>= 100.4 F) -> watch fever
    urgentHighAtOrAboveC: 39.5, // >= 39.5 C (>= 103.1 F) -> urgent high fever
    status: 'demo default, pending clinician review' as const,
  },
  heart_rate: {
    type: 'heart_rate' as const,
    evaluated: false,
    note: 'Recorded only, no alert rule' as const,
    status: 'demo default, pending clinician review' as const,
  },
  weight: {
    type: 'weight' as const,
    evaluated: false,
    note: 'Recorded only, no alert rule' as const,
    status: 'demo default, pending clinician review' as const,
  },
} as const;

export const RECORDED_ONLY_VITAL_NOTE = 'Recorded only, no alert rule';

export const DEFAULT_URGENT_THRESHOLDS: Record<EffectiveThreshold['type'], EffectiveThreshold> = {
  bp_systolic: {
    type: 'bp_systolic',
    urgentLow: DEMO_DEFAULT_VITAL_RULES.bp_systolic.urgentLow,
    urgentHigh: DEMO_DEFAULT_VITAL_RULES.bp_systolic.urgentHigh,
    watchLow: DEMO_DEFAULT_VITAL_RULES.bp_systolic.watchLow,
    watchHigh: DEMO_DEFAULT_VITAL_RULES.bp_systolic.watchHigh,
  },
  bp_diastolic: {
    type: 'bp_diastolic',
    urgentLow: DEMO_DEFAULT_VITAL_RULES.bp_diastolic.urgentLow,
    urgentHigh: DEMO_DEFAULT_VITAL_RULES.bp_diastolic.urgentHigh,
    watchLow: DEMO_DEFAULT_VITAL_RULES.bp_diastolic.watchLow,
    watchHigh: DEMO_DEFAULT_VITAL_RULES.bp_diastolic.watchHigh,
  },
  blood_glucose: {
    type: 'blood_glucose',
    urgentLow: DEMO_DEFAULT_VITAL_RULES.blood_glucose.urgentLow,
    urgentHigh: DEMO_DEFAULT_VITAL_RULES.blood_glucose.urgentHigh,
    watchLow: DEMO_DEFAULT_VITAL_RULES.blood_glucose.watchLow,
    watchHigh: DEMO_DEFAULT_VITAL_RULES.blood_glucose.watchHigh,
  },
};

export interface DbThresholdRow {
  type: EffectiveThreshold['type'];
  urgent_low: number | null;
  urgent_high: number | null;
  watch_low: number | null;
  watch_high: number | null;
}

/**
 * Merges DB thresholds cleanly: code defaults -> global DB defaults -> per-patient doctor overrides.
 * Non-null fields on higher-precedence layers override lower layers without dropping default watch bands.
 */
export function buildEffectiveThresholdMap(
  globalRows: DbThresholdRow[],
  customRows: DbThresholdRow[]
): Map<string, EffectiveThreshold> {
  const map = new Map<string, EffectiveThreshold>(Object.entries(DEFAULT_URGENT_THRESHOLDS));
  for (const rows of [globalRows, customRows]) {
    for (const row of rows) {
      const base = map.get(row.type);
      if (!base) continue;
      map.set(row.type, {
        type: base.type,
        urgentLow: row.urgent_low ?? base.urgentLow,
        urgentHigh: row.urgent_high ?? base.urgentHigh,
        watchLow: row.watch_low ?? base.watchLow,
        watchHigh: row.watch_high ?? base.watchHigh,
      });
    }
  }
  return map;
}

export function normalizeTemperatureToCelsius(
  value: number,
  unit?: string | null
): { celsius: number; sourceUnit: 'C' | 'F' } {
  const norm = (unit ?? '').trim().toLowerCase();
  let sourceUnit: 'C' | 'F';
  if (norm.includes('c')) {
    sourceUnit = 'C';
  } else if (norm.includes('f')) {
    sourceUnit = 'F';
  } else {
    // Fallback heuristic if unit omitted: >= 80 is Fahrenheit, < 80 is Celsius
    sourceUnit = value >= 80 ? 'F' : 'C';
  }

  const rawCelsius = sourceUnit === 'F' ? ((value - 32) * 5) / 9 : value;
  const celsius = Math.round(rawCelsius * 100) / 100;
  return { celsius, sourceUnit };
}

export interface VitalAlertEvaluation {
  severity: 'watch' | 'urgent' | null;
  reason: string | null;
  callEmergency: boolean;
  evaluated: boolean;
  evaluationNote: string;
}

export interface VitalCheckInput {
  type: VitalType;
  systolic?: number | null;
  diastolic?: number | null;
  value?: number | null;
  unit?: string | null;
}

/**
 * Deterministic vital evaluation. Never uses an LLM.
 * All default bands come from DEMO_DEFAULT_VITAL_RULES ("demo default, pending clinician review").
 */
export function evaluateVitalAlert(
  vital: VitalCheckInput,
  thresholds: Map<string, EffectiveThreshold> = new Map(Object.entries(DEFAULT_URGENT_THRESHOLDS))
): VitalAlertEvaluation {
  if (vital.type === 'heart_rate' || vital.type === 'weight') {
    return {
      severity: null,
      reason: null,
      callEmergency: false,
      evaluated: false,
      evaluationNote: RECORDED_ONLY_VITAL_NOTE,
    };
  }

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
        evaluated: true,
        evaluationNote: 'Evaluated against demo default, pending clinician review rules',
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
        reason: `Watch blood pressure reading: ${vital.systolic ?? '-'}/${vital.diastolic ?? '-'} mmHg`,
        callEmergency: false,
        evaluated: true,
        evaluationNote: 'Evaluated against demo default, pending clinician review rules',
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
        evaluated: true,
        evaluationNote: 'Evaluated against demo default, pending clinician review rules',
      };
    }

    if (
      (glRule.watchLow != null && vital.value < glRule.watchLow) ||
      (glRule.watchHigh != null && vital.value > glRule.watchHigh)
    ) {
      return {
        severity: 'watch',
        reason: `Watch blood glucose reading: ${vital.value} mg/dL`,
        callEmergency: false,
        evaluated: true,
        evaluationNote: 'Evaluated against demo default, pending clinician review rules',
      };
    }
  }

  if (vital.type === 'spo2' && vital.value != null) {
    const rule = DEMO_DEFAULT_VITAL_RULES.spo2;
    if (vital.value < rule.urgentBelow) {
      return {
        severity: 'urgent',
        reason: `Urgent low oxygen saturation (SpO2): ${vital.value}%`,
        callEmergency: true,
        evaluated: true,
        evaluationNote: 'Evaluated against demo default, pending clinician review rules',
      };
    }
    if (vital.value <= rule.watchAtOrBelow) {
      return {
        severity: 'watch',
        reason: `Watch oxygen saturation (SpO2): ${vital.value}%`,
        callEmergency: false,
        evaluated: true,
        evaluationNote: 'Evaluated against demo default, pending clinician review rules',
      };
    }
  }

  if (vital.type === 'temperature' && vital.value != null) {
    const rule = DEMO_DEFAULT_VITAL_RULES.temperature;
    const { celsius, sourceUnit } = normalizeTemperatureToCelsius(vital.value, vital.unit);
    const fahrenheit = Math.round(((celsius * 9) / 5 + 32) * 10) / 10;
    const readingLabel =
      sourceUnit === 'F' ? `${vital.value} °F (${celsius} °C)` : `${celsius} °C (${fahrenheit} °F)`;

    if (celsius >= rule.urgentHighAtOrAboveC || celsius < rule.urgentLowBelowC) {
      return {
        severity: 'urgent',
        reason: `Urgent temperature reading: ${readingLabel}`,
        callEmergency: true,
        evaluated: true,
        evaluationNote: 'Evaluated against demo default, pending clinician review rules',
      };
    }
    if (celsius >= rule.watchHighAtOrAboveC) {
      return {
        severity: 'watch',
        reason: `Watch fever temperature reading: ${readingLabel}`,
        callEmergency: false,
        evaluated: true,
        evaluationNote: 'Evaluated against demo default, pending clinician review rules',
      };
    }
  }

  return {
    severity: null,
    reason: null,
    callEmergency: false,
    evaluated: true,
    evaluationNote: 'Evaluated against demo default, pending clinician review rules',
  };
}

export const URGENT_SYMPTOMS = [
  'chest pain',
  'breathlessness',
  'one-sided weakness',
  'confusion',
  'fainting',
] as const;

const URGENT_SYMPTOM_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'chest pain', regex: /\bchest\s*[-\s]*pain\b|(?:सीने|छाती)\s*में\s*दर्द/i },
  {
    label: 'breathlessness',
    regex: /\bbreathless(?:ness)?\b|\bshortness of breath\b|सा[ंँ]स\s*फूलना/i,
  },
  {
    label: 'one-sided weakness',
    regex: /\bone[-\s]*sided\s*weakness\b|एक\s*तरफ\s*कमजोरी/i,
  },
  { label: 'confusion', regex: /\bconfusion\b|\bconfused\b|भ्रम/i },
  { label: 'fainting', regex: /\bfaint(?:ing|ed)?\b|\bpassed out\b|बेहोशी/i },
];

/**
 * Preceding / following word windows (per clause) used to ignore negated mentions.
 */
export const SYMPTOM_NEGATION_PRECEDING_WINDOW = 4;
export const SYMPTOM_NEGATION_FOLLOWING_WINDOW = 2;

const CLAUSE_BREAK_REGEX =
  /[,.;:!?\n।\u0965]|\b(?:but|however|except|although|though|yet)\b|(?:^|\s)(?:लेकिन|मगर|परंतु|किंतु|हालांकि|जबकि)(?=\s|$)/gi;

const ENGLISH_PRECEDING_NEGATIONS = new Set([
  'no',
  'not',
  'without',
  'denies',
  'denied',
  'deny',
  'never',
  'neither',
  'nor',
  'none',
]);

const HINDI_NEGATIONS = new Set(['नहीं', 'नही', 'न', 'बिना']);

function tokenizeClauseWords(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[\s/()\[\]"'`-]+/)
    .map((w) => w.trim())
    .filter(Boolean);
}

/**
 * Returns true if a specific symptom match at [matchStart, matchEnd] is negated
 * within the same clause. Biased toward safety: if unsure, returns false (alerts).
 */
export function isSymptomMatchNegated(
  text: string,
  matchStart: number,
  matchEnd: number
): boolean {
  const beforeRaw = text.slice(0, matchStart);
  let clauseStart = 0;
  for (const m of beforeRaw.matchAll(CLAUSE_BREAK_REGEX)) {
    clauseStart = (m.index ?? 0) + m[0].length;
  }
  const precedingClause = beforeRaw.slice(clauseStart);
  const precedingWords = tokenizeClauseWords(precedingClause).slice(
    -SYMPTOM_NEGATION_PRECEDING_WINDOW
  );

  for (let i = 0; i < precedingWords.length; i += 1) {
    const word = precedingWords[i]!;
    if (ENGLISH_PRECEDING_NEGATIONS.has(word) || HINDI_NEGATIONS.has(word)) {
      return true;
    }
    if (word === 'absence' && precedingWords[i + 1] === 'of') {
      return true;
    }
  }

  const afterRaw = text.slice(matchEnd);
  const afterBreak = afterRaw.search(CLAUSE_BREAK_REGEX);
  const followingClause = afterBreak >= 0 ? afterRaw.slice(0, afterBreak) : afterRaw;
  const followingWords = tokenizeClauseWords(followingClause).slice(
    0,
    SYMPTOM_NEGATION_FOLLOWING_WINDOW
  );

  return followingWords.some((word) => HINDI_NEGATIONS.has(word));
}

function hasAffirmedSymptomMatch(text: string, regex: RegExp): boolean {
  if (!text.trim()) return false;
  const flags = regex.flags.includes('g') ? regex.flags : `${regex.flags}g`;
  const globalRegex = new RegExp(regex.source, flags);

  for (const match of text.matchAll(globalRegex)) {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    if (!isSymptomMatchNegated(text, start, end)) {
      return true;
    }
  }
  return false;
}

/**
 * Deterministic urgent symptom evaluation for 7-day check-ins with clause-scoped negation handling.
 * Biased toward safety: if both a negated and an affirmed mention appear, or if unsure, raises the alert.
 */
export function detectUrgentSymptoms(
  selectedSymptoms: string[],
  freeText: string
): string[] {
  const matched = new Set<string>();
  const extraTexts: string[] = [];

  for (const s of selectedSymptoms) {
    const norm = s.toLowerCase().trim();
    if ((URGENT_SYMPTOMS as readonly string[]).includes(norm)) {
      matched.add(norm);
    } else if (norm) {
      extraTexts.push(s);
    }
  }

  const candidateTexts = [freeText, ...extraTexts].filter((t) => t.trim().length > 0);
  for (const pattern of URGENT_SYMPTOM_PATTERNS) {
    if (candidateTexts.some((txt) => hasAffirmedSymptomMatch(txt, pattern.regex))) {
      matched.add(pattern.label);
    }
  }

  return [...matched];
}
