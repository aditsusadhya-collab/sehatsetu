import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';

dotenv.config({ path: '.env.local' });
dotenv.config();

import {
  extractDocumentWithVision,
  getProviderCapabilities,
} from '../src/lib/ai';
import { detectMimeFromBytes } from '../src/lib/files';

async function main() {
  const targetArg = process.argv[2] ?? 'tests/fixtures/fictional-rx.pdf';
  const resolvedPath = path.resolve(process.cwd(), targetArg);

  if (!fs.existsSync(resolvedPath)) {
    console.error(`File not found: ${resolvedPath}`);
    process.exit(1);
  }

  const providerName = process.env.LLM_PROVIDER ?? '';
  const modelName = process.env.LLM_MODEL ?? '';
  const hasApiKey = Boolean(process.env.LLM_API_KEY && !process.env.LLM_API_KEY.includes('your-llm-api-key'));
  const capabilities = getProviderCapabilities(providerName || 'openai');

  const bytes = new Uint8Array(fs.readFileSync(resolvedPath));
  const mime = detectMimeFromBytes(bytes);
  if (!mime) {
    console.error(`Unsupported file signature for ${resolvedPath} (expected JPEG, PNG, WEBP, or PDF).`);
    process.exit(1);
  }

  console.info('ocr:smoke config:', {
    file: targetArg,
    bytes: bytes.byteLength,
    detectedMime: mime,
    provider: capabilities.provider,
    model: modelName || '(unset)',
    supportsPdf: capabilities.supportsPdf,
    hasApiKey,
  });

  if (!hasApiKey || !providerName || !modelName) {
    console.error(
      'Set LLM_PROVIDER, LLM_MODEL, and LLM_API_KEY in .env.local to run live OCR extraction (demo uses LLM_PROVIDER=gemini for PDFs).'
    );
    process.exit(1);
  }

  const extracted = await extractDocumentWithVision({ bytes, mime });
  console.info('ocr:smoke extraction succeeded:', {
    overallConfidence: extracted.overallConfidence,
    medicines: extracted.medicines.length,
    diagnoses: extracted.diagnoses.length,
    allergies: extracted.allergies.length,
    readings: extracted.readings.length,
    unreadableSections: extracted.unreadableSections.length,
  });
  console.info(JSON.stringify(extracted, null, 2));
}

main().catch((err) => {
  console.error('ocr:smoke failed:', err instanceof Error ? err.message : 'Unknown error');
  process.exit(1);
});
