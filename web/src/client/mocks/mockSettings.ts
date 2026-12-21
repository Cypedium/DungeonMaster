// Developer controls for the mock AI, persisted in localStorage and editable on the settings page.

export interface MockSettings {
  /** Simulated time for the AI to produce a scene. Skeleton generation takes 3x this. */
  aiLatencyMs: number;
  /** When false every AI call fails with AI_UNAVAILABLE and health reports DOWN. */
  aiOnline: boolean;
  /** Fails the next AI call once, then resets. */
  failNextAiCall: boolean;
}

const SETTINGS_KEY = 'am.mockSettings.v1';

export const DEFAULT_MOCK_SETTINGS: MockSettings = {
  aiLatencyMs: 2000,
  aiOnline: true,
  failNextAiCall: false,
};

export function loadMockSettings(): MockSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    return raw ? { ...DEFAULT_MOCK_SETTINGS, ...(JSON.parse(raw) as Partial<MockSettings>) } : DEFAULT_MOCK_SETTINGS;
  } catch {
    return DEFAULT_MOCK_SETTINGS;
  }
}

export function saveMockSettings(settings: MockSettings): void {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

/** Decides whether the AI call being started should fail, consuming the one-shot failure flag. */
export function consumeAiFailure(): boolean {
  const settings = loadMockSettings();
  if (!settings.aiOnline) return true;
  if (settings.failNextAiCall) {
    saveMockSettings({ ...settings, failNextAiCall: false });
    return true;
  }
  return false;
}
