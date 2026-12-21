import { useCallback, useEffect, useState } from 'react';
import { api, newIdempotencyKey } from '../services';
import type { CombatResult, DecisionRequest, PlaythroughView } from '../services/types';
import { usePolling } from '../hooks/usePolling';
import { useKeyboardShortcuts } from '../hooks/useKeyboardShortcuts';
import { useSettings } from '../context/SettingsContext';
import { ErrorBanner, LoadingPage, Spinner } from '../components/common';
import {
  CheckPanel,
  ChoiceList,
  COMBAT_RESULTS,
  CombatPanel,
  CustomChoice,
  describeDecision,
  SceneCard,
} from '../components/PlayPanels';
import { navigate, paths } from '../router';
import { errorMessage, sv } from '../i18n/sv';

const POLL_INTERVAL_MS = 1000;

function useSecondsSince(since: number | undefined): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (since === undefined) return;
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [since]);
  return since === undefined ? 0 : Math.max(0, Math.floor((now - since) / 1000));
}

function Sidebar({ view }: { view: PlaythroughView }) {
  const { clues, items, npcs } = view.story;
  return (
    <aside className="play-sidebar">
      <section className="card">
        <h2>{sv.play.sidebarParty}</h2>
        <ul className="plain-list">
          {view.party.map((member) => (
            <li key={member.seat}>
              <strong>{member.characterName || member.playerName}</strong>
              <span className="muted">
                {' '}
                – {member.archetype}
                {member.characterName && ` (${member.playerName})`}
              </span>
            </li>
          ))}
        </ul>
      </section>
      <section className="card">
        <h2>{sv.play.sidebarKnown}</h2>
        {clues.length === 0 ? <p className="muted">{sv.play.sidebarEmpty}</p> : <ul>{clues.map((clue) => <li key={clue}>{clue}</li>)}</ul>}
        <h3>{sv.play.sidebarItems}</h3>
        {items.length === 0 ? <p className="muted">{sv.play.sidebarEmpty}</p> : <ul>{items.map((item) => <li key={item}>{item}</li>)}</ul>}
      </section>
      <section className="card">
        <h2>{sv.play.sidebarNpcs}</h2>
        {npcs.length === 0 ? (
          <p className="muted">{sv.play.sidebarEmpty}</p>
        ) : (
          <ul className="plain-list">
            {npcs.map((npc) => (
              <li key={npc.id}>
                {npc.name} <span className={`attitude attitude-${npc.attitude.toLowerCase()}`}>{sv.enums.attitude[npc.attitude]}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </aside>
  );
}

export function PlayPage({ id }: { id: string }) {
  const [view, setView] = useState<PlaythroughView | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const { readingMode, setReadingMode } = useSettings();

  const load = useCallback(async () => {
    try {
      setView(await api.getPlaythrough(id));
    } catch (loadError) {
      setError(loadError);
    }
  }, [id]);

  // Initial fetch; state is only set in the promise callbacks, and a stale response is ignored.
  useEffect(() => {
    let active = true;
    api.getPlaythrough(id).then(
      (result) => {
        if (active) setView(result);
      },
      (loadError: unknown) => {
        if (active) setError(loadError);
      },
    );
    return () => {
      active = false;
    };
  }, [id]);

  const generating = view?.status === 'ACTIVE' && view.turnState === 'GENERATING';
  usePolling(load, POLL_INTERVAL_MS, generating);
  const seconds = useSecondsSince(generating ? view?.generatingSince : undefined);

  /** Runs a mutating call with a fresh idempotency key; on failure re-syncs the view. */
  const act = async (operation: (idempotencyKey: string) => Promise<PlaythroughView>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      setView(await operation(newIdempotencyKey()));
    } catch (actionError) {
      setError(actionError);
      await load();
    } finally {
      setBusy(false);
    }
  };

  const decide = (request: Omit<DecisionRequest, 'nodeId'>) => {
    const nodeId = view?.currentNode?.id;
    if (!nodeId) return;
    void act((key) => api.submitDecision(id, { nodeId, ...request }, key));
  };

  const node = view?.currentNode;
  const isActive = view?.status === 'ACTIVE';
  const awaitingScene = isActive && view?.turnState === 'AWAITING_DECISION' && node?.type === 'SCENE';
  const awaitingCombat = isActive && view?.turnState === 'AWAITING_DECISION' && node?.type === 'COMBAT';
  const awaitingCheck = isActive && view?.turnState === 'AWAITING_CHECK' && view.pendingCheck;

  const shortcuts: Record<string, () => void> = {};
  if (awaitingScene && node) {
    node.choices.forEach((choice, index) => {
      shortcuts[String(index + 1)] = () => decide({ choiceId: choice.id });
    });
  } else if (awaitingCheck) {
    shortcuts['1'] = () => decide({ checkResult: 'SUCCESS' });
    shortcuts['2'] = () => decide({ checkResult: 'FAILURE' });
  } else if (awaitingCombat) {
    COMBAT_RESULTS.forEach((result, index) => {
      shortcuts[String(index + 1)] = () => decide({ combatResult: result });
    });
  }
  useKeyboardShortcuts(shortcuts, !busy);

  if (!view) return error ? <div className="page"><ErrorBanner error={error} /></div> : <LoadingPage />;

  if (view.status === 'SETUP') {
    return (
      <div className="page narrow-page">
        <p>{sv.play.setupNeeded}</p>
        <button type="button" className="btn btn-primary" onClick={() => navigate(paths.party(id))}>
          {sv.play.toParty}
        </button>
      </div>
    );
  }

  const abandon = () => {
    if (window.confirm(sv.play.abandonConfirm)) void act((key) => api.abandon(id, key));
  };

  return (
    <div className={`page play-page ${readingMode ? 'play-reading' : ''}`}>
      <div className="play-layout">
        <section className="play-main">
          <header className="play-header">
            <h1>{view.adventureTitle}</h1>
            {view.keyScene && (
              <div className="progress" aria-label={sv.play.progress(view.keyScene.index, view.keyScene.total, view.keyScene.name)}>
                <span>{sv.play.progress(view.keyScene.index, view.keyScene.total, view.keyScene.name)}</span>
                <div className="progress-bar">
                  <div className="progress-fill" style={{ width: `${(view.keyScene.index / view.keyScene.total) * 100}%` }} />
                </div>
              </div>
            )}
          </header>

          {view.lastDecision && view.turnState !== 'AWAITING_CHECK' && (
            <p className="last-decision">
              <span className="muted">{sv.play.lastDecision}:</span> {describeDecision(view.lastDecision)}
            </p>
          )}

          {node && <SceneCard node={node} />}

          <ErrorBanner error={error} />

          {view.status === 'ABANDONED' && <div className="banner">{sv.play.abandoned}</div>}

          {generating && (
            <div className="action-panel generating-panel">
              <Spinner label={`${sv.play.generating} ${sv.play.generatingSeconds(seconds)}`} />
            </div>
          )}

          {isActive && view.turnState === 'FAILED' && (
            <div className="banner banner-error" role="alert">
              <div>
                <strong>{sv.play.failedTitle}</strong>
                <p>
                  {view.failureReason && errorMessage(view.failureReason)} {sv.play.failedHint}
                </p>
              </div>
              <div className="banner-actions">
                <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void act((key) => api.retry(id, key))}>
                  {sv.common.retry}
                </button>
              </div>
            </div>
          )}

          {awaitingScene && node && (
            <section className="action-panel">
              <ChoiceList choices={node.choices} disabled={busy} onChoose={(choiceId) => decide({ choiceId })} />
              {node.allowCustom && <CustomChoice disabled={busy} onSubmit={(customText) => decide({ customText })} />}
            </section>
          )}

          {awaitingCheck && view.pendingCheck && (
            <CheckPanel
              check={view.pendingCheck}
              disabled={busy}
              onResult={(success) => decide({ checkResult: success ? 'SUCCESS' : 'FAILURE' })}
            />
          )}

          {awaitingCombat && <CombatPanel disabled={busy} onResult={(combatResult: CombatResult) => decide({ combatResult })} />}

          {view.status === 'FINISHED' && (
            <section className="action-panel finished-panel">
              <h2>🏆 {sv.play.finishedTitle}</h2>
              <div className="button-row">
                <a className="btn btn-primary" href={paths.story(id)}>
                  {sv.play.storySoFar}
                </a>
                <a className="btn" href={paths.home()}>
                  {sv.common.toHome}
                </a>
              </div>
            </section>
          )}

          <div className="toolbar">
            <button type="button" className="btn btn-small" disabled={busy || !view.canUndo} onClick={() => void act((key) => api.undo(id, key))}>
              ↶ {sv.play.undo}
            </button>
            <button type="button" className="btn btn-small" disabled={busy || !view.canRegenerate} onClick={() => void act((key) => api.regenerate(id, key))}>
              ↻ {sv.play.regenerate}
            </button>
            <a className="btn btn-small" href={paths.story(id)}>
              📜 {sv.play.storySoFar}
            </a>
            <button type="button" className="btn btn-small" aria-pressed={readingMode} onClick={() => setReadingMode(!readingMode)}>
              {readingMode ? sv.play.readingModeOff : sv.play.readingModeOn}
            </button>
            {isActive && (
              <button type="button" className="btn btn-small btn-ghost" disabled={busy} onClick={abandon}>
                {sv.play.abandon}
              </button>
            )}
            <span className="muted shortcut-hint">{sv.play.shortcuts}</span>
          </div>
        </section>

        {!readingMode && <Sidebar view={view} />}
      </div>
    </div>
  );
}
