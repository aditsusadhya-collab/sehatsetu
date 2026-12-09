import { ocrStructuredOutputSchema } from '../src/lib/contracts';
import {
  COMMON_RURAL_CONDITIONS_CATALOG,
  FORECAST_EXPLAIN_SYSTEM_PROMPT,
  OCR_FEW_SHOT_EXAMPLES,
  OCR_SYSTEM_PROMPT,
} from '../src/lib/ai/prompts';
import { computeMedicineForecast, rankAffordableAlternatives } from '../src/lib/pharmacy/forecast';

function verifyPrompts() {
  if (COMMON_RURAL_CONDITIONS_CATALOG.length !== 5) {
    throw new Error('Expected 5 common rural India conditions in training catalog');
  }
  for (const entry of COMMON_RURAL_CONDITIONS_CATALOG) {
    if (entry.options.length < 2 || entry.options.length > 3) {
      throw new Error(`Condition ${entry.condition} should list 2-3 medicine options`);
    }
  }

  for (const example of OCR_FEW_SHOT_EXAMPLES) {
    ocrStructuredOutputSchema.parse(example.output);
  }

  if (!OCR_SYSTEM_PROMPT.includes('UNTRUSTED DATA')) {
    throw new Error('OCR prompt missing untrusted-data security instruction');
  }
  if (!FORECAST_EXPLAIN_SYSTEM_PROMPT.includes('NEVER predict disease outbreaks')) {
    throw new Error('Forecast prompt missing outbreak-prediction safety rule');
  }

  const sampleCatalog = [
    {
      id: 'm1',
      genericName: 'Amlodipine',
      strength: '5 mg',
      form: 'tablet',
      conditionTag: 'Hypertension',
      unitPriceInr: 0.55,
      marketPriceInr: 3.5,
      isJanAushadhi: true,
    },
    {
      id: 'm2',
      genericName: 'Telmisartan',
      strength: '40 mg',
      form: 'tablet',
      conditionTag: 'Hypertension',
      unitPriceInr: 1.3,
      marketPriceInr: 8.5,
      isJanAushadhi: true,
    },
  ];

  const ranked = rankAffordableAlternatives('Hypertension', sampleCatalog);
  if (ranked[0]?.genericName !== 'Amlodipine') {
    throw new Error('Expected cheapest option Amlodipine first');
  }

  const forecast = computeMedicineForecast({
    activeRxUnits: 60,
    avgNonRxUnits: 15,
    batches: [{ expiryDate: '2099-01-01', quantity: 30 }],
    horizonDays: 30,
    bufferPct: 0.2,
    todayIso: '2026-12-09',
  });

  console.info('AI prompt & price-comparison verification passed:', {
    conditions: COMMON_RURAL_CONDITIONS_CATALOG.length,
    fewShotExamples: OCR_FEW_SHOT_EXAMPLES.length,
    cheapestHypertensionOption: ranked[0],
    sampleForecast: forecast,
  });
}

verifyPrompts();
