import { useCallback, useEffect, useState } from 'react';
import { api, newIdempotencyKey } from '../services';
import type { AdventureSummary, Health, PlaythroughView } from '../services/types';
import { navigate, paths } from '../router';
import { ErrorBanner, LoadingPage } from '../components/common';
import { sv } from '../i18n/sv';

type HomeData = [Health, PlaythroughView | null, AdventureSummary[]];

const fetchHomeData = (): Promise<HomeData> =>
  Promise.all([api.health(), api.getCurrentPlaythrough(), api.listAdventures()]);

export function HomePage() {
  const [health, setHealth] = useState<Health | null>(null);
  const [current, setCurrent] = useState<PlaythroughView | null>(null);
  const [adventures, setAdventures] = useState<AdventureSummary[] | null>(null);
  const [error, setError] = useState<unknown>(null);

  const applyHome = useCallback(([healthResult, currentResult, adventureList]: HomeData) => {
    setHealth(healthResult);
    setCurrent(currentResult);
    setAdventures(adventureList);
  }, []);

  const load = useCallback(async () => {
    try {
      applyHome(await fetchHomeData());
    } catch (loadError) {
      setError(loadError);
    }
  }, [applyHome]);

  // Initial fetch; state is only set in the promise callbacks, and a stale response is ignored.
  useEffect(() => {
    let active = true;
    fetchHomeData().then(
      (data) => {
        if (active) applyHome(data);
      },
      (loadError: unknown) => {
        if (active) setError(loadError);
      },
    );
    return () => {
      active = false;
    };
  }, [applyHome]);

  const abandonCurrent = async () => {
    if (!current || !window.confirm(sv.home.abandonConfirm)) return;
    try {
      await api.abandon(current.id, newIdempotencyKey());
      await load();
    } catch (abandonError) {
      setError(abandonError);
    }
  };

  if (!adventures && !error) return <LoadingPage />;

  const continuePath = current && (current.status === 'SETUP' ? paths.party(current.id) : paths.play(current.id));

  return (
    <div className="page home-page">
      <section className="hero">
        <h1>{sv.app.name}</h1>
        <p className="lead">{sv.home.intro}</p>
        {health && (
          <p className={`health ${health.ai === 'UP' ? 'health-up' : 'health-down'}`}>
            <span className="health-dot" aria-hidden="true" /> {sv.home.health(health.ai === 'UP', health.model)}
          </p>
        )}
      </section>

      <ErrorBanner error={error} />

      {current && continuePath && (
        <section className="card current-card">
          <h2>{sv.home.currentTitle}</h2>
          <p className="current-title">{current.adventureTitle}</p>
          <p className="muted">
            {current.status === 'SETUP' ? sv.home.currentSetup : current.keyScene && sv.home.currentAt(current.keyScene.name)}
          </p>
          <div className="button-row">
            <a className="btn btn-primary btn-large" href={continuePath}>
              {sv.home.continue}
            </a>
            <button type="button" className="btn btn-ghost" onClick={abandonCurrent}>
              {sv.home.abandon}
            </button>
          </div>
        </section>
      )}

      <div className="button-row">
        <button type="button" className={`btn btn-large ${current ? '' : 'btn-primary'}`} onClick={() => navigate(paths.generator())}>
          {sv.home.newAdventure}
        </button>
      </div>

      <section>
        <h2>{sv.home.savedTitle}</h2>
        {adventures && adventures.length === 0 && <p className="muted">{sv.home.savedEmpty}</p>}
        <ul className="adventure-list">
          {adventures?.map((adventure) => (
            <li key={adventure.id} className="card adventure-item">
              <div>
                <h3>{adventure.title}</h3>
                <p>{adventure.hook}</p>
                <p className="muted">{sv.home.savedMeta(adventure.keySceneCount, adventure.playerCount)}</p>
              </div>
              <a className="btn" href={paths.adventure(adventure.id)}>
                {sv.home.open}
              </a>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
