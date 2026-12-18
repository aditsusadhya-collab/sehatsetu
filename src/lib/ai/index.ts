import { getServerEnv } from '@/lib/env';
import {
  checkinSummaryOutputSchema,
  forecastExplanationSchema,
  ocrStructuredOutputSchema,
  type OcrStructuredOutput,
} from '@/lib/contracts';
import type { AllowedMime } from '@/lib/files';
import {
  CHECKIN_SUMMARY_SYSTEM_PROMPT,
  FORECAST_EXPLAIN_SYSTEM_PROMPT,
  OCR_SYSTEM_PROMPT,
} from '@/lib/ai/prompts';
import type { AffordableAlternative } from '@/lib/pharmacy/forecast';

export interface VisionOcrRequest {
  bytes: Uint8Array;
  mime: AllowedMime;
  fetchImpl?: typeof fetch;
}

export type LlmProviderName = 'gemini' | 'openai';

export interface ProviderCapabilities {
  provider: LlmProviderName;
  supportsPdf: boolean;
}

export const PROVIDER_CAPABILITIES: Record<LlmProviderName, ProviderCapabilities> = {
  gemini: {
    provider: 'gemini',
    supportsPdf: true,
  },
  openai: {
    provider: 'openai',
    supportsPdf: false,
  },
};

export function getProviderCapabilities(providerName: string): ProviderCapabilities {
  const norm = providerName.trim().toLowerCase();
  if (norm === 'gemini') {
    return PROVIDER_CAPABILITIES.gemini;
  }
  return PROVIDER_CAPABILITIES.openai;
}

export class UnsupportedProviderFileError extends Error {
  readonly code = 'UNSUPPORTED_FILE_FOR_PROVIDER';
  readonly nonRetryable = true;

  constructor(provider: string, mime: AllowedMime) {
    super(
      `Unsupported file for this provider: ${provider} does not support ${mime} OCR. Upload a photo, or try again with a different file.`
    );
    this.name = 'UnsupportedProviderFileError';
  }
}

export class MalformedModelOutputError extends Error {
  readonly code = 'MALFORMED_MODEL_OUTPUT';

  constructor(message = 'Malformed OCR model output: response was not valid schema-matching JSON') {
    super(message);
    this.name = 'MalformedModelOutputError';
  }
}

function extractJsonObject(text: string): Record<string, unknown> {
  const trimmed = text.trim();
  if (!trimmed) {
    throw new MalformedModelOutputError('Malformed model output: empty response');
  }
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenceMatch ? fenceMatch[1]!.trim() : trimmed;
  let parsed: unknown;
  try {
    parsed = JSON.parse(candidate);
  } catch {
    throw new MalformedModelOutputError();
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new MalformedModelOutputError();
  }
  return parsed as Record<string, unknown>;
}

/**
 * Single server-side AI adapter for OCR extraction (Phase 2) and check-in summaries (Phase 4).
 * Reads LLM_PROVIDER, LLM_MODEL, and LLM_API_KEY strictly from server env vars.
 * PDF OCR is routed only to providers with supportsPdf=true (gemini); openai supports images only.
 */
export async function extractDocumentWithVision(
  input: VisionOcrRequest
): Promise<OcrStructuredOutput> {
  if (typeof window !== 'undefined') {
    throw new Error('AI adapter must only run on the server');
  }

  const env = getServerEnv();
  if (!env.LLM_PROVIDER || !env.LLM_MODEL || !env.LLM_API_KEY) {
    throw new Error('LLM_PROVIDER, LLM_MODEL, and LLM_API_KEY must be configured on the server');
  }

  const fetchFn = input.fetchImpl ?? fetch;
  const capabilities = getProviderCapabilities(env.LLM_PROVIDER);

  if (input.mime === 'application/pdf' && !capabilities.supportsPdf) {
    throw new UnsupportedProviderFileError(capabilities.provider, input.mime);
  }

  const base64 = Buffer.from(input.bytes).toString('base64');
  let rawModelText = '';

  if (capabilities.provider === 'gemini') {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      env.LLM_MODEL
    )}:generateContent?key=${encodeURIComponent(env.LLM_API_KEY)}`;

    const res = await fetchFn(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: OCR_SYSTEM_PROMPT }] },
        contents: [
          {
            role: 'user',
            parts: [
              { text: 'Extract structured medical record fields from this untrusted document.' },
              {
                inlineData: {
                  mimeType: input.mime,
                  data: base64,
                },
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0,
          responseMimeType: 'application/json',
        },
      }),
    });

    if (!res.ok) {
      throw new Error(`Gemini OCR request failed with status ${res.status}`);
    }
    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    rawModelText = json.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
  } else {
    // OpenAI-compatible chat completions with vision (images only when supportsPdf=false)
    const contentPart = {
      type: 'image_url' as const,
      image_url: { url: `data:${input.mime};base64,${base64}` },
    };

    const res = await fetchFn('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.LLM_API_KEY}`,
      },
      body: JSON.stringify({
        model: env.LLM_MODEL,
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: OCR_SYSTEM_PROMPT },
          {
            role: 'user',
            content: [
              {
                type: 'text',
                text: 'Extract structured medical record fields from this untrusted document.',
              },
              contentPart,
            ],
          },
        ],
      }),
    });

    if (!res.ok) {
      throw new Error(`OpenAI OCR request failed with status ${res.status}`);
    }
    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    rawModelText = json.choices?.[0]?.message?.content ?? '';
  }

  const parsedJson = extractJsonObject(rawModelText);
  const validated = ocrStructuredOutputSchema.safeParse(parsedJson);
  if (!validated.success) {
    throw new MalformedModelOutputError(
      'Malformed OCR model output: response did not match clinical extraction schema'
    );
  }
  return validated.data;
}

