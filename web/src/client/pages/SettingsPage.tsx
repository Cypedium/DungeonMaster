import { useEffect, useState } from 'react';
import { api, isMockMode } from '../services';
import type { Health } from '../services/types';
import { useSettings, type TextSize } from '../context/SettingsContext';
import { loadMockSettings, saveMockSettings, type MockSettings } from '../mocks/mockSettings';
import { resetMockDb } from '../mocks/mockApi';
import { sv } from '../i18n/sv';

const TEXT_SIZES: TextSize[] = ['normal', 'large', 'xlarge'];
const MAX_LATENCY_MS = 8000;
const LATENCY_STEP_MS = 500;

function MockControls() {
  const [settings, setSettings] = useState<MockSettings>(loadMockSettings);
  const [resetDone, setResetDone] = useState(false);

  const update = (patch: Partial<MockSettings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    saveMockSettings(next);
  };

  const reset = () => {
    if (!window.confirm(sv.settings.resetConfirm)) return;
    resetMockDb();
    setResetDone(true);
  };

  return (
    <section className="card">
      <h2>{sv.settings.mock}</h2>
      <label className="field">
        <span className="field-label">{sv.settings.latency(settings.aiLatencyMs)}</span>
        <input
          type="range"
          min={0}
          max={MAX_LATENCY_MS}
          step={LATENCY_STEP_MS}
          value={settings.aiLatencyMs}
          onChange={(event) => update({ aiLatencyMs: Number(event.target.value) })}
        />
      </label>
      <label className="checkbox">
        <input type="checkbox" checked={settings.aiOnline} onChange={(event) => update({ aiOnline: event.target.checked })} />
        {sv.settings.aiOnline}
      </label>
      <label className="checkbox">
        <input type="checkbox" checked={settings.failNextAiCall} onChange={(event) => update({ failNextAiCall: event.target.checked })} />
        {sv.settings.failNext}
      </label>
      <div className="button-row">
        <button type="button" className="btn btn-danger" onClick={reset}>
          {sv.settings.reset}
        </button>
        {resetDone && <span className="muted">{sv.settings.resetDone}</span>}
      </div>
    </section>
  );
}

export function SettingsPage() {
  const { textSize, setTextSize, readingMode, setReadingMode } = useSettings();
  const [health, setHealth] = useState<Health | null>(null);

  useEffect(() => {
    api.health().then(setHealth).catch(() => setHealth(null));
  }, []);

  return (
    <div className="page narrow-page">
      <h1>{sv.settings.title}</h1>

      <section className="card">
        <h2>{sv.settings.display}</h2>
        <fieldset className="radio-group">
          <legend>{sv.settings.textSize}</legend>
          {TEXT_SIZES.map((size) => (
            <label key={size}>
              <input type="radio" name="textSize" checked={textSize === size} onChange={() => setTextSize(size)} />
              {sv.settings.textSizes[size]}
            </label>
          ))}
        </fieldset>
        <label className="checkbox">
          <input type="checkbox" checked={readingMode} onChange={(event) => setReadingMode(event.target.checked)} />
          {sv.settings.readingMode}
        </label>
      </section>

      <section className="card">
        <h2>{sv.settings.ai}</h2>
        {health && (
          <dl className="definition-list">
            <dt>{sv.settings.status}</dt>
            <dd className={health.ai === 'UP' ? 'health-up' : 'health-down'}>{sv.home.health(health.ai === 'UP', health.model)}</dd>
            <dt>{sv.settings.model}</dt>
            <dd>{health.model}</dd>
          </dl>
        )}
      </section>

      {isMockMode && <MockControls />}
    </div>
  );
}
