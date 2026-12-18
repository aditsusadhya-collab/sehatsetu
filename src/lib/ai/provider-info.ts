export interface AiProviderDisclosure {
  provider: string;
  displayName: string;
  processingLocation: 'outside India';
  summaryEn: string;
  summaryHi: string;
}

export function getAiProviderDisclosure(rawProvider?: string | null): AiProviderDisclosure {
  const normalized = rawProvider?.trim().toLowerCase();
  const displayName =
    normalized === 'openai'
      ? 'OpenAI API'
      : normalized === 'gemini'
      ? 'Google Gemini API'
      : 'configured cloud AI provider (Google Gemini or OpenAI API)';

  return {
    provider: normalized || 'configured_cloud',
    displayName,
    processingLocation: 'outside India',
    summaryEn: `Processed by ${displayName} outside India (reviewed by clinician; demo data is fictional).`,
    summaryHi: `${displayName} द्वारा भारत के बाहर संसाधित (डॉक्टर द्वारा जांचा हुआ; डेमो डेटा काल्पनिक है)।`,
  };
}
