import { createPlaythrough, setParty, startPlaythrough, type PlaythroughRecord } from '@/core/playthrough';
import { decidePacing } from '@/core/pacing';
import { adventure, config, testContext } from '@/core/__tests__/fixtures';
import { createOathAdventure } from '@/shared/scripted/oathAdventure';
import { createAiAdapter } from '../index';
import { AiConfigError, readAiConfig } from '../config';
import { createFakeAdapter } from '../fakeAdapter';
import { createSerialQueue } from '../serialQueue';

describe('readAiConfig', () => {
  it('defaults to no AI and the local Ollama address', () => {
    const settings = readAiConfig({});
    expect(settings.provider).toBe('none');
    expect(settings.ollama).toMatchObject({ baseUrl: 'http://127.0.0.1:11434', sceneTimeoutMs: 90_000, temperature: 0.8 });
    expect(createAiAdapter(settings)).toBeNull();
  });

  it('reads the provider and its settings', () => {
    const settings = readAiConfig({
      AI_PROVIDER: ' Ollama ',
      AI_MODEL: 'llama3.1:8b',
      OLLAMA_BASE_URL: 'http://localhost:11434/',
      AI_SCENE_TIMEOUT_MS: '30000',
      AI_TEMPERATURE_PERCENT: '50',
    });
    expect(settings).toMatchObject({ provider: 'ollama', ollama: { model: 'llama3.1:8b', baseUrl: 'http://localhost:11434', sceneTimeoutMs: 30_000, temperature: 0.5 } });
    expect(createAiAdapter(settings)?.name).toBe('ollama');
    expect(createAiAdapter(readAiConfig({ AI_PROVIDER: 'fake', FAKE_AI_LATENCY_MS: '0' }))?.name).toBe('fake');
  });

  it.each([
    [{ AI_PROVIDER: 'openai' }, 'AI_PROVIDER must be'],
    [{ AI_PROVIDER: 'ollama' }, 'AI_MODEL is required'],
    [{ OLLAMA_BASE_URL: 'file:///etc/passwd' }, 'OLLAMA_BASE_URL'],
    [{ OLLAMA_BASE_URL: 'http://host/path' }, 'OLLAMA_BASE_URL'],
    [{ AI_SCENE_TIMEOUT_MS: 'soon' }, 'AI_SCENE_TIMEOUT_MS must be'],
    [{ FAKE_AI_LATENCY_MS: '-1' }, 'FAKE_AI_LATENCY_MS must be'],
  ])('rejects %p', (env, message) => {
    expect(() => readAiConfig(env)).toThrow(AiConfigError);
    expect(() => readAiConfig(env)).toThrow(message);
  });
});

describe('createSerialQueue', () => {
  it('runs tasks one at a time in order and survives failures', async () => {
    const queue = createSerialQueue('test');
    const log: string[] = [];
    let running = 0;
    const task = (name: string, ms: number) => async () => {
      running += 1;
      expect(running).toBe(1);
      await new Promise((resolve) => setTimeout(resolve, ms));
      log.push(name);
      running -= 1;
    };
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);

    queue.add(task('a', 20));
    queue.add(async () => {
      throw new Error('boom');
    });
    queue.add(task('b', 1));
    expect(queue.size).toBe(3);
    await queue.idle();

    expect(log).toEqual(['a', 'b']);
    expect(queue.size).toBe(0);
    expect(error).toHaveBeenCalledWith(expect.stringContaining('boom'));
    error.mockRestore();
  });
});

describe('fake adapter', () => {
  const fake = createFakeAdapter(0);

  it('reports itself as available', async () => {
    await expect(fake.status()).resolves.toEqual({ ai: 'UP', model: 'fake-scripted' });
    await expect(fake.listModels()).resolves.toEqual(['fake-scripted']);
  });

  it('reports every skeleton step and returns the dragon demo with the given config', async () => {
    const steps: number[] = [];
    const draft = await fake.generateSkeleton(config({ keySceneCount: 20, title: 'Mitt äventyr' }), async (step) => {
      steps.push(step);
      return true;
    });
    expect(steps).toEqual([1, 2, 3, 4, 5]);
    expect(draft).toMatchObject({ title: 'Mitt äventyr', config: { keySceneCount: 20 } });
    expect(draft).not.toHaveProperty('id');
  });

  it('stops when the job is cancelled', async () => {
    await expect(fake.generateSkeleton(config(), async (step) => step < 2)).rejects.toMatchObject({ name: 'GenerationCancelled' });
  });

  it('opens a seeded adventure with its scripted intro', async () => {
    const ctx = testContext();
    const oath = createOathAdventure();
    const members = [{ seat: 1, playerName: 'Ada', characterOptionId: oath.characterOptions[0].id, characterName: 'Ada' }];
    const pt: PlaythroughRecord = startPlaythrough(ctx, setParty(ctx, createPlaythrough(ctx, oath.id, []), oath, members));
    const node = await fake.generateScene({
      adventure: oath,
      playthrough: pt,
      request: pt.pending!,
      pacing: decidePacing(oath.keyScenes, oath.config.length, []),
    });
    expect(node.type).toBe('SCENE');
    expect(node.keySceneId).toBe(oath.keyScenes[0].id);
    expect(node.aiMeta).toMatchObject({ templateId: 'ed1' });
  });

  it('is not tied to the fixture adventure', () => {
    expect(adventure().id).toBe('adv');
  });
});
