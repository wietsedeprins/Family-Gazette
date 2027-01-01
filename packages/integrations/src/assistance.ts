import { type LayoutMessage, type LayoutProposal, suggestLayoutByRules } from '@fgos/domain';

/** Which version of which outside software made something. Stored with the result. */
interface Provider {
  readonly name: string;
  readonly version: string;
}

/** Every call gets a signal that ends it when it takes too long. */
export interface CallOptions {
  signal: AbortSignal;
}

/** The cost is in millionths of a euro. */
export interface ProviderResult<T> {
  value: T;
  costMicros: number;
}

export interface TranslationRequest {
  text: string;
  sourceLocale: string;
  targetLocale: string;
}

export interface TranslationProvider extends Provider {
  /** What the call may cost at most, asked before anything is sent. */
  estimateCostMicros(request: TranslationRequest): number;
  translate(request: TranslationRequest, options: CallOptions): Promise<ProviderResult<string>>;
}

/** Only texts and the size of photos: no names, addresses or pictures. */
export interface LayoutRequest {
  locale: string;
  messages: LayoutMessage[];
  prompt: string;
}

export interface AiProvider extends Provider {
  estimateCostMicros(request: LayoutRequest): number;
  /** Untrusted: the caller checks it before it is stored. */
  suggestLayout(request: LayoutRequest, options: CallOptions): Promise<ProviderResult<unknown>>;
}

/** Deterministic and offline: the default in local and test environments. */
export class MockTranslationProvider implements TranslationProvider {
  readonly name = 'mock';
  readonly version = '1';

  estimateCostMicros(): number {
    return 0;
  }

  async translate({ text, targetLocale }: TranslationRequest): Promise<ProviderResult<string>> {
    return { value: `[${targetLocale}] ${text}`, costMicros: 0 };
  }
}

/** Deterministic and offline as well. Stands in for a model that follows the prompt. */
export class MockAiProvider implements AiProvider {
  readonly name = 'mock';
  readonly version = '1';

  estimateCostMicros(): number {
    return 0;
  }

  async suggestLayout({ messages }: LayoutRequest): Promise<ProviderResult<LayoutProposal[]>> {
    return { value: suggestLayoutByRules(messages), costMicros: 0 };
  }
}

export type ProviderName = 'mock';

/** In the order in which they are tried. A real provider gets its adapter and its name here. */
export const createTranslationProviders = (names: readonly ProviderName[]) =>
  names.map((): TranslationProvider => new MockTranslationProvider());
export const createAiProviders = (names: readonly ProviderName[]) =>
  names.map((): AiProvider => new MockAiProvider());
