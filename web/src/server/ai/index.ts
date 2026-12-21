import type { AiAdapter } from './adapter';
import type { AiConfig } from './config';
import { createFakeAdapter } from './fakeAdapter';
import { createOllamaAdapter } from './ollama/ollamaAdapter';

/** The adapter for the configured provider, or null when AI_PROVIDER=none. */
export function createAiAdapter(config: AiConfig): AiAdapter | null {
  switch (config.provider) {
    case 'fake':
      return createFakeAdapter(config.fakeLatencyMs);
    case 'ollama':
      return createOllamaAdapter({ config: config.ollama });
    case 'none':
      return null;
  }
}

export { AiError, GenerationCancelled, type AiAdapter, type AiStatus, type SkeletonDraft } from './adapter';
export { readAiConfig, AiConfigError, type AiConfig } from './config';
export { createSerialQueue, type SerialQueue } from './serialQueue';
