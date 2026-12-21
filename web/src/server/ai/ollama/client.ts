import { AiError } from '../adapter';

// Minimal client for Ollama's local HTTP API: GET /api/tags and POST /api/chat with `format` set to a
// JSON Schema (structured outputs). Errors are mapped to AI_* codes; prompts are never logged.

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface OllamaClientOptions {
  baseUrl: string;
  /** Injected in tests. */
  fetch?: typeof fetch;
}

export interface ChatRequest {
  model: string;
  messages: ChatMessage[];
  /** JSON Schema the reply must follow. */
  format: object;
  temperature: number;
  timeoutMs: number;
}

/** AbortSignal.timeout rejects with a DOMException; checked by name, which also works across realms. */
const isTimeout = (error: unknown) => {
  const name = typeof error === 'object' && error !== null && 'name' in error ? (error as { name: unknown }).name : undefined;
  return name === 'TimeoutError' || name === 'AbortError';
};

export function createOllamaClient({ baseUrl, fetch: fetchImpl = fetch }: OllamaClientOptions) {
  async function send(path: string, init: RequestInit, timeoutMs: number): Promise<unknown> {
    let response: Response;
    try {
      response = await fetchImpl(`${baseUrl}${path}`, { ...init, signal: AbortSignal.timeout(timeoutMs) });
    } catch (error) {
      if (isTimeout(error)) throw new AiError('AI_TIMEOUT', `Ollama did not answer ${path} within ${timeoutMs} ms`);
      throw new AiError('AI_UNAVAILABLE', `Ollama is not reachable at ${baseUrl}`);
    }
    if (!response.ok) {
      // 404 means the model is not pulled; everything else is the provider failing.
      const detail = response.status === 404 ? 'model not found (run "ollama pull <model>")' : `HTTP ${response.status}`;
      throw new AiError('AI_UNAVAILABLE', `Ollama ${path} failed: ${detail}`);
    }
    try {
      return await response.json();
    } catch (error) {
      if (isTimeout(error)) throw new AiError('AI_TIMEOUT', `Ollama did not finish ${path} within ${timeoutMs} ms`);
      throw new AiError('AI_INVALID_RESPONSE', `Ollama ${path} returned a body that is not JSON`);
    }
  }

  return {
    /** Names of the locally available models. */
    async listModels(timeoutMs: number): Promise<string[]> {
      const body = (await send('/api/tags', { method: 'GET' }, timeoutMs)) as { models?: { name?: unknown }[] };
      return (body.models ?? []).map((model) => model.name).filter((name): name is string => typeof name === 'string');
    },

    /** Sends a chat and returns the assistant's raw reply text (expected to be JSON, parsed by the caller). */
    async chat({ model, messages, format, temperature, timeoutMs }: ChatRequest): Promise<string> {
      const body = (await send(
        '/api/chat',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ model, messages, format, stream: false, options: { temperature } }),
        },
        timeoutMs,
      )) as { message?: { content?: unknown } };
      const content = body.message?.content;
      if (typeof content !== 'string') throw new AiError('AI_INVALID_RESPONSE', 'Ollama /api/chat returned no message content');
      return content;
    },
  };
}

export type OllamaClient = ReturnType<typeof createOllamaClient>;

/** True if `available` contains `model`; Ollama lists "llama3" as "llama3:latest". */
export const hasModel = (available: string[], model: string): boolean =>
  available.some((name) => name === model || name === `${model}:latest` || `${name}:latest` === model);
