// AI provider settings, read from the environment (.env.local). See .env.example.

export type AiProvider = 'none' | 'fake' | 'ollama';

export interface AiConfig {
  provider: AiProvider;
  /** Simulated latency of the fake adapter per scene; a skeleton step takes half of it. */
  fakeLatencyMs: number;
  ollama: {
    baseUrl: string;
    model: string;
    sceneTimeoutMs: number;
    /** Per skeleton step (premise, outline, each batch). */
    skeletonStepTimeoutMs: number;
    healthTimeoutMs: number;
    temperature: number;
  };
}

export class AiConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AiConfigError';
  }
}

function intFrom(env: Record<string, string | undefined>, name: string, fallback: number, min: number, max: number): number {
  const raw = env[name]?.trim();
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) throw new AiConfigError(`${name} must be an integer between ${min} and ${max}`);
  return value;
}

/** Reads AI_PROVIDER and the provider's settings. An unset AI_PROVIDER means no AI ("none"). */
export function readAiConfig(env: Record<string, string | undefined> = process.env): AiConfig {
  const provider = (env.AI_PROVIDER?.trim().toLowerCase() || 'none') as AiProvider;
  if (!['none', 'fake', 'ollama'].includes(provider)) throw new AiConfigError('AI_PROVIDER must be none, fake or ollama');

  const baseUrl = (env.OLLAMA_BASE_URL?.trim() || 'http://127.0.0.1:11434').replace(/\/+$/, '');
  if (!/^https?:\/\/[^/\s]+$/.test(baseUrl)) throw new AiConfigError('OLLAMA_BASE_URL must be http(s)://host[:port]');
  const model = env.AI_MODEL?.trim() ?? '';
  if (provider === 'ollama' && !model) throw new AiConfigError('AI_MODEL is required when AI_PROVIDER=ollama');

  return {
    provider,
    fakeLatencyMs: intFrom(env, 'FAKE_AI_LATENCY_MS', 1500, 0, 60_000),
    ollama: {
      baseUrl,
      model,
      sceneTimeoutMs: intFrom(env, 'AI_SCENE_TIMEOUT_MS', 90_000, 1_000, 600_000),
      skeletonStepTimeoutMs: intFrom(env, 'AI_SKELETON_STEP_TIMEOUT_MS', 300_000, 1_000, 1_800_000),
      healthTimeoutMs: intFrom(env, 'AI_HEALTH_TIMEOUT_MS', 3_000, 100, 60_000),
      temperature: intFrom(env, 'AI_TEMPERATURE_PERCENT', 80, 0, 200) / 100,
    },
  };
}