export async function summarizeCheckinAnswers(input: {
  answers: Record<string, unknown>;
  sideEffects: string[];
  fetchImpl?: typeof fetch;
}): Promise<string> {
  if (typeof window !== 'undefined') {
    throw new Error('AI adapter must only run on the server');
  }

  const env = getServerEnv();
  if (!env.LLM_PROVIDER || !env.LLM_MODEL || !env.LLM_API_KEY) {
    throw new Error('LLM_PROVIDER, LLM_MODEL, and LLM_API_KEY must be configured on the server');
  }

  const fetchFn = input.fetchImpl ?? fetch;
  const provider = env.LLM_PROVIDER.toLowerCase();
  const payloadText = JSON.stringify({
    answers: input.answers,
    sideEffects: input.sideEffects,
  });

  let rawModelText = '';

  if (provider === 'gemini') {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      env.LLM_MODEL
    )}:generateContent?key=${encodeURIComponent(env.LLM_API_KEY)}`;

    const res = await fetchFn(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: CHECKIN_SUMMARY_SYSTEM_PROMPT }] },
        contents: [{ role: 'user', parts: [{ text: payloadText }] }],
        generationConfig: { temperature: 0, responseMimeType: 'application/json' },
      }),
    });
    if (!res.ok) throw new Error(`Gemini summary failed with status ${res.status}`);
    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    rawModelText = json.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
  } else {
    const res = await fetchFn('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.LLM_API_KEY}`,
      },
      body: JSON.stringify({
        model: env.LLM_MODEL,
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: CHECKIN_SUMMARY_SYSTEM_PROMPT },
          { role: 'user', content: payloadText },
        ],
      }),
    });
    if (!res.ok) throw new Error(`OpenAI summary failed with status ${res.status}`);
    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    rawModelText = json.choices?.[0]?.message?.content ?? '';
  }

  const parsed = checkinSummaryOutputSchema.parse(extractJsonObject(rawModelText));
  return parsed.summary;
}

export async function explainPharmacyForecast(input: {
  medicineName: string;
  predictedNeed: number;
  usableStock: number;
  reorderQty: number;
  alternatives: AffordableAlternative[];
  fetchImpl?: typeof fetch;
}): Promise<string> {
  const cheapest = input.alternatives[0];
  const deterministicFallback =
    `30-day need is ${input.predictedNeed} units with ${input.usableStock} usable units in stock; ` +
    (input.reorderQty > 0 ? `reorder ${input.reorderQty} units. ` : 'stock is sufficient. ') +
    (cheapest
      ? `Lowest-cost option: ${cheapest.genericName} ${cheapest.strength} at ₹${cheapest.unitPriceInr}/unit (saves ₹${cheapest.savingsPerUnitInr} vs market).`
      : '');

  if (typeof window !== 'undefined') {
    return deterministicFallback;
  }

  try {
    const env = getServerEnv();
    if (!env.LLM_PROVIDER || !env.LLM_MODEL || !env.LLM_API_KEY) {
      return deterministicFallback;
    }

    const fetchFn = input.fetchImpl ?? fetch;
    const provider = env.LLM_PROVIDER.toLowerCase();
    const userPayload = JSON.stringify({
      medicineName: input.medicineName,
      predictedNeed: input.predictedNeed,
      usableStock: input.usableStock,
      reorderQty: input.reorderQty,
      cheaperAlternatives: input.alternatives,
    });

    let rawModelText = '';
    if (provider === 'gemini') {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        env.LLM_MODEL
      )}:generateContent?key=${encodeURIComponent(env.LLM_API_KEY)}`;
      const res = await fetchFn(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: FORECAST_EXPLAIN_SYSTEM_PROMPT }] },
          contents: [{ role: 'user', parts: [{ text: userPayload }] }],
          generationConfig: { temperature: 0, responseMimeType: 'application/json' },
        }),
      });
      if (!res.ok) return deterministicFallback;
      const json = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      rawModelText = json.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    } else {
      const res = await fetchFn('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.LLM_API_KEY}`,
        },
        body: JSON.stringify({
          model: env.LLM_MODEL,
          temperature: 0,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: FORECAST_EXPLAIN_SYSTEM_PROMPT },
            { role: 'user', content: userPayload },
          ],
        }),
      });
      if (!res.ok) return deterministicFallback;
      const json = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      rawModelText = json.choices?.[0]?.message?.content ?? '';
    }

    const parsed = forecastExplanationSchema.parse(extractJsonObject(rawModelText));
    return parsed.explanation;
  } catch {
    return deterministicFallback;
  }
}


