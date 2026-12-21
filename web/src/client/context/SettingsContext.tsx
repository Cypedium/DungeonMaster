import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

export type TextSize = 'normal' | 'large' | 'xlarge';

interface DisplaySettings {
  textSize: TextSize;
  readingMode: boolean;
}

interface SettingsContextValue extends DisplaySettings {
  setTextSize: (size: TextSize) => void;
  setReadingMode: (enabled: boolean) => void;
}

const STORAGE_KEY = 'am.displaySettings.v1';
const DEFAULTS: DisplaySettings = { textSize: 'normal', readingMode: false };

const SettingsContext = createContext<SettingsContextValue | null>(null);

function loadSettings(): DisplaySettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? { ...DEFAULTS, ...(JSON.parse(raw) as Partial<DisplaySettings>) } : DEFAULTS;
  } catch {
    return DEFAULTS;
  }
}

/** Display preferences (text size, reading mode), persisted per browser. */
export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<DisplaySettings>(loadSettings);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  }, [settings]);

  const value = useMemo<SettingsContextValue>(
    () => ({
      ...settings,
      setTextSize: (textSize) => setSettings((current) => ({ ...current, textSize })),
      setReadingMode: (readingMode) => setSettings((current) => ({ ...current, readingMode })),
    }),
    [settings],
  );

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings(): SettingsContextValue {
  const context = useContext(SettingsContext);
  if (!context) throw new Error('useSettings must be used inside SettingsProvider');
  return context;
}
