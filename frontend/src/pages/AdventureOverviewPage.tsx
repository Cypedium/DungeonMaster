import { useEffect, useState } from 'react';
import { api, errorCodeOf, isMockMode, newIdempotencyKey } from '../services';
import type { Adventure, AdventurePatch, CharacterOption, Ending, KeyScene, Npc, PlaythroughView } from '../services/types';
import { ErrorBanner, LinesField, LoadingPage, SpoilerBlock, TextField } from '../components/common';
import { navigate, paths } from '../router';
import { sv } from '../i18n/sv';

const editableFields = (adventure: Adventure): AdventurePatch => ({
  title: adventure.title,
  hook: adventure.hook,
  background: adventure.background,
  conflict: adventure.conflict,
  introText: adventure.introText,
  characterOptions: adventure.characterOptions,
  keyScenes: adventure.keyScenes,
  npcs: adventure.npcs,
  endings: adventure.endings,
});

/** Replaces the item at `index` with a patched copy. */
function patchAt<T>(list: T[], index: number, patch: Partial<T>): T[] {
  return list.map((item, itemIndex) => (itemIndex === index ? { ...item, ...patch } : item));
}

export function AdventureOverviewPage({ id }: { id: string }) {
  const [saved, setSaved] = useState<Adventure | null>(null);
  const [draft, setDraft] = useState<Adventure | null>(null);
  const [showSpoilers, setShowSpoilers] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [activePlaythrough, setActivePlaythrough] = useState<PlaythroughView | null>(null);

  useEffect(() => {
    api
      .getAdventure(id)
      .then((adventure) => {
        setSaved(adventure);
        setDraft(adventure);
      })
      .catch(setError);
  }, [id]);

  if (!draft || !saved) return error ? <div className="page"><ErrorBanner error={error} /></div> : <LoadingPage />;

  const dirty = JSON.stringify(editableFields(draft)) !== JSON.stringify(editableFields(saved));
  const update = (patch: Partial<Adventure>) => setDraft({ ...draft, ...patch });
  const updateOption = (index: number, patch: Partial<CharacterOption>) =>
    update({ characterOptions: patchAt(draft.characterOptions, index, patch) });
  const updateKeyScene = (index: number, patch: Partial<KeyScene>) => update({ keyScenes: patchAt(draft.keyScenes, index, patch) });
  const updateNpc = (index: number, patch: Partial<Npc>) => update({ npcs: patchAt(draft.npcs, index, patch) });
  const updateEnding = (index: number, patch: Partial<Ending>) => update({ endings: patchAt(draft.endings, index, patch) });

  const save = async (): Promise<boolean> => {
    setBusy(true);
    setError(null);
    try {
      const updated = await api.updateAdventure(id, editableFields(draft));
      setSaved(updated);
      setDraft(updated);
      return true;
    } catch (saveError) {
      setError(saveError);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const start = async () => {
    if (dirty && !(await save())) return;
    setBusy(true);
    setError(null);
    try {
      const playthrough = await api.createPlaythrough(id);
      navigate(paths.party(playthrough.id));
    } catch (startError) {
      if (errorCodeOf(startError) === 'PLAYTHROUGH_ACTIVE') {
        setActivePlaythrough(await api.getCurrentPlaythrough());
      } else {
        setError(startError);
      }
      setBusy(false);
    }
  };

  const abandonActiveAndStart = async () => {
    if (!activePlaythrough) return;
    setBusy(true);
    try {
      await api.abandon(activePlaythrough.id, newIdempotencyKey());
      setActivePlaythrough(null);
      const playthrough = await api.createPlaythrough(id);
      navigate(paths.party(playthrough.id));
    } catch (abandonError) {
      setError(abandonError);
      setBusy(false);
    }
  };

  return (
    <div className="page overview-page">
      <div className="page-title-row">
        <h1>{draft.title}</h1>
        <button type="button" className="btn btn-ghost" aria-pressed={showSpoilers} onClick={() => setShowSpoilers(!showSpoilers)}>
          {showSpoilers ? sv.overview.spoilersHide : sv.overview.spoilersShow}
        </button>
      </div>
      {isMockMode && <p className="mock-note">{sv.overview.mockNote}</p>}

      <section className="card">
        <h2>{sv.overview.premise}</h2>
        <TextField label={sv.overview.titleLabel} value={draft.title} onChange={(title) => update({ title })} />
        <TextField label={sv.overview.hookLabel} value={draft.hook} multiline onChange={(hook) => update({ hook })} />
        <TextField label={sv.overview.introLabel} value={draft.introText} multiline onChange={(introText) => update({ introText })} />
        <TextField label={sv.overview.backgroundLabel} value={draft.background} multiline onChange={(background) => update({ background })} />
        <SpoilerBlock revealAll={showSpoilers}>
          <TextField label={sv.overview.conflictLabel} value={draft.conflict} multiline onChange={(conflict) => update({ conflict })} />
        </SpoilerBlock>
      </section>

      <section>
        <h2>{sv.overview.characters}</h2>
        <div className="card-grid">
          {draft.characterOptions.map((option, index) => (
            <div key={option.id} className="card">
              <TextField label={sv.overview.archetypeLabel} value={option.archetype} onChange={(archetype) => updateOption(index, { archetype })} />
              <TextField label={sv.overview.descriptionLabel} value={option.description} multiline onChange={(description) => updateOption(index, { description })} />
              <TextField
                label={sv.overview.strengthsLabel}
                value={option.suggestedStrengths.join(', ')}
                onChange={(text) => updateOption(index, { suggestedStrengths: text.split(',').map((part) => part.trim()) })}
              />
              <TextField label={sv.overview.rollLabel} value={option.rollInstruction} multiline onChange={(rollInstruction) => updateOption(index, { rollInstruction })} />
            </div>
          ))}
        </div>
      </section>

      <section>
        <h2>{sv.overview.keyScenes}</h2>
        <ol className="key-scene-list">
          {draft.keyScenes.map((scene, index) => (
            <li key={scene.id} className="card">
              <div className="form-row">
                <TextField label={sv.overview.nameLabel} value={scene.name} onChange={(name) => updateKeyScene(index, { name })} />
                <TextField label={sv.overview.boardLabel} value={scene.boardLocation} onChange={(boardLocation) => updateKeyScene(index, { boardLocation })} />
              </div>
              <TextField label={sv.overview.goalLabel} value={scene.goal} onChange={(goal) => updateKeyScene(index, { goal })} />
              <TextField label={sv.overview.descriptionLabel} value={scene.description} multiline onChange={(description) => updateKeyScene(index, { description })} />
              <SpoilerBlock revealAll={showSpoilers}>
                <LinesField label={sv.overview.obstaclesLabel} value={scene.obstacles} onChange={(obstacles) => updateKeyScene(index, { obstacles })} />
                <LinesField label={sv.overview.secretsLabel} value={scene.secrets} onChange={(secrets) => updateKeyScene(index, { secrets })} />
              </SpoilerBlock>
            </li>
          ))}
        </ol>
      </section>

      <section>
        <h2>{sv.overview.npcs}</h2>
        <div className="card-grid">
          {draft.npcs.map((npc, index) => (
            <div key={npc.id} className="card">
              <TextField label={sv.overview.nameLabel} value={npc.name} onChange={(name) => updateNpc(index, { name })} />
              <TextField label={sv.overview.roleLabel} value={npc.role} onChange={(role) => updateNpc(index, { role })} />
              <SpoilerBlock revealAll={showSpoilers}>
                <LinesField label={sv.overview.goalsLabel} value={npc.goals} onChange={(goals) => updateNpc(index, { goals })} />
                <LinesField label={sv.overview.secretsLabel} value={npc.secrets} onChange={(secrets) => updateNpc(index, { secrets })} />
              </SpoilerBlock>
            </div>
          ))}
        </div>
      </section>

      <section>
        <h2>{sv.overview.endings}</h2>
        <SpoilerBlock revealAll={showSpoilers}>
          <div className="card-grid">
            {draft.endings.map((ending, index) => (
              <div key={ending.id} className="card">
                <h3>{sv.enums.endingKind[ending.kind]}</h3>
                <TextField label={sv.overview.conditionLabel} value={ending.condition} onChange={(condition) => updateEnding(index, { condition })} />
                <TextField label={sv.overview.textLabel} value={ending.text} multiline onChange={(text) => updateEnding(index, { text })} />
              </div>
            ))}
          </div>
        </SpoilerBlock>
      </section>

      <div className="sticky-actions">
        <ErrorBanner error={error} />
        {activePlaythrough && (
          <div className="banner">
            <span>{sv.overview.activeExists}</span>
            <div className="banner-actions">
              <a className="btn" href={activePlaythrough.status === 'SETUP' ? paths.party(activePlaythrough.id) : paths.play(activePlaythrough.id)}>
                {sv.overview.continueActive}
              </a>
              <button type="button" className="btn btn-danger" disabled={busy} onClick={abandonActiveAndStart}>
                {sv.overview.abandonActiveAndStart}
              </button>
            </div>
          </div>
        )}
        <div className="button-row">
          {dirty && <span className="muted">{sv.overview.unsaved}</span>}
          <button type="button" className="btn" disabled={!dirty || busy} onClick={() => void save()}>
            {busy ? sv.common.saving : sv.common.save}
          </button>
          <button type="button" className="btn btn-primary btn-large" disabled={busy} onClick={start}>
            {busy ? sv.overview.starting : sv.overview.start}
          </button>
        </div>
      </div>
    </div>
  );
}
