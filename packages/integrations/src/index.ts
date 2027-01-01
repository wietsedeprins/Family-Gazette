export * from './email.js';
export * from './storage.js';

export interface TranslationRequest {
  text: string;
  sourceLocale: string;
  targetLocale: string;
}

export interface TranslationResult {
  text: string;
  provider: string;
}

export interface TranslationProvider {
  translate(request: TranslationRequest): Promise<TranslationResult>;
}

/** Deterministic and offline: the default in local and test environments. */
export class MockTranslationProvider implements TranslationProvider {
  async translate({ text, targetLocale }: TranslationRequest): Promise<TranslationResult> {
    return { text: `[${targetLocale}] ${text}`, provider: 'mock' };
  }
}
