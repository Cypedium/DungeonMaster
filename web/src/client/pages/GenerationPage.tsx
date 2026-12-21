import { useCallback, useEffect, useState } from 'react';
import { api } from '../services';
import type { AdventureConfig, GenerationJob } from '../services/types';
import { usePolling } from '../hooks/usePolling';
import { navigate, paths } from '../router';
import { ErrorBanner, Spinner } from '../components/common';
import { errorMessage, sv } from '../i18n/sv';
import { LAST_CONFIG_KEY } from './GeneratorPage';

const POLL_INTERVAL_MS = 700;

export function GenerationPage({ jobId }: { jobId: string }) {
  const [job, setJob] = useState<GenerationJob | null>(null);
  const [error, setError] = useState<unknown>(null);

  const applyJob = useCallback((result: GenerationJob) => {
    setJob(result);
    if (result.status === 'COMPLETE' && result.adventureId) navigate(paths.adventure(result.adventureId));
  }, []);

  const load = useCallback(async () => {
    try {
      applyJob(await api.getGenerationJob(jobId));
    } catch (loadError) {
      setError(loadError);
    }
  }, [jobId, applyJob]);

  // Initial fetch; state is only set in the promise callbacks, and a stale response is ignored.
  useEffect(() => {
    let active = true;
    api.getGenerationJob(jobId).then(
      (result) => {
        if (active) applyJob(result);
      },
      (loadError: unknown) => {
        if (active) setError(loadError);
      },
    );
    return () => {
      active = false;
    };
  }, [jobId, applyJob]);

  usePolling(load, POLL_INTERVAL_MS, !error && (!job || job.status === 'RUNNING'));

  const cancel = async () => {
    await api.cancelGenerationJob(jobId);
    navigate(paths.generator());
  };

  const retry = async () => {
    const raw = sessionStorage.getItem(LAST_CONFIG_KEY);
    if (!raw) {
      navigate(paths.generator());
      return;
    }
    try {
      const { jobId: newJobId } = await api.generateAdventure(JSON.parse(raw) as AdventureConfig);
      navigate(paths.generation(newJobId));
    } catch (retryError) {
      setError(retryError);
    }
  };

  const running = !job || job.status === 'RUNNING';

  return (
    <div className="page narrow-page">
      <h1>{sv.generation.title}</h1>
      <ErrorBanner error={error} />

      <ol className="steps">
        {sv.generation.steps.map((step, index) => {
          const stepNumber = index + 1;
          const done = job ? stepNumber < job.step || job.status === 'COMPLETE' : false;
          const active = running && job?.step === stepNumber;
          return (
            <li key={step} className={done ? 'step-done' : active ? 'step-active' : 'step-pending'}>
              <span className="step-icon" aria-hidden="true">
                {done ? '✓' : active ? '…' : '○'}
              </span>
              {step}
            </li>
          );
        })}
      </ol>

      {running && !error && (
        <>
          <Spinner />
          <button type="button" className="btn btn-ghost" onClick={cancel}>
            {sv.generation.cancel}
          </button>
        </>
      )}

      {job?.status === 'FAILED' && (
        <div className="banner banner-error" role="alert">
          <span>
            {sv.generation.failed} {job.error && errorMessage(job.error)}
          </span>
          <div className="banner-actions">
            <button type="button" className="btn" onClick={retry}>
              {sv.common.retry}
            </button>
            <a className="btn btn-ghost" href={paths.generator()}>
              {sv.generation.backToGenerator}
            </a>
          </div>
        </div>
      )}

      {job?.status === 'CANCELLED' && (
        <div className="banner">
          <span>{sv.generation.cancelled}</span>
          <a className="btn" href={paths.generator()}>
            {sv.generation.backToGenerator}
          </a>
        </div>
      )}
    </div>
  );
}
